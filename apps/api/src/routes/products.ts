import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import type { CoverageRow, ProductRow } from "../db/models.js";
import { newId } from "../lib/auth.js";
import { auditAs } from "../lib/audit.js";
import { conflict, notFound } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

function withCoverage(products: ProductRow[]) {
  const db = getDb();
  return products.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    category: p.category,
    description: p.description,
    baseRateBps: p.base_rate_bps,
    minSumInsuredCents: p.min_sum_insured_cents,
    maxSumInsuredCents: p.max_sum_insured_cents,
    termMonths: p.term_months,
    waitingPeriodDays: p.waiting_period_days,
    ruleVersion: p.rule_version,
    active: Boolean(p.active),
    coverages: (db.prepare("SELECT * FROM coverage_options WHERE product_id = ? ORDER BY coverage_type, name").all(p.id) as unknown as CoverageRow[])
      .map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        description: c.description,
        coverageType: c.coverage_type,
        limitCents: c.limit_cents,
        deductibleCents: c.deductible_cents,
        premiumBps: c.premium_bps,
        isOptional: Boolean(c.is_optional)
      }))
  }));
}

router.get(
  "/",
  authenticate,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const category = typeof req.query.category === "string" ? req.query.category : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    let sql = "SELECT * FROM products WHERE active = 1";
    const params: string[] = [];
    if (category) {
      sql += " AND category = ?";
      params.push(category);
    }
    if (search) {
      sql += " AND (lower(name) LIKE ? OR lower(description) LIKE ?)";
      params.push(`%${search.toLowerCase()}%`, `%${search.toLowerCase()}%`);
    }
    sql += " ORDER BY name";
    const rows = db.prepare(sql).all(...params) as unknown as unknown as ProductRow[];
    ok(res, withCoverage(rows));
  })
);

router.get(
  "/:id",
  authenticate,
  asyncHandler(async (req, res) => {
    const product = getDb().prepare("SELECT * FROM products WHERE id = ? OR code = ?").get(req.params.id, req.params.id) as
      | ProductRow
      | undefined;
    if (!product) throw notFound("Product");
    ok(res, withCoverage([product])[0]);
  })
);

const coverageSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  description: z.string().min(5).max(500),
  coverageType: z.enum(["base", "optional"]),
  limitCents: z.number().int().min(0),
  deductibleCents: z.number().int().min(0).default(0),
  premiumBps: z.number().int().min(0).max(10_000).default(0),
  isOptional: z.boolean().default(true)
});

const productSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  category: z.enum(["auto", "home", "health", "travel", "life", "business"]),
  description: z.string().min(10).max(1000),
  baseRateBps: z.number().int().min(0).max(10_000),
  minSumInsuredCents: z.number().int().positive(),
  maxSumInsuredCents: z.number().int().positive(),
  termMonths: z.number().int().positive().max(120).default(12),
  waitingPeriodDays: z.number().int().min(0).max(365).default(0),
  coverages: z.array(coverageSchema).min(1)
});

router.post(
  "/",
  authenticate,
  authorize("admin", "underwriter"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(productSchema, req.body);
    if (body.maxSumInsuredCents < body.minSumInsuredCents) throw conflict("maxSumInsuredCents must be >= minSumInsuredCents");
    const db = getDb();
    const exists = db.prepare("SELECT id FROM products WHERE code = ?").get(body.code);
    if (exists) throw conflict("Product code already exists");
    const id = newId();
    db.prepare(
      `INSERT INTO products (id, code, name, category, description, base_rate_bps, min_sum_insured_cents, max_sum_insured_cents, term_months, waiting_period_days)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, body.code, body.name, body.category, body.description, body.baseRateBps, body.minSumInsuredCents, body.maxSumInsuredCents, body.termMonths, body.waitingPeriodDays);
    const insertCoverage = db.prepare(
      `INSERT INTO coverage_options (id, product_id, code, name, description, coverage_type, limit_cents, deductible_cents, premium_bps, is_optional)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const c of body.coverages) {
      insertCoverage.run(newId(), id, c.code, c.name, c.description, c.coverageType, c.limitCents, c.deductibleCents, c.premiumBps, c.isOptional ? 1 : 0);
    }
    auditAs(req, "product.created", "product", id, undefined, { code: body.code, name: body.name });
    const created = db.prepare("SELECT * FROM products WHERE id = ?").get(id) as unknown as unknown as ProductRow;
    ok(res, withCoverage([created])[0], 201);
  })
);

router.patch(
  "/:id",
  authenticate,
  authorize("admin", "underwriter"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(productSchema.partial().omit({ coverages: true }), req.body);
    const db = getDb();
    const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id) as unknown as ProductRow | undefined;
    if (!existing) throw notFound("Product");
    const fields: string[] = [];
    const values: Array<string | number> = [];
    const map: Record<string, string> = {
      code: "code",
      name: "name",
      category: "category",
      description: "description",
      baseRateBps: "base_rate_bps",
      minSumInsuredCents: "min_sum_insured_cents",
      maxSumInsuredCents: "max_sum_insured_cents",
      termMonths: "term_months",
      waitingPeriodDays: "waiting_period_days"
    };
    for (const [key, column] of Object.entries(map)) {
      if (key in body) {
        fields.push(`${column} = ?`);
        values.push((body as Record<string, string | number>)[key]);
      }
    }
    if (fields.length === 0) return ok(res, withCoverage([existing])[0]);
    db.prepare(`UPDATE products SET ${fields.join(", ")} WHERE id = ?`).run(...values, req.params.id);
    auditAs(req, "product.updated", "product", req.params.id, existing, body);
    const updated = db.prepare("SELECT * FROM products WHERE id = ?").get(req.params.id) as unknown as unknown as ProductRow;
    ok(res, withCoverage([updated])[0]);
  })
);

export default router;
