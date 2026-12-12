import { Router } from "express";
import { z } from "zod";
import { getDb } from "../db/database.js";
import { auditAs } from "../lib/audit.js";
import { notFound } from "../lib/errors.js";
import { asyncHandler, ok, validate } from "../lib/http.js";
import { authenticate, authorize } from "../middleware/auth.js";
import type { RequestWithContext } from "../middleware/requestContext.js";

const router = Router();

router.get(
  "/customers",
  authenticate,
  authorize("agent", "admin", "underwriter"),
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare("SELECT id, email, full_name, phone, created_at FROM users WHERE role = 'policyholder' AND status = 'active' ORDER BY full_name")
      .all() as Array<{ id: string; email: string; full_name: string; phone: string | null; created_at: string }>;
    ok(res, rows.map((u) => ({ id: u.id, email: u.email, fullName: u.full_name, phone: u.phone, createdAt: u.created_at })));
  })
);

router.get(
  "/users",
  authenticate,
  authorize("admin"),
  asyncHandler(async (_req, res) => {
    const rows = getDb()
      .prepare("SELECT id, email, full_name, role, phone, status, created_at FROM users ORDER BY created_at")
      .all() as Array<{ id: string; email: string; full_name: string; role: string; phone: string | null; status: string; created_at: string }>;
    ok(
      res,
      rows.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        phone: u.phone,
        status: u.status,
        createdAt: u.created_at
      }))
    );
  })
);

router.patch(
  "/users/:id/status",
  authenticate,
  authorize("admin"),
  asyncHandler(async (req: RequestWithContext, res) => {
    const body = validate(z.object({ status: z.enum(["active", "suspended"]) }), req.body);
    const db = getDb();
    const user = db.prepare("SELECT id, status FROM users WHERE id = ?").get(req.params.id) as
      | { id: string; status: string }
      | undefined;
    if (!user) throw notFound("User");
    if (user.id === req.actor!.id) throw notFound("You cannot change your own status");
    db.prepare("UPDATE users SET status = ? WHERE id = ?").run(body.status, user.id);
    auditAs(req, "user.status_changed", "user", user.id, { status: user.status }, { status: body.status });
    ok(res, { id: user.id, status: body.status });
  })
);

router.get(
  "/integrations",
  authenticate,
  authorize("admin", "finance_officer"),
  asyncHandler(async (_req, res) => {
    const events = getDb()
      .prepare("SELECT * FROM integration_events ORDER BY created_at DESC LIMIT 100")
      .all() as Array<Record<string, unknown>>;
    const notifications = getDb()
      .prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100")
      .all() as Array<Record<string, unknown>>;
    ok(res, {
      events: events.map((e) => ({
        id: e.id,
        provider: e.provider,
        eventType: e.event_type,
        externalId: e.external_id,
        status: e.status,
        attempts: e.attempts,
        createdAt: e.created_at
      })),
      notifications: notifications.map((n) => ({
        id: n.id,
        channel: n.channel,
        recipient: n.recipient,
        template: n.template,
        subject: n.subject,
        status: n.status,
        createdAt: n.created_at
      }))
    });
  })
);

export default router;
