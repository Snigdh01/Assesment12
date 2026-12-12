# InsureCore — Test Report

**Captured:** 2026-12-12
**Environment:** Windows 11, Node v26.14.0, npm 11.21.3, Python 3.12.10
**Docker/PostgreSQL:** not available on the authoring host; Compose and the PostgreSQL schema are validated statically (see §6).

## 1. Summary

| Suite | Tool | Files | Tests | Result |
| --- | --- | --- | --- | --- |
| API | Vitest + Supertest | 1 | 27 | ✅ 27 passed |
| Web | Vitest + React Testing Library | 3 | 17 | ✅ 17 passed |
| Python | pytest | 3 | 23 | ✅ 23 passed |
| **Total automated** | | **7** | **67** | **✅ 67 passed** |
| End-to-end | Playwright | 1 spec / 5 scenarios | 5 × 2 projects | defined, run against a live stack |
| Smoke | Node script | 1 | full lifecycle | ✅ passed |

## 2. API suite — 27 passed (15.59s)

Command: `cd apps/api && npm test`

```text
Test Files  1 passed (1)
     Tests  27 passed (27)
  Duration  15.59s
```

Coverage by area:

**Health & authentication (5)**
- health, readiness and metrics
- register a policyholder and reject weak passwords
- duplicate registration and bad credentials
- refresh-token rotation and logout revocation
- protected routes reject unauthenticated access

**Products & RBAC (2)**
- product catalogue with coverages
- policyholders blocked from staff reporting / product creation

**Quotes & issuance (4)**
- deterministic premium with persisted rule version
- sum-insured bounds and unknown coverage rejection
- high-risk referral blocks acceptance until underwritten
- cross-customer quote acceptance blocked

**Claims, evidence, eligibility (6)**
- claim with evidence moves to under review
- incomplete workflow until required evidence
- duplicate rejection + idempotent submission replay
- effective-date, waiting-period and coverage-limit enforcement
- cross-customer policy claim blocked
- document-level authorization + audit on download

**Assessment, decisions, appeals, settlement (6)**
- assessment required before approval
- concurrent decision: one `200`, one `409`
- rejection → appeal → overturn
- settlement exactly once; idempotent replay
- unsigned webhook rejected; duplicate signed event handled
- immutable audit trail

**Endorsements, renewals, reporting (4)**
- insured party added through approved endorsement
- renewal extends the policy
- reporting + analytics with transparent source
- pagination and page-size enforcement

## 3. Web suite — 17 passed (1.97s)

Command: `cd apps/web && npm test`

```text
Test Files  3 passed (3)
     Tests  17 passed (17)
  Duration  1.97s
```

- `format.test.ts` (7): rupee formatting from paise, null safety, compact L/Cr, deterministic dates, humanised labels, byte sizes.
- `ui.test.tsx` (7): status badge colours and fallbacks, field label/hint/error association, stat and detail rows.
- `api.test.ts` (3): success envelope unwrapping, standard error envelope mapping, HTTP status exposed on `ApiError`.

## 4. Python suite — 23 passed (0.67s)

Command: `cd services/pricing-analytics && python -m pytest`

```text
23 passed in 0.67s
```

- Rating (8): shared fixture premium `25_085_856`, risk score `26`, rule version, high deductible/risk loading, unsupported rule rejection, invalid sum insured, Decimal rounding consistency, claim calculation with deductible and cap.
- Eligibility (3): waiting period, outside policy period, bad dates.
- Claims calculation (2): never negative, depreciation/limit boundary.
- Analytics (5): deterministic synthetic dataset, aggregates/percentiles, anomaly shape, empty dataset, risk bands sum to total.
- FastAPI (5): health/ready, rate endpoint fixture, validation errors, eligibility/claims endpoints, analytics endpoints and metrics.

**Benchmark:** `python benchmark.py`

```text
5000 ratings in 0.062s (80,979 ratings/sec)
total_premium_cents=25085856 rule=rules-2026.1 deterministic=OK
```

## 5. Smoke test

Command: from repo root, with the API running: `node scripts/smoke.mjs`

The script signs in, lists products, creates and accepts a quote, issues a policy, submits a claim with evidence, records an assessment, approves, settles twice with the same key (idempotent), attempts a different key (`409`), reads reports, and verifies the audit trail. Result: **passed**, exit code 0.

## 6. Static validation where Docker is unavailable

| Check | Result |
| --- | --- |
| `apps/api` TypeScript build (`tsc`) | ✅ no errors |
| `apps/web` TypeScript check (`tsc --noEmit`) | ✅ no errors |
| `apps/web` production build (`next build`) | ✅ 21 routes compiled |
| `docker compose config` | ✅ valid (needs a `.env` with secrets) |
| PostgreSQL DDL | reviewed; constraints, partial indexes, trigger present |
| OpenAPI document | served and asserted by the Playwright API test |

## 7. Reproduce

```bash
# API
cd apps/api && npm ci && npm run build && npm test

# Web
cd apps/web && npm ci && npm test && npm run build

# Python
cd services/pricing-analytics && pip install -r requirements.txt && python -m pytest && python benchmark.py

# Smoke (API running)
node scripts/smoke.mjs

# E2E (API + web running)
npx playwright test --project=chromium
```

## 8. Known test limitations

- Playwright was defined but could not be executed in the authoring environment because no browser binaries were installed; CI installs Chromium and runs it.
- PostgreSQL-specific behaviour (trigger, `JSONB`, partial indexes) is verified by schema review, not by a live server, because no PostgreSQL instance was available. The equivalent invariants are tested against SQLite.
