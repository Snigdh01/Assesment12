import { Router } from "express";
import { z } from "zod";
import { getDb, findUserById, withTransaction } from "../db/database.js";
import type { CoverageRow, PolicyRow, ProductRow } from "../db/models.js";
import { generateNumber, newId } from "../lib/auth.js";
import { auditAs } from "../lib/audit.js";
import { addDays, addMonths, isDateOnly, todayDate } from "../lib/dates.js";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { parsePagination, paginated } from "../lib/pagination.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";
import { mapPolicy } from "./quotes.js";

const router = Router();

export function getPolicyDetail(id: string) {
  const db = getDb();
  const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(id, id) as unknown as PolicyRow | undefined;
  if (!policy) return undefined;
  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(policy.product_id) as unknown as ProductRow;
  const customer = findUserById(policy.customer_id);
  const agent = policy.agent_id ? findUserById(policy.agent_id) : undefined;
  const coverages = db
    .prepare(
      `SELECT pc.*, c.code, c.name, c.description, c.coverage_type
       FROM policy_coverages pc JOIN coverage_options c ON c.id = pc.coverage_id
       WHERE pc.policy_id = ? ORDER BY c.coverage_type, c.name`
    )
    .all(policy.id) as Array<{
    coverage_id: string;
    code: string;
    name: string;
    description: string;
    coverage_type: string;
    limit_cents: number;
    deductible_cents: number;
  }>;
  const insuredParties = db.prepare("SELECT * FROM insured_parties WHERE policy_id = ?").all(policy.id) as Array<{
    id: string;
    full_name: string;
    relationship: string;
    date_of_birth: string | null;
    id_reference_masked: string | null;
  }>;
  const counts = db
    .prepare("SELECT status, COUNT(*) AS c FROM claims WHERE policy_id = ? GROUP BY status")
    .all(policy.id) as Array<{ status: string; c: number }>;
  return {
    ...mapPolicy(policy),
    customerName: customer?.full_name ?? "Unknown",
    customerEmail: customer?.email ?? null,
    agentName: agent?.full_name ?? null,
    product: { id: product.id, code: product.code, name: product.name, category: product.category, waitingPeriodDays: product.waiting_period_days },
    coverages: coverages.map((c) => ({
      coverageId: c.coverage_id,
      code: c.code,
      name: c.name,
      description: c.description,
      coverageType: c.coverage_type,
      limitCents: c.limit_cents,
      deductibleCents: c.deductible_cents
    })),
    insuredParties: insuredParties.map((p) => ({
      id: p.id,
      fullName: p.full_name,
      relationship: p.relationship,
      dateOfBirth: p.date_of_birth,
      idReferenceMasked: p.id_reference_masked
    })),
    claimCounts: Object.fromEntries(counts.map((c) => [c.status, c.c])),
    daysToExpiry: Math.ceil((Date.parse(policy.expiry_date + "T00:00:00Z") - Date.parse(todayDate() + "T00:00:00Z")) / 86_400_000)
  };
}

function canAccessPolicy(req: RequestWithContext, policy: PolicyRow): boolean {
  if (req.actor!.role !== "policyholder") return true;
  return policy.customer_id === req.actor!.id;
}

router.get(
  "/",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const p = parsePagination(req.query as Record<string, unknown>);
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    let where = "1=1";
    const params: Array<string | number> = [];
    if (req.actor!.role === "policyholder") {
      where += " AND customer_id = ?";
      params.push(req.actor!.id);
    }
    if (status) {
      where += " AND status = ?";
      params.push(status);
    }
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM policies WHERE ${where}`).get(...params) as { c: number }).c;
    const rows = db
      .prepare(`SELECT id FROM policies WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, p.limit, p.offset) as Array<{ id: string }>;
    ok(res, paginated(rows.map((r) => getPolicyDetail(r.id)), total, p));
  })
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const policy = getDb().prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(req.params.id, req.params.id) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (!canAccessPolicy(req, policy)) throw forbidden();
    ok(res, getPolicyDetail(policy.id));
  })
);

router.get(
  "/:id/endorsements",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(req.params.id, req.params.id) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (!canAccessPolicy(req, policy)) throw forbidden();
    const rows = db
      .prepare(
        `SELECT e.*, u.full_name AS requester_name FROM endorsements e LEFT JOIN users u ON u.id = e.requested_by
         WHERE e.policy_id = ? ORDER BY e.created_at DESC`
      )
      .all(policy.id) as Array<Record<string, unknown>>;
    ok(
      res,
      rows.map((e) => ({
        id: e.id,
        endorsementNumber: e.endorsement_number,
        policyId: e.policy_id,
        type: e.type,
        effectiveDate: e.effective_date,
        premiumDeltaCents: e.premium_delta_cents,
        status: e.status,
        details: JSON.parse(String(e.details_json ?? "{}")),
        requesterName: e.requester_name,
        decisionNotes: e.decision_notes,
        createdAt: e.created_at,
        decidedAt: e.decided_at
      }))
    );
  })
);

const endorsementSchema = z.object({
  type: z.enum(["add_insured", "remove_insured", "change_coverage", "change_address", "change_vehicle"]),
  effectiveDate: z.string().refine(isDateOnly, "Use YYYY-MM-DD"),
  details: z.record(z.unknown()).default({})
});

router.post(
  "/:id/endorsements",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(endorsementSchema, req.body);
    const db = getDb();
    const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(req.params.id, req.params.id) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (req.actor!.role === "policyholder" && policy.customer_id !== req.actor!.id) throw forbidden();
    if (policy.status !== "active") throw unprocessable("Endorsements require an active policy");
    if (body.effectiveDate < policy.effective_date || body.effectiveDate > policy.expiry_date) {
      throw unprocessable("Endorsement effective date must fall within the policy period");
    }

    let delta = 0;
    const details = body.details ?? {};
    if (body.type === "add_insured") {
      if (typeof details.fullName !== "string" || details.fullName.trim().length < 2) {
        throw unprocessable("details.fullName is required for add_insured");
      }
      delta = 50_000;
    } else if (body.type === "change_coverage") {
      const code = String(details.coverageCode ?? "");
      const coverage = db
        .prepare("SELECT * FROM coverage_options WHERE product_id = ? AND code = ?")
        .get(policy.product_id, code) as unknown as CoverageRow | undefined;
      if (!coverage) throw unprocessable("Unknown coverageCode for this product");
      delta = Math.round((policy.sum_insured_cents * coverage.premium_bps) / 10_000);
    } else if (body.type === "remove_insured") {
      const partyId = String(details.insuredPartyId ?? "");
      const party = db.prepare("SELECT * FROM insured_parties WHERE id = ? AND policy_id = ?").get(partyId, policy.id);
      if (!party) throw unprocessable("insuredPartyId not found on this policy");
      delta = -50_000;
    }

    const id = newId();
    db.prepare(
      `INSERT INTO endorsements (id, endorsement_number, policy_id, requested_by, type, effective_date, premium_delta_cents, details_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, generateNumber("END"), policy.id, req.actor!.id, body.type, body.effectiveDate, delta, JSON.stringify(details));
    auditAs(req, "endorsement.requested", "endorsement", id, undefined, { policyId: policy.id, type: body.type, delta });
    ok(res, { id, status: "pending", premiumDeltaCents: delta }, 201);
  })
);

router.post(
  "/endorsements/:endorsementId/decision",
  authenticate,
  authorize("underwriter", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({ decision: z.enum(["approved", "rejected"]), notes: z.string().max(1000).optional(), expectedVersion: z.number().int().optional() }),
      req.body
    );
    const db = getDb();
    const endorsement = db.prepare("SELECT * FROM endorsements WHERE id = ?").get(req.params.endorsementId) as
      | {
          id: string;
          endorsement_number: string;
          policy_id: string;
          type: string;
          effective_date: string;
          premium_delta_cents: number;
          status: string;
          details_json: string;
        }
      | undefined;
    if (!endorsement) throw notFound("Endorsement");
    if (endorsement.status !== "pending") throw conflict(`Endorsement already ${endorsement.status}`);
    const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(endorsement.policy_id) as unknown as PolicyRow;

    withTransaction(db, () => {
      const updated = db
        .prepare("UPDATE endorsements SET status = ?, reviewer_id = ?, decision_notes = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
        .run(body.decision, req.actor!.id, body.notes ?? null, new Date().toISOString(), endorsement.id);
      if (updated.changes !== 1) throw conflict("Endorsement was already decided");
      if (body.decision === "approved") {
        const details = JSON.parse(endorsement.details_json || "{}") as Record<string, string>;
        if (endorsement.type === "add_insured") {
          db.prepare(
            `INSERT INTO insured_parties (id, policy_id, full_name, relationship, date_of_birth, id_reference_masked)
             VALUES (?, ?, ?, ?, ?, ?)`
          ).run(newId(), policy.id, details.fullName ?? "New insured", details.relationship ?? "family", details.dateOfBirth ?? null, null);
        } else if (endorsement.type === "remove_insured") {
          db.prepare("DELETE FROM insured_parties WHERE id = ? AND policy_id = ?").run(details.insuredPartyId, policy.id);
        } else if (endorsement.type === "change_coverage") {
          const coverage = db
            .prepare("SELECT * FROM coverage_options WHERE product_id = ? AND code = ?")
            .get(policy.product_id, details.coverageCode) as unknown as CoverageRow;
          db.prepare(
            `INSERT INTO policy_coverages (id, policy_id, coverage_id, limit_cents, deductible_cents)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(policy_id, coverage_id) DO UPDATE SET limit_cents = excluded.limit_cents`
          ).run(newId(), policy.id, coverage.id, coverage.limit_cents, coverage.deductible_cents);
        }
        db.prepare("UPDATE policies SET annual_premium_cents = annual_premium_cents + ?, updated_at = ? WHERE id = ?").run(
          endorsement.premium_delta_cents,
          new Date().toISOString(),
          policy.id
        );
      }
    });

    auditAs(
      req,
      `endorsement.${body.decision}`,
      "endorsement",
      endorsement.id,
      { status: "pending" },
      { status: body.decision, notes: body.notes }
    );
    ok(res, { id: endorsement.id, status: body.decision });
  })
);

router.post(
  "/:id/renewals",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(req.params.id, req.params.id) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (req.actor!.role === "policyholder" && policy.customer_id !== req.actor!.id) throw forbidden();
    if (!["active", "expired", "lapsed"].includes(policy.status)) throw unprocessable(`Policy cannot be renewed while ${policy.status}`);
    const existing = db.prepare("SELECT id FROM renewals WHERE policy_id = ? AND status = 'offered'").get(policy.id);
    if (existing) throw conflict("An open renewal offer already exists for this policy");
    const newPremium = Math.round(policy.annual_premium_cents * 1.05);
    const id = newId();
    const effective = addDays(policy.expiry_date, 1);
    const expiry = addMonths(effective, 12);
    db.prepare(
      `INSERT INTO renewals (id, renewal_number, policy_id, status, new_premium_cents, effective_date, expiry_date)
       VALUES (?, ?, ?, 'offered', ?, ?, ?)`
    ).run(id, generateNumber("REN"), policy.id, newPremium, effective, expiry);
    auditAs(req, "renewal.offered", "renewal", id, undefined, { policyId: policy.id, newPremium });
    ok(res, { id, status: "offered", newPremiumCents: newPremium, effectiveDate: effective, expiryDate: expiry }, 201);
  })
);

router.get(
  "/:id/renewals",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(req.params.id, req.params.id) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (!canAccessPolicy(req, policy)) throw forbidden();
    const rows = db.prepare("SELECT * FROM renewals WHERE policy_id = ? ORDER BY created_at DESC").all(policy.id) as Array<{
      id: string;
      renewal_number: string;
      status: string;
      new_premium_cents: number;
      effective_date: string;
      expiry_date: string;
      created_at: string;
      decided_at: string | null;
    }>;
    ok(
      res,
      rows.map((r) => ({
        id: r.id,
        renewalNumber: r.renewal_number,
        status: r.status,
        newPremiumCents: r.new_premium_cents,
        effectiveDate: r.effective_date,
        expiryDate: r.expiry_date,
        createdAt: r.created_at,
        decidedAt: r.decided_at
      }))
    );
  })
);

router.post(
  "/renewals/:renewalId/accept",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const renewal = db.prepare("SELECT * FROM renewals WHERE id = ? OR renewal_number = ?").get(req.params.renewalId, req.params.renewalId) as
      | {
          id: string;
          policy_id: string;
          status: string;
          new_premium_cents: number;
          effective_date: string;
          expiry_date: string;
        }
      | undefined;
    if (!renewal) throw notFound("Renewal");
    const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(renewal.policy_id) as unknown as PolicyRow;
    if (req.actor!.role === "policyholder" && policy.customer_id !== req.actor!.id) throw forbidden();
    if (renewal.status !== "offered") throw conflict(`Renewal is already ${renewal.status}`);

    withTransaction(db, () => {
      const updated = db
        .prepare(
          `UPDATE policies SET status = 'active', effective_date = ?, expiry_date = ?, annual_premium_cents = ?, updated_at = ?
           WHERE id = ? AND status IN ('active','expired','lapsed')`
        )
        .run(renewal.effective_date, renewal.expiry_date, renewal.new_premium_cents, new Date().toISOString(), policy.id);
      if (updated.changes !== 1) throw conflict("Policy is not eligible for renewal");
      db.prepare("UPDATE renewals SET status = 'accepted', decided_at = ? WHERE id = ?").run(new Date().toISOString(), renewal.id);
    });
    auditAs(req, "renewal.accepted", "renewal", renewal.id, { status: "offered" }, { status: "accepted" });
    ok(res, getPolicyDetail(policy.id));
  })
);

export default router;
