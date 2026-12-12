# InsureCore — API Reference

- **Base URL (local):** `http://localhost:4000`
- **Versioned prefix:** `/api/v1`
- **Interactive docs:** `http://localhost:4000/docs`
- **Machine-readable spec:** `http://localhost:4000/docs/openapi.json` (OpenAPI 3.1)
- **Postman collection:** [`docs/InsureCore.postman_collection.json`](InsureCore.postman_collection.json)

## 1. Authentication

JWT Bearer tokens. Access tokens are short-lived (`ACCESS_TOKEN_TTL`, default 15m); refresh tokens are rotated on every use and stored hashed.

```http
Authorization: Bearer <accessToken>
```

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| POST | `/api/v1/auth/register` | public | Register a policyholder |
| POST | `/api/v1/auth/login` | public | Obtain access + refresh tokens |
| POST | `/api/v1/auth/refresh` | public (refresh token) | Rotate tokens |
| POST | `/api/v1/auth/logout` | bearer | Revoke the presented refresh token |
| GET | `/api/v1/auth/me` | bearer | Current profile and role |

## 2. Response envelope

Success:

```json
{
  "data": { "...": "..." },
  "meta": { "requestId": "req_01H..." }
}
```

Paginated success:

```json
{
  "data": [ ... ],
  "pagination": { "page": 1, "pageSize": 20, "total": 42, "totalPages": 3 },
  "meta": { "requestId": "req_01H..." }
}
```

Error:

```json
{
  "error": {
    "code": "BUSINESS_RULE_VIOLATION",
    "message": "Claim is not eligible for this policy period",
    "details": { "checks": [ { "code": "POLICY_ACTIVE", "passed": false } ] },
    "requestId": "req_01H..."
  }
}
```

| Status | Meaning |
| --- | --- |
| 400 | Validation / malformed input |
| 401 | Missing, invalid or expired token |
| 403 | Authenticated but not permitted (RBAC or record-level) |
| 404 | Resource not found |
| 409 | Conflict: duplicate claim, concurrent decision, settled claim, duplicate key |
| 422 | Business rule violation (eligibility, coverage, exclusions) |
| 429 | Too many login attempts |
| 500 | Unexpected error — sanitised; details only in server logs |

Stack traces are never returned to clients.

## 3. Products

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/products` | any authenticated | Product catalogue with coverages |
| GET | `/api/v1/products/:id` | any authenticated | Single product |

## 4. Quotes & underwriting

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/quotes` | policyholder, agent, admin | Price a quote |
| GET | `/api/v1/quotes` | scoped by role | List with filters and pagination |
| GET | `/api/v1/quotes/:id` | owner, agent, underwriter, admin | Quote detail |
| POST | `/api/v1/quotes/:id/underwriting` | underwriter, admin | `{decision: approved\|declined\|referred, notes?}` |
| POST | `/api/v1/quotes/:id/accept` | owner, agent, admin | Accept quote → issue policy |

Quote request:

```json
{
  "productId": "prd_auto_secure",
  "customerId": "usr_customer_1",
  "sumInsuredCents": 80000000,
  "termMonths": 12,
  "deductibleCents": 500000,
  "coverageCodes": ["AUTO-OD", "AUTO-TP"],
  "riskInputs": { "age": 34, "priorClaims": 0, "claimFreeYears": 4 }
}
```

Risk scores of 65+ are automatically referred; acceptance is blocked until underwriting approves.

## 5. Policies, endorsements, renewals

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/policies` | scoped | List policies |
| GET | `/api/v1/policies/:id` | scoped | Detail: coverages, insured parties, claim counts, days to expiry |
| GET | `/api/v1/policies/:id/endorsements` | scoped | Endorsement history |
| POST | `/api/v1/policies/:id/endorsements` | owner, agent, admin | `{type, effectiveDate, details}` |
| POST | `/api/v1/policies/endorsements/:endorsementId/decision` | underwriter, admin | `{decision: approved\|rejected, notes?}` |
| GET | `/api/v1/policies/:id/renewals` | scoped | Renewal offers |
| POST | `/api/v1/policies/:id/renewals` | owner, agent, admin | Create renewal offer |
| POST | `/api/v1/policies/renewals/:renewalId/accept` | owner, agent, admin | Accept renewal |

Endorsement types: `add_insured`, `remove_insured`, `change_coverage`, `change_address`, `change_vehicle`.

## 6. Claims, evidence, assessment, appeals, settlement

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/claims` | policyholder, agent, admin | Submit a claim (optionally with documents) |
| GET | `/api/v1/claims` | scoped | Claims register with status/search filters |
| GET | `/api/v1/claims/:id` | scoped | Full claim incl. documents, assessments, history, appeals, settlement |
| POST | `/api/v1/claims/:id/documents` | scoped | Upload evidence `{fileName, mimeType, category, contentBase64}` |
| GET | `/api/v1/claims/documents/:documentId/download` | scoped + audited | Download evidence bytes |
| POST | `/api/v1/claims/:id/assess` | claims_officer, admin | `{findings, coverageEligible, recommendedAmountCents, exclusions?}` |
| POST | `/api/v1/claims/:id/decision` | claims_officer, admin | `{decision: approved\|rejected, approvedAmountCents?, notes}` |
| POST | `/api/v1/claims/:id/appeals` | policyholder, agent, admin | `{reason}` (≥ 20 chars) |
| POST | `/api/v1/claims/appeals/:appealId/decision` | claims_officer, underwriter, admin | `{decision: upheld\|overturned\|rejected, notes, approvedAmountCents?}` |
| POST | `/api/v1/claims/:id/settlement` | finance_officer, admin | Requires `Idempotency-Key`; `{amountCents?, note?}` |
| GET | `/api/v1/claims/settlements/list` | finance_officer, admin | Settlement register |

### Claim submission

```json
{
  "policyId": "pol_...",
  "incidentDate": "2026-11-30",
  "claimType": "accident",
  "description": "Rear-ended at a junction; bumper and tail-light damage.",
  "amountClaimedCents": 4500000,
  "coverageCode": "AUTO-OD",
  "documents": [
    { "fileName": "claim-form.pdf", "mimeType": "application/pdf",
      "category": "claim_form", "contentBase64": "JVBERi0xLjQ..." }
  ]
}
```

Eligibility is evaluated before acceptance: policy active on the incident date, within effective/expiry dates, waiting period satisfied, coverage selected, exclusions applied, duplicate check. Failures return `422` with a `checks` array, or `409` for a duplicate.

### Evidence rules

- PDF, PNG, JPEG, TXT; max 5 MB each.
- SHA-256 recorded; stored under `STORAGE_DIR` with an opaque key.
- Required categories: `claim_form`, `invoice`; plus `medical_report` when claimed > ₹50,000.
- Every download is authorised and written to the audit trail.

### Settlement idempotency

```http
POST /api/v1/claims/CLM.../settlement
Idempotency-Key: settle-CLM-2026-0001-v1
```

- First call → creates settlement, returns `201`/`200`.
- Same key replayed → returns the original settlement (`200`), no duplicate payment.
- Different key on an already-settled claim → `409 SETTLEMENT_EXISTS`.
- `settlements.claim_id` is `UNIQUE`, so even a race loses at the database.

## 7. Reporting, analytics, audit, admin, integrations

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/reports/summary` | staff | Policies, premium, claims, loss ratio |
| GET | `/api/v1/reports/analytics` | staff | FastAPI analytics with `source` marker |
| GET | `/api/v1/reports/underwriting` | underwriter, admin | Risk distribution |
| GET | `/api/v1/dashboard` | any | Role-specific dashboard counters |
| GET | `/api/v1/audit-logs` | admin, underwriter, claims officer | Append-only trail |
| GET | `/api/v1/admin/customers` | agent, underwriter, admin | Policyholder directory |
| GET | `/api/v1/admin/users` | admin | All accounts |
| POST | `/api/v1/admin/users/:id/status` | admin | `{status: active\|suspended}` |
| GET | `/api/v1/admin/integrations` | admin | Webhook events + notifications |
| POST | `/api/v1/webhooks/payments` | HMAC signature | Sandbox payment callback |

## 8. cURL walkthrough

```bash
# 1. Sign in
curl -s -X POST http://localhost:4000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"customer@insurecore.test","password":"Customer@12345"}'

# 2. List products
curl -s http://localhost:4000/api/v1/products \
  -H "authorization: Bearer $TOKEN"

# 3. Submit a claim (idempotent per claimant+key)
curl -s -X POST http://localhost:4000/api/v1/claims \
  -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"policyId":"...","incidentDate":"2026-11-30","claimType":"accident",
       "description":"Rear-ended at a junction.","amountClaimedCents":4500000}'

# 4. Settle (finance role) — replay-safe
curl -s -X POST http://localhost:4000/api/v1/claims/$CLAIM/settlement \
  -H "authorization: Bearer $FINANCE" \
  -H 'idempotency-key: settle-demo-1' -H 'content-type: application/json' -d '{}'
```

## 9. Webhook security

`POST /api/v1/webhooks/payments` requires `X-Signature: sha256=<hex>` computed as HMAC-SHA256 over the **raw** body with `PAYMENT_WEBHOOK_SECRET`. Invalid signatures are rejected. Events are de-duplicated by `(provider, external_id)` so retries are harmless.

## 10. Versioning policy

The path prefix carries the major version. Additive fields are introduced without breaking existing clients. Breaking changes ship under `/api/v2` with an overlap period; the OpenAPI document is the contract source of truth and is checked in CI via the build.
