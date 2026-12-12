import { Router } from "express";
import crypto from "node:crypto";
import { getDb } from "../db/database.js";
import { asyncHandler, ok } from "../lib/http.js";
import { verifySignature } from "../lib/integrations.js";
import { badRequest, notFound, unauthorized } from "../lib/errors.js";
import { newId } from "../lib/auth.js";

const router = Router();

interface RawRequest {
  rawBody?: Buffer;
}

/**
 * Payment provider webhook.
 * - HMAC-SHA256 signature is verified against the raw body before parsing.
 * - Events are idempotent: a repeated provider reference returns 200 without side effects.
 */
router.post(
  "/payments",
  asyncHandler(async (req, res) => {
    const raw = (req as unknown as RawRequest).rawBody?.toString("utf8") ?? "";
    const signature = req.header("x-payment-signature");
    if (!verifySignature(raw, signature)) throw unauthorized("Invalid payment webhook signature");

    const body = req.body as {
      eventId?: string;
      providerRef?: string;
      settlementId?: string;
      amountCents?: number;
      status?: string;
    };
    if (!body.providerRef || !body.status) throw badRequest("providerRef and status are required");
    if (!["succeeded", "failed", "refunded"].includes(body.status)) throw badRequest("Unsupported payment status");

    const db = getDb();
    const payment = db.prepare("SELECT * FROM payments WHERE provider_ref = ?").get(body.providerRef) as
      | { id: string; settlement_id: string; amount_cents: number; status: string }
      | undefined;
    if (!payment) throw notFound("Payment");

    if (payment.status === body.status) {
      return ok(res, { received: true, duplicate: true, providerRef: body.providerRef });
    }

    db.prepare(
      `INSERT INTO integration_events (id, provider, event_type, external_id, status, payload_json)
       VALUES (?, 'sandbox-pay', 'webhook.received', ?, 'processed', ?)`
    ).run(newId(), body.providerRef, JSON.stringify({ eventId: body.eventId, status: body.status }));

    db.prepare("UPDATE payments SET status = ? WHERE provider_ref = ?").run(body.status, body.providerRef);
    if (body.status === "succeeded") {
      db.prepare("UPDATE settlements SET status = 'paid', paid_at = ? WHERE id = ?").run(new Date().toISOString(), payment.settlement_id);
    } else if (body.status === "failed") {
      db.prepare("UPDATE settlements SET status = 'failed' WHERE id = ?").run(payment.settlement_id);
    } else {
      db.prepare("UPDATE settlements SET status = 'reversed' WHERE id = ?").run(payment.settlement_id);
    }

    ok(res, { received: true, duplicate: false, providerRef: body.providerRef });
  })
);

export function signWebhookForTest(payload: string): string {
  return "sha256=" + crypto.createHmac("sha256", process.env.PAYMENT_WEBHOOK_SECRET ?? "whsec_dev_insurecore").update(payload).digest("hex");
}

export default router;
