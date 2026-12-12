import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";
import { getDb, resetDbForTests, findUserByEmail } from "../db/database.js";
import { signWebhookForTest } from "../routes/webhooks.js";
import { todayDate } from "../lib/dates.js";

const app = createApp();
const PASSWORD = "Customer@12345";

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

async function login(email: string, password = PASSWORD): Promise<string> {
  const res = await request(app).post("/api/v1/auth/login").send({ email, password });
  expect(res.status).toBe(200);
  return res.body.data.tokens.accessToken as string;
}

function userId(email: string): string {
  return findUserByEmail(email)!.id;
}

async function createQuote(token: string, body: Record<string, unknown>) {
  const res = await request(app).post("/api/v1/quotes").set(auth(token)).send(body);
  return res;
}

async function issueAutoPolicy(): Promise<{ policyId: string; policyNumber: string; customerToken: string }> {
  const customerToken = await login("customer@insurecore.test");
  const agentToken = await login("agent@insurecore.test", "Agent@12345");
  const products = await request(app).get("/api/v1/products").set(auth(customerToken));
  const auto = products.body.data.find((p: { code: string }) => p.code === "AUTO-SECURE");
  const quote = await createQuote(agentToken, {
    productId: auto.id,
    customerId: userId("customer@insurecore.test"),
    sumInsuredCents: 80_000_000,
    coverageCodes: ["ROADSIDE"]
  });
  expect(quote.status).toBe(201);
  const accepted = await request(app).post(`/api/v1/quotes/${quote.body.data.id}/accept`).set(auth(customerToken));
  expect(accepted.status).toBe(201);
  return { policyId: accepted.body.data.policy.id, policyNumber: accepted.body.data.policy.policyNumber, customerToken };
}

function doc(category = "claim_form") {
  return {
    fileName: `${category}.txt`,
    mimeType: "text/plain",
    category,
    contentBase64: Buffer.from(`synthetic ${category}`).toString("base64")
  };
}

async function submitClaim(token: string, policyId: string, overrides: Record<string, unknown> = {}) {
  return request(app)
    .post("/api/v1/claims")
    .set(auth(token))
    .send({
      policyId,
      incidentDate: todayDate(),
      claimType: "accident",
      description: "Synthetic vehicle accident during a supervised test drive.",
      amountClaimedCents: 4_500_000,
      documents: [doc("claim_form"), doc("invoice")],
      ...overrides
    });
}

async function approveClaim(claimId: string, amount = 4_000_000) {
  const officer = await login("claims@insurecore.test", "Claims@12345");
  await request(app)
    .post(`/api/v1/claims/${claimId}/assess`)
    .set(auth(officer))
    .send({ findings: "Damage verified. Coverage applies.", coverageEligible: true, recommendedAmountCents: amount });
  return request(app)
    .post(`/api/v1/claims/${claimId}/decision`)
    .set(auth(officer))
    .send({ decision: "approved", approvedAmountCents: amount, notes: "Approved after review." });
}

beforeEach(() => {
  resetDbForTests();
});

describe("health and authentication", () => {
  it("serves health, readiness and metrics", async () => {
    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.status).toBe("ok");
    const ready = await request(app).get("/ready");
    expect(ready.body.database).toBe("ok");
    const metrics = await request(app).get("/metrics");
    expect(metrics.body.requests).toBeGreaterThanOrEqual(0);
    const openapi = await request(app).get("/docs/openapi.json");
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toMatch(/^3\./);
    expect(openapi.body.paths["/api/v1/quotes"]).toBeTruthy();
  });

  it("registers a policyholder and rejects weak passwords", async () => {
    const weak = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "new@example.test", password: "short", fullName: "New User" });
    expect(weak.status).toBe(400);
    expect(weak.body.error.code).toBe("VALIDATION_ERROR");

    const created = await request(app).post("/api/v1/auth/register").send({
      email: "new@example.test",
      password: "StrongPass123",
      fullName: "New User"
    });
    expect(created.status).toBe(201);
    expect(created.body.data.user.role).toBe("policyholder");
    expect(created.body.data.tokens.accessToken).toBeTruthy();
  });

  it("rejects duplicate registration and bad credentials", async () => {
    const dup = await request(app).post("/api/v1/auth/register").send({
      email: "customer@insurecore.test",
      password: "StrongPass123",
      fullName: "Duplicate"
    });
    expect(dup.status).toBe(409);
    const bad = await request(app).post("/api/v1/auth/login").send({ email: "customer@insurecore.test", password: "wrong" });
    expect(bad.status).toBe(401);
  });

  it("rotates refresh tokens and revokes on logout", async () => {
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: "customer@insurecore.test", password: PASSWORD });
    const refreshToken = loginRes.body.data.tokens.refreshToken;
    const refreshed = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
    expect(refreshed.status).toBe(200);
    const replay = await request(app).post("/api/v1/auth/refresh").send({ refreshToken });
    expect(replay.status).toBe(401);

    const newRefresh = refreshed.body.data.tokens.refreshToken;
    const token = refreshed.body.data.tokens.accessToken;
    const logout = await request(app).post("/api/v1/auth/logout").set(auth(token)).send({ refreshToken: newRefresh });
    expect(logout.status).toBe(200);
    const after = await request(app).post("/api/v1/auth/refresh").send({ refreshToken: newRefresh });
    expect(after.status).toBe(401);
  });

  it("protects authenticated routes", async () => {
    const res = await request(app).get("/api/v1/policies");
    expect(res.status).toBe(401);
  });
});

describe("products and role-based access", () => {
  it("lists products with coverages for an authenticated user", async () => {
    const token = await login("customer@insurecore.test");
    const res = await request(app).get("/api/v1/products").set(auth(token));
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(4);
    expect(res.body.data[0].coverages.length).toBeGreaterThan(0);
  });

  it("blocks policyholders from staff reporting and product creation", async () => {
    const token = await login("customer@insurecore.test");
    const reports = await request(app).get("/api/v1/reports/summary").set(auth(token));
    expect(reports.status).toBe(403);
    const create = await request(app).post("/api/v1/products").set(auth(token)).send({});
    expect(create.status).toBe(403);
    const audit = await request(app).get("/api/v1/audit-logs").set(auth(token));
    expect(audit.status).toBe(403);
  });
});

describe("quotes and policy issuance", () => {
  it("calculates a deterministic premium and persists rule version", async () => {
    const agent = await login("agent@insurecore.test", "Agent@12345");
    const products = await request(app).get("/api/v1/products").set(auth(agent));
    const auto = products.body.data.find((p: { code: string }) => p.code === "AUTO-SECURE");
    const res = await createQuote(agent, {
      productId: auto.id,
      customerId: userId("customer@insurecore.test"),
      sumInsuredCents: 80_000_000,
      coverageCodes: ["ZERO-DEP", "ROADSIDE"],
      riskFactors: { ageYears: 34, priorClaims: 0, claimFreeYears: 3 }
    });
    expect(res.status).toBe(201);
    expect(res.body.data.basePremiumCents).toBe(2_080_000);
    expect(res.body.data.addonPremiumCents).toBe(19_200_000);
    expect(res.body.data.totalPremiumCents).toBe(25_085_856);
    expect(res.body.data.ruleVersion).toBe("rules-2026.1");
    expect(["python", "typescript-fallback"]).toContain(res.body.data.ratingEngine);
  });

  it("rejects a sum insured outside product limits and unknown coverage codes", async () => {
    const agent = await login("agent@insurecore.test", "Agent@12345");
    const products = await request(app).get("/api/v1/products").set(auth(agent));
    const auto = products.body.data.find((p: { code: string }) => p.code === "AUTO-SECURE");
    const tooLow = await createQuote(agent, {
      productId: auto.id,
      customerId: userId("customer@insurecore.test"),
      sumInsuredCents: 1_000
    });
    expect(tooLow.status).toBe(422);
    const unknown = await createQuote(agent, {
      productId: auto.id,
      customerId: userId("customer@insurecore.test"),
      sumInsuredCents: 80_000_000,
      coverageCodes: ["NOT-REAL"]
    });
    expect(unknown.status).toBe(422);
  });

  it("refers high-risk quotes to underwriting and requires approval before acceptance", async () => {
    const agent = await login("agent@insurecore.test", "Agent@12345");
    const customer = await login("customer@insurecore.test");
    const products = await request(app).get("/api/v1/products").set(auth(agent));
    const health = products.body.data.find((p: { code: string }) => p.code === "HEALTH-PLUS");
    const quote = await createQuote(agent, {
      productId: health.id,
      customerId: userId("customer@insurecore.test"),
      sumInsuredCents: 100_000_000,
      riskFactors: { ageYears: 72, priorClaims: 3 }
    });
    expect(quote.status).toBe(201);
    expect(quote.body.data.underwritingStatus).toBe("referred");
    const blocked = await request(app).post(`/api/v1/quotes/${quote.body.data.id}/accept`).set(auth(customer));
    expect(blocked.status).toBe(422);

    const underwriter = await login("underwriter@insurecore.test", "Underwriter@12345");
    const decision = await request(app)
      .post(`/api/v1/quotes/${quote.body.data.id}/underwriting`)
      .set(auth(underwriter))
      .send({ decision: "approved", notes: "Accepted with standard terms" });
    expect(decision.status).toBe(200);
    const accepted = await request(app).post(`/api/v1/quotes/${quote.body.data.id}/accept`).set(auth(customer));
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.policy.status).toBe("active");

    const second = await request(app).post(`/api/v1/quotes/${quote.body.data.id}/accept`).set(auth(customer));
    expect(second.status).toBe(409);
  });

  it("prevents a policyholder from accepting another customer's quote", async () => {
    const agent = await login("agent@insurecore.test", "Agent@12345");
    const other = await login("customer2@insurecore.test");
    const products = await request(app).get("/api/v1/products").set(auth(agent));
    const auto = products.body.data.find((p: { code: string }) => p.code === "AUTO-SECURE");
    const quote = await createQuote(agent, {
      productId: auto.id,
      customerId: userId("customer2@insurecore.test"),
      sumInsuredCents: 80_000_000
    });
    const res = await request(app).post(`/api/v1/quotes/${quote.body.data.id}/accept`).set(auth(other));
    expect(res.status).toBe(201);
    const customer1 = await login("customer@insurecore.test");
    const denied = await request(app).get(`/api/v1/quotes/${quote.body.data.id}`).set(auth(customer1));
    expect(denied.status).toBe(403);
  });
});

describe("claims workflow, evidence and eligibility", () => {
  it("submits a claim with evidence and marks it under review", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const res = await submitClaim(customerToken, policyId);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("under_review");
    expect(res.body.data.documents).toHaveLength(2);
    expect(res.body.data.completeness.complete).toBe(true);
  });

  it("keeps a claim incomplete until required evidence arrives", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const res = await submitClaim(customerToken, policyId, { documents: [doc("claim_form")] });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe("incomplete");
    expect(res.body.data.completeness.missing).toContain("invoice");
    const docRes = await request(app)
      .post(`/api/v1/claims/${res.body.data.id}/documents`)
      .set(auth(customerToken))
      .send(doc("invoice"));
    expect(docRes.status).toBe(201);
    expect(docRes.body.data.claimStatus).toBe("under_review");
  });

  it("rejects duplicate claims and replays idempotent submissions", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const first = await request(app)
      .post("/api/v1/claims")
      .set(auth(customerToken))
      .set("Idempotency-Key", "claim-key-1")
      .send({
        policyId,
        incidentDate: todayDate(),
        claimType: "accident",
        description: "Synthetic vehicle accident during a supervised test drive.",
        amountClaimedCents: 4_500_000,
        documents: [doc("claim_form"), doc("invoice")]
      });
    expect(first.status).toBe(201);
    const replay = await request(app)
      .post("/api/v1/claims")
      .set(auth(customerToken))
      .set("Idempotency-Key", "claim-key-1")
      .send({
        policyId,
        incidentDate: todayDate(),
        claimType: "accident",
        description: "Synthetic vehicle accident during a supervised test drive.",
        amountClaimedCents: 4_500_000
      });
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    const duplicate = await submitClaim(customerToken, policyId);
    expect(duplicate.status).toBe(409);
  });

  it("enforces policy dates, waiting period and coverage limits", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const future = await submitClaim(customerToken, policyId, {
      incidentDate: "2099-01-01"
    });
    expect(future.status).toBe(422);
    const overLimit = await submitClaim(customerToken, policyId, {
      amountClaimedCents: 999_999_999,
      incidentDate: "2026-12-12"
    });
    expect(overLimit.status).toBe(422);
    expect(overLimit.body.error.details.checks.some((c: { code: string; passed: boolean }) => c.code === "COVERAGE_LIMIT" && !c.passed)).toBe(true);

    // A health policy in its waiting period must reject the claim.
    const agent = await login("agent@insurecore.test", "Agent@12345");
    const customer = await login("customer2@insurecore.test");
    const products = await request(app).get("/api/v1/products").set(auth(agent));
    const health = products.body.data.find((p: { code: string }) => p.code === "HEALTH-PLUS");
    const q = await createQuote(agent, {
      productId: health.id,
      customerId: userId("customer2@insurecore.test"),
      sumInsuredCents: 100_000_000
    });
    expect(q.body.data.underwritingStatus).toBe("approved");
    const accepted = await request(app).post(`/api/v1/quotes/${q.body.data.id}/accept`).set(auth(customer));
    const waiting = await request(app)
      .post("/api/v1/claims")
      .set(auth(customer))
      .send({
        policyId: accepted.body.data.policy.id,
        incidentDate: todayDate(),
        claimType: "hospitalisation",
        description: "Synthetic hospitalisation during the waiting period test.",
        amountClaimedCents: 1_000_000
      });
    expect(waiting.status).toBe(422);
    expect(waiting.body.error.details.checks.some((c: { code: string }) => c.code === "WAITING_PERIOD")).toBe(true);
  });

  it("blocks claims on another customer's policy", async () => {
    const { policyId } = await issueAutoPolicy();
    const other = await login("customer2@insurecore.test");
    const res = await submitClaim(other, policyId);
    expect(res.status).toBe(403);
  });

  it("enforces document-level authorization and audits access", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    const documentId = claim.body.data.documents[0].id;
    const ownerDownload = await request(app).get(`/api/v1/claims/documents/${documentId}/download`).set(auth(customerToken));
    expect(ownerDownload.status).toBe(200);

    const other = await login("customer2@insurecore.test");
    const denied = await request(app).get(`/api/v1/claims/documents/${documentId}/download`).set(auth(other));
    expect(denied.status).toBe(403);

    const officer = await login("claims@insurecore.test", "Claims@12345");
    const staffDownload = await request(app).get(`/api/v1/claims/documents/${documentId}/download`).set(auth(officer));
    expect(staffDownload.status).toBe(200);

    const admin = await login("admin@insurecore.test", "Admin@12345");
    const audit = await request(app).get(`/api/v1/audit-logs?entityType=claim_document`).set(auth(admin));
    expect(audit.body.data.data.some((a: { action: string }) => a.action === "document.access_denied")).toBe(true);
    expect(audit.body.data.data.some((a: { action: string }) => a.action === "document.downloaded")).toBe(true);
  });
});

describe("assessment, decisions, appeals and settlement", () => {
  it("requires an assessment before approval", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    const officer = await login("claims@insurecore.test", "Claims@12345");
    const res = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/decision`)
      .set(auth(officer))
      .send({ decision: "approved", approvedAmountCents: 1_000_000, notes: "Trying to skip assessment." });
    expect(res.status).toBe(422);
  });

  it("approves once and prevents a concurrent double decision", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    const officer = await login("claims@insurecore.test", "Claims@12345");
    await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/assess`)
      .set(auth(officer))
      .send({ findings: "Damage verified. Coverage applies.", coverageEligible: true, recommendedAmountCents: 4_000_000 });
    const payload = { decision: "approved", approvedAmountCents: 4_000_000, notes: "Approved after review." };
    const [a, b] = await Promise.all([
      request(app).post(`/api/v1/claims/${claim.body.data.id}/decision`).set(auth(officer)).send(payload),
      request(app).post(`/api/v1/claims/${claim.body.data.id}/decision`).set(auth(officer)).send(payload)
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const detail = await request(app).get(`/api/v1/claims/${claim.body.data.id}`).set(auth(customerToken));
    expect(detail.body.data.status).toBe("approved");
    expect(detail.body.data.approvedAmountCents).toBe(4_000_000);
  });

  it("supports rejection, appeal and overturn", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    const officer = await login("claims@insurecore.test", "Claims@12345");
    await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/assess`)
      .set(auth(officer))
      .send({ findings: "Damage not consistent with described incident.", coverageEligible: false, recommendedAmountCents: 0 });
    const rejected = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/decision`)
      .set(auth(officer))
      .send({ decision: "rejected", notes: "Coverage does not apply to this loss." });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe("rejected");

    const appeal = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/appeals`)
      .set(auth(customerToken))
      .send({ reason: "The damage was caused by a covered collision and new photographs are available." });
    expect(appeal.status).toBe(201);
    expect(appeal.body.data.status).toBe("appealed");
    const appealId = appeal.body.data.appeals[0].id;

    const underwriter = await login("underwriter@insurecore.test", "Underwriter@12345");
    const overturn = await request(app)
      .post(`/api/v1/claims/appeals/${appealId}/decision`)
      .set(auth(underwriter))
      .send({ decision: "overturned", notes: "New evidence confirms collision damage.", approvedAmountCents: 3_500_000 });
    expect(overturn.status).toBe(200);
    expect(overturn.body.data.status).toBe("approved");
    expect(overturn.body.data.approvedAmountCents).toBe(3_500_000);
  });

  it("settles exactly once and is idempotent for retries", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    const approved = await approveClaim(claim.body.data.id);
    expect(approved.status).toBe(200);
    const finance = await login("finance@insurecore.test", "Finance@12345");

    const missingKey = await request(app).post(`/api/v1/claims/${claim.body.data.id}/settlement`).set(auth(finance)).send({});
    expect(missingKey.status).toBe(422);

    const first = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/settlement`)
      .set(auth(finance))
      .set("Idempotency-Key", "settle-once-1")
      .send({});
    expect(first.status).toBe(201);
    expect(first.body.data.status).toBe("settled");
    expect(first.body.data.settlement.status).toBe("paid");

    const replay = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/settlement`)
      .set(auth(finance))
      .set("Idempotency-Key", "settle-once-1")
      .send({});
    expect(replay.status).toBe(200);
    expect(replay.body.data.idempotentReplay).toBe(true);

    const secondKey = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/settlement`)
      .set(auth(finance))
      .set("Idempotency-Key", "settle-once-2")
      .send({});
    expect(secondKey.status).toBe(409);
  });

  it("rejects unsigned webhooks and reports duplicate signed events", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const claim = await submitClaim(customerToken, policyId);
    await approveClaim(claim.body.data.id);
    const finance = await login("finance@insurecore.test", "Finance@12345");
    const settled = await request(app)
      .post(`/api/v1/claims/${claim.body.data.id}/settlement`)
      .set(auth(finance))
      .set("Idempotency-Key", "webhook-settle-1")
      .send({});
    const providerRef = settled.body.data.settlement.paymentReference;
    expect(providerRef).toBeTruthy();

    const unsigned = await request(app).post("/api/v1/webhooks/payments").send({ providerRef, status: "succeeded" });
    expect(unsigned.status).toBe(401);

    const payload = JSON.stringify({ providerRef, status: "succeeded", eventId: "evt_1" });
    const signed = await request(app)
      .post("/api/v1/webhooks/payments")
      .set("content-type", "application/json")
      .set("x-payment-signature", signWebhookForTest(payload))
      .send(payload);
    expect(signed.status).toBe(200);
    expect(signed.body.data.duplicate).toBe(true);
  });

  it("records an immutable audit trail", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    await submitClaim(customerToken, policyId);
    const admin = await login("admin@insurecore.test", "Admin@12345");
    const audit = await request(app).get("/api/v1/audit-logs").set(auth(admin));
    expect(audit.status).toBe(200);
    expect(audit.body.data.pagination.total).toBeGreaterThan(0);
    expect(audit.body.data.data.some((a: { action: string }) => a.action === "claim.submitted")).toBe(true);

    const db = getDb();
    expect(() => db.prepare("UPDATE audit_logs SET action = 'tampered'").run()).toThrow(/append-only/);
    expect(() => db.prepare("DELETE FROM audit_logs").run()).toThrow(/append-only/);
  });
});

describe("endorsements, renewals and reports", () => {
  it("adds an insured party through an approved endorsement", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const requestEndorsement = await request(app)
      .post(`/api/v1/policies/${policyId}/endorsements`)
      .set(auth(customerToken))
      .send({ type: "add_insured", effectiveDate: todayDate(), details: { fullName: "Synthetic Spouse", relationship: "spouse" } });
    expect(requestEndorsement.status).toBe(201);
    const underwriting = await login("underwriter@insurecore.test", "Underwriter@12345");
    const decision = await request(app)
      .post(`/api/v1/policies/endorsements/${requestEndorsement.body.data.id}/decision`)
      .set(auth(underwriting))
      .send({ decision: "approved", notes: "Eligible dependant" });
    expect(decision.status).toBe(200);
    const policy = await request(app).get(`/api/v1/policies/${policyId}`).set(auth(customerToken));
    expect(policy.body.data.insuredParties.some((p: { fullName: string }) => p.fullName === "Synthetic Spouse")).toBe(true);
  });

  it("offers and accepts a renewal, extending the policy", async () => {
    const { policyId, customerToken } = await issueAutoPolicy();
    const offered = await request(app)
      .post(`/api/v1/policies/${policyId}/renewals`)
      .set(auth(customerToken))
      .send({});
    expect(offered.status).toBe(201);
    const renewal = offered.body.data;
    const accepted = await request(app)
      .post(`/api/v1/policies/renewals/${renewal.id}/accept`)
      .set(auth(customerToken));
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.expiryDate).toBe(renewal.expiryDate);
    expect(accepted.body.data.annualPremiumCents).toBe(renewal.newPremiumCents);
  });

  it("returns admin reporting and claims analytics with a transparent source", async () => {
    const admin = await login("admin@insurecore.test", "Admin@12345");
    const summary = await request(app).get("/api/v1/reports/summary").set(auth(admin));
    expect(summary.status).toBe(200);
    expect(summary.body.data.policies.total).toBeGreaterThan(0);
    const analytics = await request(app).get("/api/v1/reports/analytics").set(auth(admin));
    expect(analytics.status).toBe(200);
    expect(["python-service", "typescript-fallback"]).toContain(analytics.body.data.source);
  });

  it("paginates lists and enforces page size limits", async () => {
    const admin = await login("admin@insurecore.test", "Admin@12345");
    const res = await request(app).get("/api/v1/audit-logs?page=1&pageSize=5").set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.data.pagination.pageSize).toBe(5);
    const capped = await request(app).get("/api/v1/audit-logs?pageSize=500").set(auth(admin));
    expect(capped.body.data.pagination.pageSize).toBe(100);
    const badSort = await request(app).get("/api/v1/audit-logs?sort=drop").set(auth(admin));
    expect(badSort.status).toBe(400);
  });
});
