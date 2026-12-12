import crypto from "node:crypto";
import { config } from "../config.js";
import { getDb } from "../db/database.js";
import { newId } from "./auth.js";

export function signPayload(payload: string, secret = config.paymentWebhookSecret): string {
  return "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifySignature(payload: string, signature: string | undefined): boolean {
  if (!signature) return false;
  const expected = signPayload(payload);
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Deterministic sandbox payment reference: retries produce the same provider reference. */
export function createSandboxPayment(input: { settlementId: string; amountCents: number; idempotencyKey: string }) {
  const providerRef = "PAY-" + crypto.createHash("sha256").update(input.idempotencyKey).digest("hex").slice(0, 20).toUpperCase();
  const eventId = newId();
  getDb()
    .prepare(
      `INSERT INTO integration_events (id, provider, event_type, external_id, status, payload_json)
       VALUES (?, 'sandbox-pay', 'payment.created', ?, 'processed', ?)`
    )
    .run(
      eventId,
      providerRef,
      JSON.stringify({ settlementId: input.settlementId, amountCents: input.amountCents })
    );
  return { providerRef, status: "succeeded" as const };
}

export function recordNotification(channel: "email" | "sms", recipient: string, template: string, subject: string, body: string) {
  getDb()
    .prepare(
      `INSERT INTO notifications (id, channel, recipient, template, subject, body, status)
       VALUES (?, ?, ?, ?, ?, ?, 'sent')`
    )
    .run(newId(), channel, recipient, template, subject, body);
}

/** Mock identity check: deterministic sandbox that never stores raw identity numbers. */
export function verifyIdentity(input: { fullName: string; idReference: string }) {
  const normalised = input.idReference.replace(/\s/g, "");
  const valid = /^[A-Za-z0-9-]{6,20}$/.test(normalised) && input.fullName.trim().length >= 3;
  return {
    verified: valid,
    provider: "sandbox-identity",
    reference: "IDV-" + crypto.createHash("sha256").update(input.fullName + ":" + normalised).digest("hex").slice(0, 12).toUpperCase(),
    checkedAt: new Date().toISOString()
  };
}

export function maskId(value: string): string {
  const clean = value.replace(/\s/g, "");
  return "XXXX-XXXX-" + clean.slice(-4);
}
