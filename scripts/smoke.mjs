// End-to-end smoke test against a running API.
// Usage: node scripts/smoke.mjs [baseUrl]
const BASE = process.argv[2] ?? "http://localhost:4000";
// Unique per run so idempotency replay never collides with an earlier smoke run.
const RUN = process.env.SMOKE_RUN_ID ?? `${Date.now().toString(36)}`;

async function call(method, path, { token, body, headers = {} } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text; }
  if (!res.ok) {
    const err = new Error(`${method} ${path} -> ${res.status}: ${JSON.stringify(json)}`);
    err.status = res.status;
    err.body = json;
    throw err;
  }
  return json;
}

const login = async (email, password) => {
  const r = await call("POST", "/api/v1/auth/login", { body: { email, password } });
  return { token: r.data.tokens.accessToken, user: r.data.user };
};

function log(step, value) {
  console.log(`✓ ${step}${value ? " — " + value : ""}`);
}

async function main() {
  const health = await call("GET", "/health");
  log("health", health.status);

  const agent = await login("agent@insurecore.test", "Agent@12345");
  const customer = await login("customer@insurecore.test", "Customer@12345");
  const officer = await login("claims@insurecore.test", "Claims@12345");
  const finance = await login("finance@insurecore.test", "Finance@12345");
  const admin = await login("admin@insurecore.test", "Admin@12345");
  log("auth", `agent/customer/officer/finance/admin`);

  const products = (await call("GET", "/api/v1/products", { token: customer.token })).data;
  const auto = products.find((p) => p.code === "AUTO-SECURE");
  log("products", `${products.length} products; auto coverages=${auto.coverages.length}`);

  const quoteRes = await call("POST", "/api/v1/quotes", {
    token: agent.token,
    body: {
      productId: auto.id,
      customerId: customer.user.id,
      sumInsuredCents: 80000000,
      coverageCodes: ["ZERO-DEP", "ROADSIDE"],
      riskFactors: { ageYears: 34, priorClaims: 0, claimFreeYears: 3 }
    }
  });
  const quote = quoteRes.data;
  log("quote", `${quote.quoteNumber} total=${quote.totalPremiumCents} engine=${quote.ratingEngine} underwriting=${quote.underwritingStatus}`);

  const acceptRes = await call("POST", `/api/v1/quotes/${quote.id}/accept`, { token: customer.token });
  const policy = acceptRes.data.policy;
  log("policy issued", `${policy.policyNumber} ${policy.effectiveDate}..${policy.expiryDate}`);

  const doc = (category) => ({
    fileName: `${category}.txt`,
    mimeType: "text/plain",
    category,
    contentBase64: Buffer.from(`Synthetic ${category} for smoke test`).toString("base64")
  });
  const incidentDate = new Date().toISOString().slice(0, 10);
  const claimRes = await call("POST", "/api/v1/claims", {
    token: customer.token,
    headers: { "idempotency-key": `smoke-claim-${RUN}` },
    body: {
      policyId: policy.id,
      incidentDate,
      claimType: "accident",
      description: "Synthetic accident claim for smoke testing the workflow.",
      amountClaimedCents: 4500000,
      documents: [doc("claim_form"), doc("invoice")]
    }
  });
  const claim = claimRes.data;
  log("claim submitted", `${claim.claimNumber} status=${claim.status}`);

  const replay = await call("POST", "/api/v1/claims", {
    token: customer.token,
    headers: { "idempotency-key": `smoke-claim-${RUN}` },
    body: {
      policyId: policy.id, incidentDate, claimType: "accident",
      description: "Synthetic accident claim for smoke testing the workflow.",
      amountClaimedCents: 4500000, documents: []
    }
  });
  log("claim idempotency", `replay=${Boolean(replay.data.idempotentReplay)}`);

  await call("POST", `/api/v1/claims/${claim.id}/assess`, {
    token: officer.token,
    body: { findings: "Damage verified against photographs. Own-damage coverage applies.", coverageEligible: true, recommendedAmountCents: 4000000 }
  });
  const decided = await call("POST", `/api/v1/claims/${claim.id}/decision`, {
    token: officer.token,
    body: { decision: "approved", approvedAmountCents: 4000000, notes: "Approved after assessment." }
  });
  log("claim approved", `approvedAmount=${decided.data.approvedAmountCents}`);

  const settled = await call("POST", `/api/v1/claims/${claim.id}/settlement`, {
    token: finance.token,
    headers: { "idempotency-key": `smoke-settlement-${RUN}` },
    body: {}
  });
  log("settlement", `${settled.data.settlement.settlementNumber} ${settled.data.settlement.status}`);
  const settledAgain = await call("POST", `/api/v1/claims/${claim.id}/settlement`, {
    token: finance.token,
    headers: { "idempotency-key": `smoke-settlement-${RUN}` },
    body: {}
  });
  log("settlement idempotency", `replay=${Boolean(settledAgain.data.idempotentReplay)}`);

  let doublePayBlocked = false;
  try {
    await call("POST", `/api/v1/claims/${claim.id}/settlement`, {
      token: finance.token,
      headers: { "idempotency-key": `smoke-settlement-other-${RUN}` },
      body: {}
    });
  } catch (err) {
    doublePayBlocked = err.status === 409;
  }
  if (!doublePayBlocked) throw new Error("A different idempotency key was allowed to pay a settled claim twice");
  log("double-payment blocked", "different key → 409");

  const summary = await call("GET", "/api/v1/reports/summary", { token: admin.token });
  log("reports", `policies=${summary.data.policies.total} claims=${summary.data.claims.total} settled=${summary.data.settlements.paidAmountCents}`);
  const audit = await call("GET", "/api/v1/audit-logs?pageSize=5", { token: admin.token });
  log("audit trail", `${audit.data.pagination.total} entries`);
  console.log("\nSMOKE TEST PASSED");
}

main().catch((err) => {
  console.error("\nSMOKE TEST FAILED\n", err.message);
  process.exit(1);
});
