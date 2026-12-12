import { Router } from "express";
import { z } from "zod";
import { getDb, findUserById, withTransaction } from "../db/database.js";
import type { CoverageRow, PolicyRow, ProductRow, QuoteRow } from "../db/models.js";
import { generateNumber, newId } from "../lib/auth.js";
import { auditAs } from "../lib/audit.js";
import { addMonths, todayDate } from "../lib/dates.js";
import { conflict, forbidden, notFound, unprocessable } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { recordNotification } from "../lib/integrations.js";
import { parsePagination, paginated } from "../lib/pagination.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";
import { ratePremium } from "../services/rating.js";

const router = Router();

export function getQuoteDetail(id: string) {
  const db = getDb();
  const quote = db.prepare("SELECT * FROM quotes WHERE id = ? OR quote_number = ?").get(id, id) as QuoteRow | undefined;
  if (!quote) return undefined;
  const product = db.prepare("SELECT * FROM products WHERE id = ?").get(quote.product_id) as unknown as ProductRow;
  const customer = findUserById(quote.customer_id);
  const agent = quote.agent_id ? findUserById(quote.agent_id) : undefined;
  const coverages = db
    .prepare(
      `SELECT qc.*, c.code, c.name, c.coverage_type, c.description
       FROM quote_coverages qc JOIN coverage_options c ON c.id = qc.coverage_id
       WHERE qc.quote_id = ? ORDER BY c.coverage_type, c.name`
    )
    .all(quote.id) as Array<{
    id: string;
    coverage_id: string;
    code: string;
    name: string;
    coverage_type: string;
    description: string;
    limit_cents: number;
    deductible_cents: number;
    premium_cents: number;
  }>;
  const policy = db.prepare("SELECT id, policy_number, status FROM policies WHERE quote_id = ?").get(quote.id) as
    | { id: string; policy_number: string; status: string }
    | undefined;
  return {
    id: quote.id,
    quoteNumber: quote.quote_number,
    customerId: quote.customer_id,
    customerName: customer?.full_name ?? "Unknown",
    agentId: quote.agent_id,
    agentName: agent?.full_name ?? null,
    product: { id: product.id, code: product.code, name: product.name, category: product.category },
    sumInsuredCents: quote.sum_insured_cents,
    termMonths: quote.term_months,
    deductibleCents: quote.deductible_cents,
    basePremiumCents: quote.base_premium_cents,
    addonPremiumCents: quote.addon_premium_cents,
    taxesCents: quote.taxes_cents,
    totalPremiumCents: quote.total_premium_cents,
    status: quote.status,
    underwritingStatus: quote.underwriting_status,
    riskScore: quote.risk_score,
    ruleVersion: quote.rule_version,
    validUntil: quote.valid_until,
    notes: quote.notes,
    createdAt: quote.created_at,
    updatedAt: quote.updated_at,
    policy: policy ?? null,
    coverages: coverages.map((c) => ({
      coverageId: c.coverage_id,
      code: c.code,
      name: c.name,
      coverageType: c.coverage_type,
      description: c.description,
      limitCents: c.limit_cents,
      deductibleCents: c.deductible_cents,
      premiumCents: c.premium_cents
    }))
  };
}

function canAccessQuote(req: RequestWithContext, quote: QuoteRow): boolean {
  const role = req.actor!.role;
  if (role === "admin" || role === "underwriter" || role === "agent" || role === "claims_officer") return true;
  return quote.customer_id === req.actor!.id;
}

const createSchema = z.object({
  productId: z.string().min(1),
  customerId: z.string().min(1).optional(),
  sumInsuredCents: z.number().int().positive(),
  coverageCodes: z.array(z.string()).default([]),
  deductibleCents: z.number().int().min(0).optional(),
  riskFactors: z
    .object({
      ageYears: z.number().int().min(0).max(120).optional(),
      priorClaims: z.number().int().min(0).max(20).optional(),
      claimFreeYears: z.number().int().min(0).max(50).optional()
    })
    .optional(),
  notes: z.string().max(1000).optional()
});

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
    const total = (db.prepare(`SELECT COUNT(*) AS c FROM quotes WHERE ${where}`).get(...params) as { c: number }).c;
    const rows = db
      .prepare(`SELECT id FROM quotes WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...params, p.limit, p.offset) as Array<{ id: string }>;
    ok(res, paginated(rows.map((r) => getQuoteDetail(r.id)), total, p));
  })
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const quote = getDb().prepare("SELECT * FROM quotes WHERE id = ? OR quote_number = ?").get(req.params.id, req.params.id) as
      | QuoteRow
      | undefined;
    if (!quote) throw notFound("Quote");
    if (!canAccessQuote(req, quote)) throw forbidden();
    ok(res, getQuoteDetail(quote.id));
  })
);

router.post(
  "/",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(createSchema, req.body);
    const db = getDb();
    const product = db.prepare("SELECT * FROM products WHERE id = ? AND active = 1").get(body.productId) as unknown as ProductRow | undefined;
    if (!product) throw notFound("Product");

    let customerId = body.customerId;
    if (req.actor!.role === "policyholder") {
      if (customerId && customerId !== req.actor!.id) throw forbidden("Policyholders can only request their own quotes");
      customerId = req.actor!.id;
    }
    if (!customerId) throw unprocessable("customerId is required when quoting on behalf of a customer");
    const customer = findUserById(customerId);
    if (!customer || customer.role !== "policyholder") throw unprocessable("customerId must reference a policyholder");

    if (body.sumInsuredCents < product.min_sum_insured_cents || body.sumInsuredCents > product.max_sum_insured_cents) {
      throw unprocessable(
        `Sum insured must be between ${product.min_sum_insured_cents} and ${product.max_sum_insured_cents} paise for ${product.name}`
      );
    }

    const allCoverages = db.prepare("SELECT * FROM coverage_options WHERE product_id = ?").all(product.id) as unknown as unknown as CoverageRow[];
    const baseCoverages = allCoverages.filter((c) => c.coverage_type === "base");
    const requestedCodes = body.coverageCodes ?? [];
    const selectedOptional = allCoverages.filter((c) => c.is_optional === 1 && requestedCodes.includes(c.code));
    const unknown = requestedCodes.filter((code) => !allCoverages.some((c) => c.code === code));
    if (unknown.length > 0) throw unprocessable(`Unknown coverage code(s): ${unknown.join(", ")}`);

    const deductible =
      body.deductibleCents ?? Math.max(0, ...baseCoverages.map((c) => c.deductible_cents), 0);
    const selected = [...baseCoverages, ...selectedOptional];

    const rating = await ratePremium({
      productCode: product.code,
      baseRateBps: product.base_rate_bps,
      sumInsuredCents: body.sumInsuredCents,
      termMonths: product.term_months,
      deductibleCents: deductible,
      ruleVersion: product.rule_version,
      riskFactors: body.riskFactors,
      coverages: selectedOptional.map((c) => ({
        code: c.code,
        name: c.name,
        premiumBps: c.premium_bps,
        limitCents: c.limit_cents,
        deductibleCents: c.deductible_cents
      }))
    });

    const underwritingStatus = rating.riskScore >= 65 ? "referred" : "approved";
    const quoteId = newId();
    const validUntil = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const quoteNumber = generateNumber("QT");

    withTransaction(db, () => {
      db.prepare(
        `INSERT INTO quotes (id, quote_number, customer_id, agent_id, product_id, sum_insured_cents, term_months, deductible_cents,
          base_premium_cents, addon_premium_cents, taxes_cents, total_premium_cents, status, underwriting_status, risk_score, rule_version, valid_until, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'quoted', ?, ?, ?, ?, ?)`
      ).run(
        quoteId, quoteNumber, customerId, req.actor!.role === "agent" ? req.actor!.id : null, product.id,
        body.sumInsuredCents, product.term_months, deductible, rating.basePremiumCents, rating.addonPremiumCents,
        rating.taxesCents, rating.totalPremiumCents, underwritingStatus, rating.riskScore, rating.ruleVersion, validUntil, body.notes ?? null
      );
      const insertCoverage = db.prepare(
        `INSERT INTO quote_coverages (id, quote_id, coverage_id, limit_cents, deductible_cents, premium_cents)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const c of selected) {
        const premium = rating.breakdown.find((b) => b.code === c.code)?.premiumCents ?? 0;
        insertCoverage.run(newId(), quoteId, c.id, c.limit_cents, c.deductible_cents, premium);
      }
    });

    auditAs(req, "quote.created", "quote", quoteId, undefined, {
      quoteNumber, product: product.code, totalPremiumCents: rating.totalPremiumCents, engine: rating.engine
    });
    const detail = getQuoteDetail(quoteId)!;
    ok(res, { ...detail, ratingEngine: rating.engine }, 201);
  })
);

router.post(
  "/:id/underwriting",
  authenticate,
  authorize("underwriter", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(
      z.object({
        decision: z.enum(["approved", "declined", "referred"]),
        notes: z.string().max(1000).optional()
      }),
      req.body
    );
    const db = getDb();
    const quote = db.prepare("SELECT * FROM quotes WHERE id = ? OR quote_number = ?").get(req.params.id, req.params.id) as
      | QuoteRow
      | undefined;
    if (!quote) throw notFound("Quote");
    if (quote.status !== "quoted") throw conflict(`Quote is already ${quote.status}`);
    const result = db
      .prepare("UPDATE quotes SET underwriting_status = ?, notes = COALESCE(?, notes), updated_at = ? WHERE id = ?")
      .run(body.decision, body.notes ?? null, new Date().toISOString(), quote.id);
    if (result.changes !== 1) throw conflict("Quote could not be updated");
    auditAs(req, `quote.underwriting_${body.decision}`, "quote", quote.id, { underwriting_status: quote.underwriting_status }, {
      underwriting_status: body.decision,
      notes: body.notes
    });
    recordNotification("email", req.actor!.email, "underwriting.decision", "Underwriting decision recorded", `Quote ${quote.quote_number} was ${body.decision}.`);
    ok(res, getQuoteDetail(quote.id));
  })
);

router.post(
  "/:id/accept",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const quote = db.prepare("SELECT * FROM quotes WHERE id = ? OR quote_number = ?").get(req.params.id, req.params.id) as
      | QuoteRow
      | undefined;
    if (!quote) throw notFound("Quote");
    if (req.actor!.role === "policyholder" && quote.customer_id !== req.actor!.id) throw forbidden();
    if (quote.status !== "quoted") throw conflict(`Quote cannot be accepted while ${quote.status}`);
    if (quote.valid_until < todayDate()) throw unprocessable("Quote has expired; request a new quote");
    if (quote.underwriting_status !== "approved") {
      throw unprocessable(`Underwriting must approve the quote before acceptance (current: ${quote.underwriting_status})`);
    }
    const product = db.prepare("SELECT * FROM products WHERE id = ?").get(quote.product_id) as unknown as ProductRow;
    const policyId = newId();
    const policyNumber = generateNumber("POL");
    const effectiveDate = todayDate();
    const expiryDate = addMonths(effectiveDate, quote.term_months);

    const policy = withTransaction(db, () => {
      const existing = db.prepare("SELECT * FROM policies WHERE quote_id = ?").get(quote.id) as unknown as PolicyRow | undefined;
      if (existing) return existing;
      db.prepare(
        `INSERT INTO policies (id, policy_number, quote_id, customer_id, agent_id, product_id, status, effective_date, expiry_date,
          sum_insured_cents, deductible_cents, annual_premium_cents, rule_version)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)`
      ).run(
        policyId, policyNumber, quote.id, quote.customer_id, quote.agent_id ?? (req.actor!.role === "agent" ? req.actor!.id : null),
        product.id, effectiveDate, expiryDate, quote.sum_insured_cents, quote.deductible_cents, quote.total_premium_cents, quote.rule_version
      );
      const coverages = db.prepare("SELECT * FROM quote_coverages WHERE quote_id = ?").all(quote.id) as Array<{
        coverage_id: string;
        limit_cents: number;
        deductible_cents: number;
      }>;
      const insertPc = db.prepare(
        `INSERT INTO policy_coverages (id, policy_id, coverage_id, limit_cents, deductible_cents) VALUES (?, ?, ?, ?, ?)`
      );
      for (const c of coverages) insertPc.run(newId(), policyId, c.coverage_id, c.limit_cents, c.deductible_cents);
      const customer = findUserById(quote.customer_id)!;
      db.prepare(
        `INSERT INTO insured_parties (id, policy_id, full_name, relationship, date_of_birth, id_reference_masked)
         VALUES (?, ?, ?, 'self', NULL, NULL)`
      ).run(newId(), policyId, customer.full_name);
      db.prepare("UPDATE quotes SET status = 'accepted', updated_at = ? WHERE id = ?").run(new Date().toISOString(), quote.id);
      return db.prepare("SELECT * FROM policies WHERE id = ?").get(policyId) as unknown as PolicyRow;
    });

    auditAs(req, "policy.issued", "policy", policy.id, undefined, {
      policyNumber: policy.policy_number,
      quoteId: quote.id,
      premiumCents: policy.annual_premium_cents
    });
    const customer = findUserById(quote.customer_id);
    if (customer) {
      recordNotification("email", customer.email, "policy.issued", "Your InsureCore policy is active", `Policy ${policy.policy_number} is effective ${policy.effective_date}.`);
    }
    ok(res, { policy: mapPolicy(policy), quote: getQuoteDetail(quote.id) }, 201);
  })
);

router.post(
  "/:id/decline",
  authenticate,
  authorize("policyholder", "agent", "admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const quote = db.prepare("SELECT * FROM quotes WHERE id = ? OR quote_number = ?").get(req.params.id, req.params.id) as
      | QuoteRow
      | undefined;
    if (!quote) throw notFound("Quote");
    if (req.actor!.role === "policyholder" && quote.customer_id !== req.actor!.id) throw forbidden();
    if (quote.status !== "quoted") throw conflict(`Quote cannot be declined while ${quote.status}`);
    db.prepare("UPDATE quotes SET status = 'declined', updated_at = ? WHERE id = ?").run(new Date().toISOString(), quote.id);
    auditAs(req, "quote.declined", "quote", quote.id, { status: quote.status }, { status: "declined" });
    ok(res, getQuoteDetail(quote.id));
  })
);

export function mapPolicy(p: PolicyRow) {
  return {
    id: p.id,
    policyNumber: p.policy_number,
    quoteId: p.quote_id,
    customerId: p.customer_id,
    agentId: p.agent_id,
    productId: p.product_id,
    status: p.status,
    effectiveDate: p.effective_date,
    expiryDate: p.expiry_date,
    sumInsuredCents: p.sum_insured_cents,
    deductibleCents: p.deductible_cents,
    annualPremiumCents: p.annual_premium_cents,
    ruleVersion: p.rule_version,
    createdAt: p.created_at,
    updatedAt: p.updated_at
  };
}

export default router;
