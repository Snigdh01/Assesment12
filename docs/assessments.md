# Assessment Evidence Map (01–15)

Each assessment below states its objective, where the implementation lives, the automated tests that prove it, and the evidence an evaluator can inspect. A one-page PDF per assessment is generated into `deliverables/`.

| # | Assessment | Primary code | Proof |
| --- | --- | --- | --- |
| 01 | Insurance frontend | `apps/web` | `test:web` (17), Playwright |
| 02 | Insurance backend APIs | `apps/api/src/routes` | `test:api` (27) |
| 03 | Insurance database | `apps/api/src/db`, `database/` | schema constraints + DB tests |
| 04 | Insurance access security | `middleware/auth.ts`, services | RBAC/record tests |
| 05 | Python premium & eligibility | `services/pricing-analytics/rating.py` | pytest rating/eligibility |
| 06 | FastAPI claims analytics | `analytics.py`, `main.py` | pytest analytics/API |
| 07 | Claims workflow engine | `services/claims.ts`, `routes/claims.ts` | workflow tests |
| 08 | Insurance integrations | `routes/webhooks.ts`, `lib/integrations.ts` | webhook tests |
| 09 | Docker stack | Dockerfiles, `docker-compose.yml` | `docker compose config` |
| 10 | Git change governance | `.github/CODEOWNERS`, PR template | review policy |
| 11 | Insurance CI/CD | `.github/workflows` | pipeline definition |
| 12 | Claims & policy testing | all test suites | captured results |
| 13 | API documentation | `docs/api.md`, `openapi.ts`, Postman | `/docs` |
| 14 | Insurance deployment | `deploy/nginx.conf`, `docs/deployment.md` | Compose + docs |
| 15 | Insurance incident simulation | `docs/incident-report.md` | regression test |

---

## Assessment 01 — Insurance frontend

**Objective:** A working insurance frontend that reflects the domain and the user's role.

**Implemented**
- Marketing landing page with brand identity (deep navy, emerald/teal, gold, serif display), product cards, trust and security sections.
- Auth pages (`/login`, `/register`) with validation and role-aware redirect.
- Console shell `(app)/layout.tsx`: role-filtered sidebar, user menu, responsive layout.
- Pages: dashboard, products, quotes (list/new/detail), policies (list/detail with coverages, insured parties, endorsements, renewals, related claims), claims (list/new/detail with evidence, assessment, decision, appeal, settlement), underwriting, appeals, settlements, customers, users, audit, integrations, analytics.
- Typed API client with automatic refresh; shared UI primitives; loading/empty/error states on every data view.

**Tests:** `apps/web/src/__tests__/{format,ui,api}.test.ts(x)` — 17 Vitest/RTL tests. Playwright specs in `e2e/critical-flows.spec.ts` cover landing, login, claims register, audit and redirect protection.

**Demo:** `npm run dev:web`, sign in as any seed role.

---

## Assessment 02 — Insurance backend APIs

**Objective:** REST APIs for products, quotes, policies, claims, staff decisions and reporting.

**Implemented:** Express 4 + TypeScript, Zod validation, consistent success/error envelopes, pagination, versioned `/api/v1` surface, OpenAPI served at `/docs/openapi.json`.

**Tests:** 27 Supertest tests in `apps/api/src/__tests__/api.test.ts` covering success, invalid input, authorization, boundaries and failure paths (duplicate claims, concurrent decision `200/409`, idempotent settlement, unsigned webhook `401`, pagination caps).

**Evidence:** `npm run test:api`; cURL walkthrough in `docs/api.md`.

---

## Assessment 03 — Insurance database

**Objective:** Model products, coverage, policies, premiums, insured parties, claims, documents, decisions, payments, and immutable audit history.

**Implemented**
- 22-table relational model (`docs/database.md`).
- PostgreSQL 16 DDL with UUIDs, `TIMESTAMPTZ`, `JSONB`, `CHECK` constraints, partial indexes and an audit-immutability trigger (`database/schema.postgres.sql`).
- SQLite demo schema mirrors it exactly for zero-setup runs and tests.
- Money as integer paise; `UNIQUE(claim_id)` on settlements; one-pending-appeal partial unique index.

**Tests:** uniqueness/constraint behaviour is exercised through the API tests (duplicate settlement, concurrent decision, audit immutability, endorsement/renewal persistence).

**Evidence:** `docs/database.md`, `database/schema.postgres.sql`.

---

## Assessment 04 — Insurance access security

**Objective:** Role-based and record-level access, secure document permissions, sensitive field handling, traceable approvals.

**Implemented**
- Six roles; `authenticate` + `authorize(...roles)` on every protected route.
- Record-level scoping: policyholders only see their own quotes/policies/claims/documents; agents see their book.
- Evidence download authorises per document and writes an audit entry.
- scrypt passwords, rotating hashed refresh tokens, login throttling, suspension.
- Masked identity references; secrets from environment; sanitised errors.

**Tests:** "protects authenticated routes", "blocks policyholders from staff reporting", "prevents a policyholder from accepting another customer's quote", "blocks claims on another customer's policy", "enforces document-level authorization and audits access".

**Evidence:** `docs/security.md` permission matrix.

---

## Assessment 05 — Python premium and eligibility engine

**Objective:** Configurable premium, deductible, coverage, date eligibility and claim calculations using Decimal and explicit rule versions.

**Implemented:** `rating.py` — `Decimal` arithmetic, sum-insured bands, deductible loading, risk loading, add-on pricing, GST, immutable `rule_version = rules-2026.1`; date eligibility with waiting period and policy period; claim payout with deductible, depreciation and limit cap.

**Tests:** 13 pytest tests including the shared fixture premium `25_085_856`, risk score `26`, rule version, unsupported rule rejection, invalid sum insured, deterministic rounding, negative-payout prevention, waiting period and out-of-period rejection.

**Benchmark:** `python benchmark.py` prints rated-quotes/second and verifies the fixture.

**Sample I/O:** `POST /v1/rate` with `{productCode, sumInsuredCents, termMonths, deductibleCents, coverageCodes, riskInputs}` → `{basePremiumCents, addonPremiumCents, taxesCents, totalPremiumCents, riskScore, ruleVersion}`.

---

## Assessment 06 — FastAPI claims analytics

**Objective:** Claim volumes, processing time, anomaly indicators and risk reporting from synthetic data; no automatic decisions.

**Implemented:** `analytics.py` computes counts by type/status, average/p50/p90 decision hours, approval rate, risk bands and advisory anomaly indicators. `main.py` exposes validated endpoints and an optional internal service token. Analytics are advisory only; the claims workflow remains the sole decision path.

**Tests:** 10 pytest tests — deterministic synthetic dataset, percentile aggregation, anomaly shape, empty dataset safety, risk bands sum to total, health/ready, validated endpoints, metrics.

**Evidence:** API `GET /api/v1/reports/analytics` returns the FastAPI result with `source: "python-service"` or `"fallback"`.

---

## Assessment 07 — Claims workflow engine

**Objective:** A state machine for claims with evidence, assessment, decisions, appeals and settlement, safe under concurrency and duplicates.

**Implemented**
- Explicit transition table (`services/claims.ts`): `submitted → incomplete/under_review/withdrawn`, `under_review → approved/rejected/incomplete`, `approved → appealed/settled/closed`, etc. Invalid transitions return `422`.
- Completeness rules (claim form + invoice; medical report > ₹50k).
- Eligibility checks against effective/expiry dates, waiting period, coverage, exclusions and rule version.
- Assessment required before approval.
- Concurrency-protected decision (`version`).
- Appeals with one pending per claim; overturn approves for settlement.
- Settlement with idempotency and unique claim.

**Tests:** "submits a claim with evidence", "keeps a claim incomplete until required evidence arrives", "rejects duplicate claims", "enforces policy dates, waiting period and coverage limits", "requires an assessment before approval", "approves once and prevents a concurrent double decision", "supports rejection, appeal and overturn", "settles exactly once".

---

## Assessment 08 — Insurance integrations

**Objective:** External integration with safe failure handling.

**Implemented**
- Sandbox payment webhook `POST /api/v1/webhooks/payments` verified by HMAC-SHA256 over the raw body (timing-safe), de-duplicated by `(provider, external_id)`.
- Outbound pricing/analytics client with bounded timeout and one retry; deterministic TypeScript fallback on failure, marked in the response.
- Simulated notification records for email/SMS; integration event inbox with attempts, status and last error.
- Admin integrations view surfaces events and notifications.

**Tests:** "rejects unsigned webhooks and reports duplicate signed events", "returns admin reporting and claims analytics with a transparent source".

---

## Assessment 09 — Docker insurance stack

**Objective:** A reproducible multi-service container stack.

**Implemented**
- `apps/api/Dockerfile` — multi-stage Node 24, non-root, healthcheck, `/data` volume.
- `apps/web/Dockerfile` — Next.js standalone, non-root, healthcheck.
- `services/pricing-analytics/Dockerfile` — Python 3.12 slim, non-root, healthcheck.
- `docker-compose.yml` — postgres 16 (schema auto-applied), redis 7, api, web, pricing, nginx; health-gated `depends_on`; internal network; named volumes.
- `.dockerignore` excludes `node_modules`, builds, DBs, secrets.

**Evidence:** `docker compose config` validates; `docker compose up --build` serves the app at `http://localhost:8080`. (Docker was not available in the authoring environment; config is validated and documented in `docs/deployment.md`.)

---

## Assessment 10 — Git change governance

**Objective:** Reviewable change control for policy-critical code.

**Implemented**
- `.github/CODEOWNERS` requires engineering + underwriting/claims owners for rating, eligibility, claims and schema paths.
- `.github/pull_request_template.md` includes risk flags, verification checklist and a rule-change checklist (new immutable rule version, sample I/O, backward compatibility, underwriter review).
- `.gitignore` blocks secrets, databases, caches, builds and generated archives.
- Branch protection guidance: required reviewers, required CI, no direct pushes to `main`.

**Evidence:** the files above; release workflow re-runs all suites before publishing.

---

## Assessment 11 — Insurance CI/CD

**Objective:** Automated verification and release.

**Implemented:** `.github/workflows/ci.yml`
- `python-service`: pip install, pytest with JUnit output, benchmark, artifact upload.
- `api`: `npm ci`, build (type-check), Vitest with JUnit, artifact.
- `web`: `npm ci`, Vitest, production build.
- `security`: `npm audit` (API + web) and `gitleaks`.
- `containers`: Buildx builds for all three images with layer caching.
- `e2e`: builds API+web, installs Chromium, runs Playwright, uploads report.

`.github/workflows/release.yml` re-verifies on a `v*.*.*` tag, pushes images to GHCR and creates a GitHub release.

**Evidence:** workflow files; local equivalents all pass (see test report).

---

## Assessment 12 — Claims and policy testing

**Objective:** Automated coverage of success, invalid input, authorization/boundary and failure paths.

**Implemented**
- API: 27 Vitest + Supertest tests.
- Web: 17 Vitest + RTL tests (formatting, UI primitives, API client error mapping).
- Python: 23 pytest tests (rating, eligibility, analytics, FastAPI).
- E2E: 5 Playwright scenarios across desktop and mobile projects.
- `scripts/smoke.mjs`: full lifecycle smoke including idempotency replay.

**Evidence:** `docs/test-report.md` (captured results), test files, CI artifacts.

---

## Assessment 13 — Insurance API documentation

**Objective:** Accurate, usable API documentation.

**Implemented**
- OpenAPI 3.1 document served at `/docs/openapi.json`, Swagger UI at `/docs`.
- `docs/api.md`: auth, envelope, error codes, every endpoint, examples, idempotency, webhook security, versioning.
- `docs/InsureCore.postman_collection.json`: importable collection with variables and bearer auth.

**Evidence:** open `/docs`; import the Postman collection.

---

## Assessment 14 — Insurance deployment

**Objective:** A deployable, operable configuration.

**Implemented**
- `deploy/nginx.conf`: single entry point, keepalive upstreams, security headers, proxy timeouts, API/web/pricing routing.
- `docs/deployment.md`: local and Compose paths, production variables, TLS, database, release, operations, rollback and post-deploy smoke checks.
- `.env.example` documents every variable with placeholders only.
- Health/readiness/metrics endpoints for orchestrators.

---

## Assessment 15 — Insurance incident simulation

**Objective:** Reproduce a controlled failure, inspect logs/data, find root cause, fix, add a regression test, prevent recurrence.

**Incident:** a claim could be paid twice when a settlement request was retried after a timeout, and two concurrent decisions could both approve.

**Implemented fix**
1. `settlements.claim_id UNIQUE` (database guarantee).
2. Required `Idempotency-Key`; replay returns the original settlement.
3. Different key on a settled claim → `409`.
4. Conditional `UPDATE ... WHERE status='under_review' AND version=?` for decisions.
5. Duplicate-claim detection at submission.

**Regression tests:** "approves once and prevents a concurrent double decision", "settles exactly once and is idempotent for retries", "rejects duplicate claims and replays idempotent submissions".

**Full write-up:** [`docs/incident-report.md`](incident-report.md).
