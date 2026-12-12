import { Router } from "express";
import { getDb } from "../db/database.js";
import { asyncHandler, ok } from "../lib/http.js";
import { config } from "../config.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

router.get(
  "/summary",
  authenticate,
  authorize("agent", "underwriter", "claims_officer", "finance_officer", "admin"),
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const count = (sql: string) => (db.prepare(sql).get() as { c: number }).c;
    const sum = (sql: string) => (db.prepare(sql).get() as { s: number | null }).s ?? 0;
    const byStatus = (table: string) =>
      Object.fromEntries((db.prepare(`SELECT status, COUNT(*) AS c FROM ${table} GROUP BY status`).all() as Array<{ status: string; c: number }>).map((r) => [r.status, r.c]));

    const totalPremiums = sum("SELECT SUM(total_premium_cents) AS s FROM quotes WHERE status = 'accepted'");
    const writtenPremiums = sum("SELECT SUM(annual_premium_cents) AS s FROM policies WHERE status = 'active'");
    const settledAmount = sum("SELECT SUM(amount_cents) AS s FROM settlements WHERE status = 'paid'");
    const approvedOutstanding = sum("SELECT SUM(approved_amount_cents) AS s FROM claims WHERE status = 'approved'");
    const claimsTotal = count("SELECT COUNT(*) AS c FROM claims");
    const settledClaims = count("SELECT COUNT(*) AS c FROM claims WHERE status = 'settled'");

    ok(res, {
      generatedAt: new Date().toISOString(),
      quotes: { total: count("SELECT COUNT(*) AS c FROM quotes"), byStatus: byStatus("quotes") },
      policies: { total: count("SELECT COUNT(*) AS c FROM policies"), byStatus: byStatus("policies"), writtenPremiumCents: writtenPremiums },
      claims: {
        total: claimsTotal,
        byStatus: byStatus("claims"),
        settledCount: settledClaims,
        approvedOutstandingCents: approvedOutstanding,
        lossRatio: writtenPremiums > 0 ? Number(((settledAmount / writtenPremiums) * 100).toFixed(2)) : 0
      },
      settlements: {
        total: count("SELECT COUNT(*) AS c FROM settlements"),
        paidAmountCents: settledAmount,
        byStatus: byStatus("settlements")
      },
      customers: { total: count("SELECT COUNT(*) AS c FROM users WHERE role = 'policyholder'") },
      acceptedPremiumCents: totalPremiums,
      taxRateBps: config.taxRateBps
    });
  })
);

router.get(
  "/analytics",
  authenticate,
  authorize("agent", "underwriter", "claims_officer", "finance_officer", "admin"),
  asyncHandler(async (_req, res) => {
    // Proxy to the FastAPI analytics service with a short timeout and a transparent fallback.
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const response = await fetch(`${config.pythonServiceUrl}/v1/analytics/claims`, { signal: controller.signal });
      clearTimeout(timer);
      if (response.ok) {
        const data = await response.json();
        return ok(res, { ...(data as object), source: "python-service" });
      }
    } catch {
      /* fall through */
    }
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT claim_type, status, amount_claimed_cents, approved_amount_cents, created_at, decision_at
         FROM claims ORDER BY created_at DESC`
      )
      .all() as Array<{
      claim_type: string;
      status: string;
      amount_claimed_cents: number;
      approved_amount_cents: number | null;
      created_at: string;
      decision_at: string | null;
    }>;
    const byType: Record<string, { count: number; claimedCents: number; approvedCents: number }> = {};
    let totalDecisionMs = 0;
    let decided = 0;
    for (const r of rows) {
      byType[r.claim_type] ??= { count: 0, claimedCents: 0, approvedCents: 0 };
      byType[r.claim_type].count += 1;
      byType[r.claim_type].claimedCents += r.amount_claimed_cents;
      byType[r.claim_type].approvedCents += r.approved_amount_cents ?? 0;
      if (r.decision_at) {
        totalDecisionMs += Date.parse(r.decision_at) - Date.parse(r.created_at);
        decided += 1;
      }
    }
    ok(res, {
      source: "typescript-fallback",
      generatedAt: new Date().toISOString(),
      totalClaims: rows.length,
      averageDecisionHours: decided > 0 ? Number((totalDecisionMs / decided / 3_600_000).toFixed(2)) : 0,
      byType: Object.entries(byType).map(([type, v]) => ({
        type,
        count: v.count,
        claimedCents: v.claimedCents,
        approvedCents: v.approvedCents,
        approvalRate: v.claimedCents > 0 ? Number(((v.approvedCents / v.claimedCents) * 100).toFixed(2)) : 0
      })),
      anomalyIndicators: rows
        .filter((r) => r.amount_claimed_cents > 8_000_000 && r.status === "submitted")
        .map((r) => ({ indicator: "high_value_open_claim", amountCents: r.amount_claimed_cents }))
    });
  })
);

router.get(
  "/underwriting",
  authenticate,
  authorize("underwriter", "admin"),
  asyncHandler(async (_req, res) => {
    const db = getDb();
    const referrals = db
      .prepare(
        `SELECT q.id, q.quote_number, q.risk_score, q.underwriting_status, u.full_name AS customer_name
         FROM quotes q JOIN users u ON u.id = q.customer_id
         WHERE q.underwriting_status = 'referred' AND q.status = 'quoted' ORDER BY q.risk_score DESC`
      )
      .all() as Array<{ id: string; quote_number: string; risk_score: number; underwriting_status: string; customer_name: string }>;
    const byRisk = db
      .prepare(
        `SELECT CASE WHEN risk_score >= 65 THEN 'high' WHEN risk_score >= 40 THEN 'medium' ELSE 'low' END AS band, COUNT(*) AS c
         FROM quotes GROUP BY band`
      )
      .all() as Array<{ band: string; c: number }>;
    ok(res, {
      referrals: referrals.map((r) => ({
        id: r.id,
        quoteNumber: r.quote_number,
        riskScore: r.risk_score,
        customerName: r.customer_name,
        underwritingStatus: r.underwriting_status
      })),
      riskDistribution: Object.fromEntries(byRisk.map((r) => [r.band, r.c]))
    });
  })
);

export default router;
