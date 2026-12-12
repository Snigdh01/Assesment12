import { Router } from "express";
import { getDb } from "../db/database.js";
import { asyncHandler, ok } from "../lib/http.js";
import { authenticate } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

router.get(
  "/me/summary",
  authenticate,
  asyncHandler(async (req: RequestWithContext, res) => {
    const db = getDb();
    const role = req.actor!.role;
    if (role === "policyholder") {
      const policies = db.prepare("SELECT COUNT(*) AS c FROM policies WHERE customer_id = ? AND status = 'active'").get(req.actor!.id) as { c: number };
      const claims = db.prepare("SELECT COUNT(*) AS c FROM claims WHERE claimant_id = ?").get(req.actor!.id) as { c: number };
      const openClaims = db
        .prepare("SELECT COUNT(*) AS c FROM claims WHERE claimant_id = ? AND status IN ('submitted','incomplete','under_review','appealed')")
        .get(req.actor!.id) as { c: number };
      const due = db
        .prepare("SELECT policy_number, expiry_date FROM policies WHERE customer_id = ? AND status = 'active' AND expiry_date <= date('now','+30 day') ORDER BY expiry_date")
        .all(req.actor!.id) as Array<{ policy_number: string; expiry_date: string }>;
      return ok(res, {
        role,
        activePolicies: policies.c,
        totalClaims: claims.c,
        openClaims: openClaims.c,
        renewalsDue: due.map((d) => ({ policyNumber: d.policy_number, expiryDate: d.expiry_date }))
      });
    }
    const claimsByStatus = Object.fromEntries(
      (db.prepare("SELECT status, COUNT(*) AS c FROM claims GROUP BY status").all() as Array<{ status: string; c: number }>).map((r) => [r.status, r.c])
    );
    ok(res, {
      role,
      quotesAwaitingUnderwriting: (db.prepare("SELECT COUNT(*) AS c FROM quotes WHERE underwriting_status = 'referred' AND status = 'quoted'").get() as { c: number }).c,
      claimsByStatus,
      claimsAwaitingReview: (db.prepare("SELECT COUNT(*) AS c FROM claims WHERE status IN ('submitted','incomplete','under_review')").get() as { c: number }).c,
      approvedAwaitingSettlement: (db.prepare("SELECT COUNT(*) AS c FROM claims WHERE status = 'approved'").get() as { c: number }).c,
      appealsPending: (db.prepare("SELECT COUNT(*) AS c FROM appeals WHERE status = 'pending'").get() as { c: number }).c
    });
  })
);

export default router;
