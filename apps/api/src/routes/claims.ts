import { Router } from "express";
import { z } from "zod";
import path from "node:path";
import { getDb, findUserById, withTransaction } from "../db/database.js";
import type { ClaimRow, CoverageRow, DocumentRow, PolicyRow, ProductRow, SettlementRow } from "../db/models.js";
import { generateNumber, newId, requestHash } from "../lib/auth.js";
import { auditAs } from "../lib/audit.js";
import { isDateOnly, todayDate } from "../lib/dates.js";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { createSandboxPayment, recordNotification } from "../lib/integrations.js";
import { parsePagination, paginated } from "../lib/pagination.js";
import { readDocument, storeDocument } from "../lib/storage.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";
import { assertTransition, computeCompleteness, parseJson } from "../services/claims.js";
import { evaluateEligibility } from "../services/eligibility.js";

const router = Router();

function mapClaim(c: ClaimRow) {
  return {
    id: c.id,
    claimNumber: c.claim_number,
    policyId: c.policy_id,
    claimantId: c.claimant_id,
    incidentDate: c.incident_date,
    reportedDate: c.reported_date,
    claimType: c.claim_type,
    description: c.description,
    amountClaimedCents: c.amount_claimed_cents,
    status: c.status,
    deductibleCents: c.deductible_cents,
    approvedAmountCents: c.approved_amount_cents,
    assignedOfficerId: c.assigned_officer_id,
    completeness: parseJson(c.completeness_json, {}),
    decisionBy: c.decision_by,
    decisionAt: c.decision_at,
    decisionNotes: c.decision_notes,
    version: c.version,
    createdAt: c.created_at,
    updatedAt: c.updated_at
  };
}

export function getClaimDetail(id: string) {
  const db = getDb();
  const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(id, id) as unknown as ClaimRow | undefined;
  if (!claim) return undefined;
  const policy = db.prepare("SELECT * FROM policies WHERE id = ?").get(claim.policy_id) as unknown as PolicyRow;
  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(policy.product_id) as unknown as ProductRow;
  const claimant = findUserById(claim.claimant_id);
  const officer = claim.assigned_officer_id ? findUserById(claim.assigned_officer_id) : undefined;
  const documents = db.prepare("SELECT * FROM claim_documents WHERE claim_id = ? ORDER BY created_at").all(claim.id) as unknown as DocumentRow[];
  const assessments = db
    .prepare("SELECT * FROM claim_assessments WHERE claim_id = ? ORDER BY created_at DESC")
    .all(claim.id) as Array<{
    id: string;
    officer_id: string;
    findings: string;
    coverage_eligible: number;
    exclusions_json: string;
    recommended_amount_cents: number;
    created_at: string;
  }>;
  const history = db
    .prepare("SELECT h.*, u.full_name AS actor_name FROM claim_status_history h LEFT JOIN users u ON u.id = h.actor_id WHERE h.claim_id = ? ORDER BY h.created_at")
    .all(claim.id) as Array<{
    from_status: string | null;
    to_status: string;
    notes: string | null;
    created_at: string;
    actor_name: string | null;
  }>;
  const appeals = db.prepare("SELECT * FROM appeals WHERE claim_id = ? ORDER BY created_at DESC").all(claim.id) as Array<{
    id: string;
    appeal_number: string;
    reason: string;
    status: string;
    decision_notes: string | null;
    created_at: string;
  }>;
  const settlement = db.prepare("SELECT * FROM settlements WHERE claim_id = ?").get(claim.id) as unknown as SettlementRow | undefined;

  return {
    ...mapClaim(claim),
    claimantName: claimant?.full_name ?? "Unknown",
    claimantEmail: claimant?.email ?? null,
    assignedOfficerName: officer?.full_name ?? null,
    policy: {
      id: policy.id,
      policyNumber: policy.policy_number,
      status: policy.status,
      effectiveDate: policy.effective_date,
      expiryDate: policy.expiry_date,
      sumInsuredCents: policy.sum_insured_cents,
      deductibleCents: policy.deductible_cents
    },
    product: { id: product.id, code: product.code, name: product.name, category: product.category },
    documents: documents.map((d) => ({
      id: d.id,
      fileName: d.file_name,
      mimeType: d.mime_type,
      sizeBytes: d.size_bytes,
      category: d.category,
      status: d.status,
      sha256: d.sha256,
      createdAt: d.created_at
    })),
    assessments: assessments.map((a) => ({
      id: a.id,
      officerId: a.officer_id,
      findings: a.findings,
      coverageEligible: Boolean(a.coverage_eligible),
      exclusions: parseJson(a.exclusions_json, []),
      recommendedAmountCents: a.recommended_amount_cents,
      createdAt: a.created_at
    })),
    history: history.map((h) => ({
      fromStatus: h.from_status,
      toStatus: h.to_status,
      notes: h.notes,
      actorName: h.actor_name,
      createdAt: h.created_at
    })),
    appeals: appeals.map((a) => ({
      id: a.id,
      appealNumber: a.appeal_number,
      reason: a.reason,
      status: a.status,
      decisionNotes: a.decision_notes,
      createdAt: a.created_at
    })),
    settlement: settlement
      ? {
          id: settlement.id,
          settlementNumber: settlement.settlement_number,
          amountCents: settlement.amount_cents,
          status: settlement.status,
          paymentReference: settlement.payment_reference,
          paidAt: settlement.paid_at,
          createdAt: settlement.created_at
        }
      : null
  };
}

function canAccessClaim(req: RequestWithContext, claim: ClaimRow): boolean {
  if (req.actor!.role !== "policyholder") return true;
  return claim.claimant_id === req.actor!.id;
}

export function assignOfficer(): string | null {
  const db = getDb();
  const officer = db
    .prepare(
      `SELECT u.id, COUNT(c.id) AS load FROM users u
       LEFT JOIN claims c ON c.assigned_officer_id = u.id AND c.status IN ('submitted','incomplete','under_review')
       WHERE u.role = 'claims_officer' AND u.status = 'active'
       GROUP BY u.id ORDER BY load ASC, u.created_at ASC LIMIT 1`
    )
    .get() as { id: string } | undefined;
  return officer?.id ?? null;
}

export function addHistory(claimId: string, from: string | null, to: string, actorId: string | null, notes: string | null) {
  getDb()
    .prepare(
      `INSERT INTO claim_status_history (id, claim_id, from_status, to_status, actor_id, notes) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(newId(), claimId, from, to, actorId, notes);
}

const documentInput = z.object({
  fileName: z.string().min(1).max(200),
  mimeType: z.enum(["application/pdf", "image/png", "image/jpeg", "text/plain"]),
  contentBase64: z.string().min(1),
  category: z.string().min(2).max(50)
});

const createSchema = z.object({
  policyId: z.string().min(1),
  incidentDate: z.string().refine(isDateOnly, "Use YYYY-MM-DD"),
  reportedDate: z.string().refine(isDateOnly, "Use YYYY-MM-DD").optional(),
  claimType: z.string().min(2).max(60),
  description: z.string().min(10).max(2000),
  amountClaimedCents: z.number().int().positive(),
  coverageCode: z.string().min(2).max(60).optional(),
  documents: z.array(documentInput).max(10).default([])
});

router.get(
  "/",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const p = parsePagination(req.query as Record<string, unknown>);
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const type = typeof req.query.type === "string" ? req.query.type : undefined;
    let where = "1=1";
    const params: Array<string | number> = [];
    if (req.actor!.role === "policyholder") {
      where += " AND claimant_id = ?";
      params.push(req.actor!.id);
    }
    if (req.actor!.role === "claims_officer" && req.query.mine === "true") {
      where += " AND assigned_officer_id = ?";
      params.push(req.actor!.id);
    }
    if (status) {
      where += " AND status = ?";
      params.push(status);
    }
    if (type) {
      where += " AND claim_type = ?";
      params.push(type);
    }
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM claims WHERE ${where}`).get(...params) as { c: number }).c;
    const rows = db
      .prepare(`SELECT id FROM claims WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, p.limit, p.offset) as Array<{ id: string }>;
    ok(res, paginated(rows.map((r) => getClaimDetail(r.id)), total, p));
  })
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const claim = getDb().prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (!canAccessClaim(req, claim)) throw forbidden();
    ok(res, getClaimDetail(claim.id));
  })
);

router.post(
  "/",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(createSchema, req.body);
    const db = getDb();
    const policy = db.prepare("SELECT * FROM policies WHERE id = ? OR policy_number = ?").get(body.policyId, body.policyId) as
      | PolicyRow
      | undefined;
    if (!policy) throw notFound("Policy");
    if (req.actor!.role === "policyholder" && policy.customer_id !== req.actor!.id) throw forbidden("You can only claim on your own policy");
    if (body.incidentDate > todayDate()) throw unprocessable("Incident date cannot be in the future");
    if (body.reportedDate && body.reportedDate < body.incidentDate) throw unprocessable("Reported date cannot precede incident date");

    const idempotencyKey = (req.header("idempotency-key") ?? "").trim() || null;
    if (idempotencyKey) {
      const existing = db
        .prepare("SELECT id FROM claims WHERE claimant_id = ? AND idempotency_key = ?")
        .get(policy.customer_id, idempotencyKey) as { id: string } | undefined;
      if (existing) {
        return ok(res, { ...getClaimDetail(existing.id), idempotentReplay: true });
      }
    }

    const duplicate = db
      .prepare(
        `SELECT id FROM claims WHERE policy_id = ? AND incident_date = ? AND claim_type = ? AND amount_claimed_cents = ?
         AND status NOT IN ('rejected','withdrawn','closed') LIMIT 1`
      )
      .get(policy.id, body.incidentDate, body.claimType, body.amountClaimedCents) as { id: string } | undefined;
    if (duplicate) throw conflict("A matching claim already exists for this policy and incident", { existingClaimId: duplicate.id });

    const product = db.prepare("SELECT * FROM products WHERE id = ?").get(policy.product_id) as unknown as ProductRow;
    const coverages = db
      .prepare(
        `SELECT c.*, pc.limit_cents AS selected_limit_cents, pc.deductible_cents AS selected_deductible_cents
         FROM policy_coverages pc JOIN coverage_options c ON c.id = pc.coverage_id WHERE pc.policy_id = ?`
      )
      .all(policy.id) as unknown as Array<CoverageRow & { selected_limit_cents: number; selected_deductible_cents: number }>;

    const eligibility = evaluateEligibility({
      policy,
      product,
      coverages,
      incidentDate: body.incidentDate,
      claimType: body.claimType,
      amountClaimedCents: body.amountClaimedCents,
      coverageCode: body.coverageCode
    });
    if (!eligibility.eligible) {
      throw unprocessable("Claim does not satisfy policy eligibility rules", {
        checks: eligibility.checks,
        exclusions: eligibility.exclusions
      });
    }

    const claimId = newId();
    const claimNumber = generateNumber("CLM");
    const reportedDate = body.reportedDate ?? todayDate();
    const officerId = assignOfficer();

    try {
      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO claims (id, claim_number, policy_id, claimant_id, incident_date, reported_date, claim_type, description,
            amount_claimed_cents, status, deductible_cents, assigned_officer_id, completeness_json, version, idempotency_key)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, '{}', 1, ?)`
        ).run(
          claimId, claimNumber, policy.id, policy.customer_id, body.incidentDate, reportedDate, body.claimType,
          body.description, body.amountClaimedCents, eligibility.deductibleCents, officerId, idempotencyKey
        );
        for (const doc of body.documents ?? []) {
          const stored = storeDocument({ claimId, fileName: doc.fileName, mimeType: doc.mimeType, contentBase64: doc.contentBase64 });
          db.prepare(
            `INSERT INTO claim_documents (id, claim_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_key, category)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(newId(), claimId, req.actor!.id, doc.fileName, doc.mimeType, stored.sizeBytes, stored.sha256, stored.storageKey, doc.category);
        }
        const docs = db.prepare("SELECT * FROM claim_documents WHERE claim_id = ?").all(claimId) as unknown as unknown as DocumentRow[];
        const completeness = computeCompleteness(docs, body.amountClaimedCents);
        const status = completeness.complete ? "under_review" : "incomplete";
        db.prepare("UPDATE claims SET status = ?, completeness_json = ? WHERE id = ?").run(
          status,
          JSON.stringify({ ...completeness, policyActive: true, withinLimit: true, checks: eligibility.checks }),
          claimId
        );
        addHistory(claimId, "submitted", status, req.actor!.id, completeness.complete ? "Documents complete; assigned for assessment" : `Missing: ${completeness.missing.join(", ")}`);
      });
    } catch (err) {
      if (idempotencyKey) {
        const existing = db
          .prepare("SELECT id FROM claims WHERE claimant_id = ? AND idempotency_key = ?")
          .get(policy.customer_id, idempotencyKey) as { id: string } | undefined;
        if (existing) return ok(res, { ...getClaimDetail(existing.id), idempotentReplay: true });
      }
      throw err;
    }

    auditAs(req, "claim.submitted", "claim", claimId, undefined, {
      claimNumber,
      policyId: policy.id,
      amountClaimedCents: body.amountClaimedCents,
      eligibility: eligibility.checks
    });
    recordNotification("email", req.actor!.email, "claim.received", "We received your claim", `Claim ${claimNumber} has been logged.`);
    ok(res, getClaimDetail(claimId), 201);
  })
);

router.post(
  "/:id/documents",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(documentInput, req.body);
    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    const staff = ["claims_officer", "underwriter", "admin"].includes(req.actor!.role);
    if (!staff && claim.claimant_id !== req.actor!.id) throw forbidden();
    if (!["submitted", "incomplete", "under_review"].includes(claim.status)) throw unprocessable(`Documents cannot be added while claim is ${claim.status}`);

    const stored = storeDocument({
      claimId: claim.id,
      fileName: body.fileName,
      mimeType: body.mimeType,
      contentBase64: body.contentBase64
    });
    const docId = newId();
    let newStatus = claim.status;
    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO claim_documents (id, claim_id, uploaded_by, file_name, mime_type, size_bytes, sha256, storage_key, category)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(docId, claim.id, req.actor!.id, body.fileName, body.mimeType, stored.sizeBytes, stored.sha256, stored.storageKey, body.category);
      const docs = db.prepare("SELECT * FROM claim_documents WHERE claim_id = ?").all(claim.id) as unknown as unknown as DocumentRow[];
      const completeness = computeCompleteness(docs, claim.amount_claimed_cents);
      newStatus = completeness.complete && claim.status === "incomplete" ? "under_review" : claim.status;
      db.prepare("UPDATE claims SET status = ?, completeness_json = ? WHERE id = ?").run(
        newStatus,
        JSON.stringify({ ...completeness, policyActive: true, withinLimit: true }),
        claim.id
      );
      if (newStatus !== claim.status) {
        assertTransition(claim.status as unknown as ClaimRow["status"], newStatus as unknown as ClaimRow["status"]);
        addHistory(claim.id, claim.status, newStatus, req.actor!.id, "All required documents received");
      }
    });
    auditAs(req, "document.uploaded", "claim_document", docId, undefined, {
      claimId: claim.id,
      fileName: body.fileName,
      category: body.category,
      sha256: stored.sha256
    });
    ok(res, { id: docId, claimStatus: newStatus, sha256: stored.sha256 }, 201);
  })
);

router.get(
  "/:id/documents",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const claim = getDb().prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (!canAccessClaim(req, claim)) throw forbidden();
    ok(res, getClaimDetail(claim.id)!.documents);
  })
);

router.get(
  "/documents/:documentId/download",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const doc = db.prepare("SELECT * FROM claim_documents WHERE id = ?").get(req.params.documentId) as unknown as DocumentRow | undefined;
    if (!doc) throw notFound("Document");
    const claim = db.prepare("SELECT * FROM claims WHERE id = ?").get(doc.claim_id) as unknown as ClaimRow;
    const allowed =
      req.actor!.role === "admin" ||
      req.actor!.role === "claims_officer" ||
      req.actor!.role === "underwriter" ||
      claim.claimant_id === req.actor!.id;
    if (!allowed) {
      auditAs(req, "document.access_denied", "claim_document", doc.id, undefined, { claimId: claim.id });
      throw forbidden("You are not authorised to access this document");
    }
    const content = readDocument(doc.storage_key);
    auditAs(req, "document.downloaded", "claim_document", doc.id, undefined, { claimId: claim.id, sha256: doc.sha256 });
    res.setHeader("content-type", doc.mime_type);
    res.setHeader("content-disposition", `attachment; filename="${path.basename(doc.file_name)}"`);
    res.setHeader("cache-control", "no-store");
    res.setHeader("x-content-type-options", "nosniff");
    res.send(content);
  })
);

router.post(
  "/:id/assess",
  authenticate,
  authorize("claims_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        findings: z.string().min(10).max(4000),
        coverageEligible: z.boolean(),
        recommendedAmountCents: z.number().int().min(0),
        exclusions: z.array(z.string()).default([])
      }),
      req.body
    );
    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (claim.status !== "under_review") throw unprocessable("Assessment requires a claim under review");
    if (body.recommendedAmountCents > claim.amount_claimed_cents) throw unprocessable("Recommended amount cannot exceed the amount claimed");
    const id = newId();
    db.prepare(
      `INSERT INTO claim_assessments (id, claim_id, officer_id, findings, coverage_eligible, exclusions_json, recommended_amount_cents)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, claim.id, req.actor!.id, body.findings, body.coverageEligible ? 1 : 0, JSON.stringify(body.exclusions), body.recommendedAmountCents);
    if (body.coverageEligible && body.recommendedAmountCents > 0) {
      const cap = Math.max(0, claim.amount_claimed_cents - claim.deductible_cents);
      db.prepare("UPDATE claims SET approved_amount_cents = ? WHERE id = ?").run(
        Math.min(body.recommendedAmountCents, cap),
        claim.id
      );
    }
    auditAs(req, "claim.assessed", "claim", claim.id, undefined, {
      assessmentId: id,
      coverageEligible: body.coverageEligible,
      recommendedAmountCents: body.recommendedAmountCents
    });
    ok(res, { id, claimId: claim.id, coverageEligible: body.coverageEligible, recommendedAmountCents: body.recommendedAmountCents }, 201);
  })
);

router.post(
  "/:id/decision",
  authenticate,
  authorize("claims_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        decision: z.enum(["approved", "rejected"]),
        approvedAmountCents: z.number().int().positive().optional(),
        notes: z.string().min(5).max(2000),
        expectedVersion: z.number().int().positive().optional()
      }),
      req.body
    );
    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (claim.status !== "under_review") throw conflict(`Claim is already ${claim.status}; decisions are final`);
    assertTransition(claim.status, body.decision);
    const assessment = db
      .prepare("SELECT * FROM claim_assessments WHERE claim_id = ? ORDER BY created_at DESC LIMIT 1")
      .get(claim.id) as { coverage_eligible: number; recommended_amount_cents: number } | undefined;

    if (body.decision === "approved") {
      if (!assessment) throw unprocessable("An assessment must be recorded before approval");
      if (!assessment.coverage_eligible) throw unprocessable("Assessment marked the claim as not covered");
      const cap = Math.max(0, claim.amount_claimed_cents - claim.deductible_cents);
      const amount = body.approvedAmountCents ?? assessment.recommended_amount_cents;
      if (amount > cap) throw unprocessable(`Approved amount exceeds payable amount ${cap} after deductible`);
    }

    const expectedVersion = body.expectedVersion ?? claim.version;
    const approvedAmount = body.decision === "approved" ? body.approvedAmountCents ?? assessment!.recommended_amount_cents : null;

    withTransaction(db, () => {
      const updated = db
        .prepare(
          `UPDATE claims SET status = ?, approved_amount_cents = ?, decision_by = ?, decision_at = ?, decision_notes = ?,
            version = version + 1, updated_at = ? WHERE id = ? AND status = 'under_review' AND version = ?`
        )
        .run(
          body.decision, approvedAmount, req.actor!.id, new Date().toISOString(), body.notes,
          new Date().toISOString(), claim.id, expectedVersion
        );
      if (updated.changes !== 1) {
        throw conflict("Claim was modified by another reviewer. Refresh and retry (concurrent decision prevented).");
      }
      addHistory(claim.id, "under_review", body.decision, req.actor!.id, body.notes);
    });

    auditAs(req, `claim.${body.decision}`, "claim", claim.id, { status: "under_review", version: claim.version }, {
      status: body.decision,
      approvedAmountCents: approvedAmount,
      notes: body.notes
    });
    recordNotification("email", req.actor!.email, `claim.${body.decision}`, `Claim ${claim.claim_number} ${body.decision}`, body.notes);
    ok(res, getClaimDetail(claim.id));
  })
);

router.post(
  "/:id/withdraw",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (req.actor!.role === "policyholder" && claim.claimant_id !== req.actor!.id) throw forbidden();
    if (!["submitted", "incomplete", "under_review"].includes(claim.status)) throw conflict(`Claim cannot be withdrawn while ${claim.status}`);
    db.prepare("UPDATE claims SET status = 'withdrawn', version = version + 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), claim.id);
    addHistory(claim.id, claim.status, "withdrawn", req.actor!.id, "Withdrawn by claimant");
    auditAs(req, "claim.withdrawn", "claim", claim.id, { status: claim.status }, { status: "withdrawn" });
    ok(res, getClaimDetail(claim.id));
  })
);

router.post(
  "/:id/appeals",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ reason: z.string().min(20).max(4000) }), req.body);
    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");
    if (req.actor!.role === "policyholder" && claim.claimant_id !== req.actor!.id) throw forbidden();
    if (!["rejected", "approved", "settled", "closed"].includes(claim.status)) throw unprocessable(`Claim cannot be appealed while ${claim.status}`);
    const open = db.prepare("SELECT id FROM appeals WHERE claim_id = ? AND status = 'pending'").get(claim.id);
    if (open) throw conflict("An appeal is already pending for this claim");
    const id = newId();
    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO appeals (id, appeal_number, claim_id, submitted_by, reason) VALUES (?, ?, ?, ?, ?)`
      ).run(id, generateNumber("APL"), claim.id, req.actor!.id, body.reason);
      db.prepare("UPDATE claims SET status = 'appealed', version = version + 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), claim.id);
      addHistory(claim.id, claim.status, "appealed", req.actor!.id, "Appeal lodged");
    });
    auditAs(req, "claim.appealed", "claim", claim.id, { status: claim.status }, { status: "appealed", appealId: id });
    ok(res, getClaimDetail(claim.id), 201);
  })
);

router.post(
  "/appeals/:appealId/decision",
  authenticate,
  authorize("claims_officer", "underwriter", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        decision: z.enum(["upheld", "overturned", "rejected"]),
        notes: z.string().min(5).max(2000),
        approvedAmountCents: z.number().int().positive().optional()
      }),
      req.body
    );
    const db = getDb();
    const appeal = db.prepare("SELECT * FROM appeals WHERE id = ? OR appeal_number = ?").get(req.params.appealId, req.params.appealId) as
      | { id: string; claim_id: string; status: string; appeal_number: string }
      | undefined;
    if (!appeal) throw notFound("Appeal");
    if (appeal.status !== "pending") throw conflict(`Appeal is already ${appeal.status}`);
    const claim = db.prepare("SELECT * FROM claims WHERE id = ?").get(appeal.claim_id) as unknown as ClaimRow;
    if (claim.status !== "appealed") throw conflict("Claim is not in an appealable state");

    withTransaction(db, () => {
      const updated = db
        .prepare("UPDATE appeals SET status = ?, decision_notes = ?, decided_by = ?, decided_at = ? WHERE id = ? AND status = 'pending'")
        .run(body.decision, body.notes, req.actor!.id, new Date().toISOString(), appeal.id);
      if (updated.changes !== 1) throw conflict("Appeal already decided");
      if (body.decision === "overturned") {
        const cap = Math.max(0, claim.amount_claimed_cents - claim.deductible_cents);
        const amount = Math.min(body.approvedAmountCents ?? claim.approved_amount_cents ?? cap, cap);
        db.prepare(
          "UPDATE claims SET status = 'approved', approved_amount_cents = ?, decision_notes = ?, version = version + 1, updated_at = ? WHERE id = ?"
        ).run(amount, `Appeal overturned: ${body.notes}`, new Date().toISOString(), claim.id);
        addHistory(claim.id, "appealed", "approved", req.actor!.id, "Appeal overturned");
      } else {
        db.prepare("UPDATE claims SET status = 'closed', version = version + 1, updated_at = ? WHERE id = ?").run(new Date().toISOString(), claim.id);
        addHistory(claim.id, "appealed", "closed", req.actor!.id, `Appeal ${body.decision}`);
      }
    });
    auditAs(req, `appeal.${body.decision}`, "appeal", appeal.id, { status: "pending" }, { status: body.decision, notes: body.notes });
    ok(res, getClaimDetail(claim.id));
  })
);

router.get(
  "/appeals/list",
  authenticate,
  authorize("claims_officer", "underwriter", "admin"),
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT a.*, c.claim_number, u.full_name AS submitted_by_name FROM appeals a
         JOIN claims c ON c.id = a.claim_id JOIN users u ON u.id = a.submitted_by ORDER BY a.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    ok(
      res,
      rows.map((a) => ({
        id: a.id,
        appealNumber: a.appeal_number,
        claimId: a.claim_id,
        claimNumber: a.claim_number,
        submittedByName: a.submitted_by_name,
        reason: a.reason,
        status: a.status,
        decisionNotes: a.decision_notes,
        createdAt: a.created_at,
        decidedAt: a.decided_at
      }))
    );
  })
);

const settleSchema = z.object({
  amountCents: z.number().int().positive().optional(),
  note: z.string().max(500).optional()
});

router.post(
  "/:id/settlement",
  authenticate,
  authorize("finance_officer", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(settleSchema, req.body ?? {});
    const idempotencyKey = (req.header("idempotency-key") ?? "").trim();
    if (!idempotencyKey) throw unprocessable("Idempotency-Key header is required for settlement");

    const db = getDb();
    const claim = db.prepare("SELECT * FROM claims WHERE id = ? OR claim_number = ?").get(req.params.id, req.params.id) as
      | ClaimRow
      | undefined;
    if (!claim) throw notFound("Claim");

    const existing = db.prepare("SELECT * FROM settlements WHERE claim_id = ? OR idempotency_key = ?").get(claim.id, idempotencyKey) as
      | SettlementRow
      | undefined;
    if (existing) {
      if (existing.idempotency_key !== idempotencyKey) {
        throw conflict("Claim has already been settled; a different Idempotency-Key cannot create a second payment");
      }
      return ok(res, { ...getClaimDetail(claim.id), idempotentReplay: true });
    }
    if (claim.status !== "approved") throw conflict(`Claim must be approved before settlement (current: ${claim.status})`);
    const amount = body.amountCents ?? claim.approved_amount_cents ?? 0;
    if (amount <= 0) throw unprocessable("Approved claim has no payable amount");
    if (amount > (claim.approved_amount_cents ?? 0)) throw unprocessable("Settlement amount cannot exceed the approved amount");

    const settlementId = newId();
    let providerRef = "";
    try {
      withTransaction(db, () => {
        db.prepare(
          `INSERT INTO settlements (id, settlement_number, claim_id, approved_by, amount_cents, status, idempotency_key)
           VALUES (?, ?, ?, ?, ?, 'pending', ?)`
        ).run(settlementId, generateNumber("STL"), claim.id, req.actor!.id, amount, idempotencyKey);
        const payment = createSandboxPayment({ settlementId, amountCents: amount, idempotencyKey });
        providerRef = payment.providerRef;
        db.prepare(
          `INSERT INTO payments (id, settlement_id, provider, provider_ref, amount_cents, status, signature_valid, payload_json)
           VALUES (?, ?, 'sandbox-pay', ?, ?, ?, 1, ?)`
        ).run(newId(), settlementId, providerRef, amount, payment.status, JSON.stringify({ idempotencyKey }));
        db.prepare("UPDATE settlements SET status = 'paid', payment_reference = ?, paid_at = ? WHERE id = ?").run(
          providerRef, new Date().toISOString(), settlementId
        );
        db.prepare(
          "UPDATE claims SET status = 'settled', version = version + 1, updated_at = ? WHERE id = ? AND status = 'approved'"
        ).run(new Date().toISOString(), claim.id);
        addHistory(claim.id, "approved", "settled", req.actor!.id, `Settled ${amount} paise via sandbox payment ${providerRef}`);
      });
    } catch (err) {
      const raced = db.prepare("SELECT * FROM settlements WHERE claim_id = ?").get(claim.id) as unknown as SettlementRow | undefined;
      if (raced && raced.idempotency_key === idempotencyKey) {
        return ok(res, { ...getClaimDetail(claim.id), idempotentReplay: true });
      }
      if (raced) throw conflict("Claim has already been settled by another request");
      throw err;
    }

    auditAs(req, "settlement.paid", "settlement", settlementId, undefined, {
      claimId: claim.id, amountCents: amount, providerRef, idempotencyKey
    });
    recordNotification("email", req.actor!.email, "settlement.paid", "Claim settled", `Payment ${providerRef} recorded.`);
    ok(res, getClaimDetail(claim.id), 201);
  })
);

router.get(
  "/settlements/list",
  authenticate,
  authorize("finance_officer", "admin", "claims_officer"),
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare(
        `SELECT s.*, c.claim_number, p.policy_number, u.full_name AS approved_by_name
         FROM settlements s JOIN claims c ON c.id = s.claim_id JOIN policies p ON p.id = c.policy_id
         JOIN users u ON u.id = s.approved_by ORDER BY s.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;
    ok(
      res,
      rows.map((s) => ({
        id: s.id,
        settlementNumber: s.settlement_number,
        claimId: s.claim_id,
        claimNumber: s.claim_number,
        policyNumber: s.policy_number,
        amountCents: s.amount_cents,
        status: s.status,
        paymentReference: s.payment_reference,
        approvedByName: s.approved_by_name,
        createdAt: s.created_at,
        paidAt: s.paid_at
      }))
    );
  })
);

export default router;
