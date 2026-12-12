# InsureCore — Architecture

## 1. Shape of the system

```text
            ┌─────────────────────────────┐
            │        Browser (user)       │
            │  Next.js 15 App Router (RSC │
            │  shell + client console)    │
            └──────────────┬──────────────┘
                           │ HTTPS / JSON, JWT Bearer
                           ▼
            ┌─────────────────────────────┐        ┌──────────────────────────┐
            │   Nginx reverse proxy       │        │  FastAPI pricing service │
            │  TLS termination, headers   │        │  /v1/rate  /v1/analytics │
            └──────────────┬──────────────┘        │  /v1/eligibility         │
                           │                        └────────────▲─────────────┘
                           ▼                                     │ HTTP, timeout+retry
            ┌─────────────────────────────┐                      │
            │  Express REST API           │──────────────────────┘
            │  /api/v1/*                  │   (deterministic TS fallback)
            │  auth · rbac · validation   │
            │  domain services · audit    │
            └───────┬─────────────┬───────┘
                    │             │
         ┌──────────▼───┐   ┌─────▼──────────┐
         │ SQLite demo  │   │ PostgreSQL 16  │
         │ node:sqlite  │   │ production DDL │
         │ (zero setup) │   │ (schema source)│
         └──────────────┘   └────────────────┘
```

### Why two databases?

The brief asks for PostgreSQL. The evaluation environment for this submission has no Docker or PostgreSQL server available, so the deliverable must still *run and be demonstrable*. The solution is:

- **`apps/api/src/db/schema.ts`** — a canonical SQLite schema used by the runnable demo and all automated tests. It mirrors the production model one-to-one.
- **`database/schema.postgres.sql`** — the production PostgreSQL 16 schema: UUID keys, `TIMESTAMPTZ`, `JSONB`, partial indexes, `CHECK` constraints, the audit-immutability trigger, and the `UNIQUE (claim_id)` settlement guarantee.
- **`database/README.md`** documents the adapter swap. Domain services are isolated from the driver so a `pg` adapter replaces `node:sqlite` without touching route logic.

This is stated openly as a known limitation rather than hidden: the *schema* and *constraints* are PostgreSQL-ready; the *runnable demo* embeds SQLite for portability.

## 2. Module boundaries

### `apps/api`

| Folder | Responsibility |
| --- | --- |
| `config.ts` | Environment parsing and safe defaults. Fails fast on missing production secrets. |
| `db/` | Connection, DDL, seed, row models, query helpers. |
| `lib/` | Errors, JWT/scrypt, ids, validation, HTTP envelope, pagination, audit writer, Python client. |
| `middleware/` | Request context (id, logging), authentication, RBAC, error handler, not-found. |
| `services/` | Pure-ish domain logic: rating, eligibility, claims transitions, pricing, notifications, settlement. |
| `routes/` | HTTP surface only: parse → validate (Zod) → call service → audit → respond. |
| `openapi.ts` | OpenAPI 3.1 document served at `/docs/openapi.json`. |
| `__tests__/` | 27 Vitest/Supertest tests. |

Routes never contain business rules that a service owns; services never read `req`/`res`. This keeps the domain testable in isolation and makes the Postgres adapter swap contained.

### `apps/web`

- **Server-rendered marketing site** (`app/page.tsx`) with the brand hero, product cards and trust sections.
- **Client console** under `app/(app)/` with a role-aware sidebar, shared UI primitives (`components/ui.tsx`), a typed API client (`lib/api.ts`) with automatic token refresh, and an auth context (`lib/auth.tsx`).
- Detail pages (quote, policy, claim) follow the same pattern: load → tabbed sections → guarded actions → optimistic success/error banners.

### `services/pricing-analytics`

- `rating.py` — Decimal-based premium, deductible, coverage and risk calculation with explicit rule versions.
- `analytics.py` — claim volumes, processing time percentiles, approval rate and advisory anomaly indicators.
- `main.py` — FastAPI boundary with Pydantic validation and optional internal service token.
- `benchmark.py` — correctness + throughput benchmark.
- `tests/` — 23 pytest tests.

Analytics are **advisory only**. No analytics output can approve, decline or settle anything; decisions always go through the claims workflow and audit trail.

## 3. Request lifecycle (example: claim approval)

```text
POST /api/v1/claims/:id/decision
  → requestContextMiddleware   assign request id, start timer
  → authenticate               verify JWT, load user, reject suspended
  → requireRole                claims_officer | admin
  → validate(Zod)              decision ∈ {approved, rejected}, notes ≥ 5
  → claims service
       assertClaimDecisionAllowed
         · claim exists and is under_review
         · assessment exists (approval requires it)
         · coverage eligible and no blocking exclusions
         · approvedAmount ≤ amountClaimed − deductible
         · policy active on incident date and waiting period satisfied
       UPDATE claims ... WHERE status='under_review' AND version=?
         · 0 rows → 409 CONFLICT (concurrent decision lost)
       insert claim_status_history
       if approved → set approved_amount, decision_by/at
  → audit write (actor, before, after, request id)
  → response envelope { data, meta: { requestId } }
```

Failure modes are explicit: `400` validation, `401` unauthenticated, `403` forbidden, `404` not found, `409` conflict/duplicate, `422` business-rule violation, `500` sanitised server error. Stack traces are never returned; the error handler logs them server-side against the request id.

## 4. Key design decisions

| Decision | Rationale |
| --- | --- |
| **Integer paise for money** (`*_cents`) | Eliminates floating-point drift. Python uses `Decimal`; JSON carries integers. |
| **JWT access + rotating refresh tokens** | Short-lived access tokens, refresh tokens stored only as SHA-256 hashes, rotation on use, revocation on logout. |
| **RBAC at the route, record checks in the service** | A policyholder cannot read another customer's claim even with a valid token; agents only see their book. |
| **Append-only audit** | Every mutation writes `before_json`/`after_json`. PostgreSQL adds a trigger that raises on `UPDATE`/`DELETE`; SQLite tests assert the API never mutates audit rows. |
| **Optimistic concurrency (`version`)** | Two officers deciding at once: exactly one wins, the other gets `409`. Tested. |
| **Idempotency keys** | Settlement replay returns the original record; a different key on a settled claim is a conflict. Tested. |
| **Python service is advisory + fallible** | Timeout/retry with a deterministic TS fallback; the analytics payload marks `source` so degraded mode is observable. |
| **No real PII** | Seed data is invented; identity references are masked; documents are small synthetic files. |
| **Deterministic seeds** | Demos and tests are reproducible; number sequences use prefixes (`QT-`, `POL-`, `CLM-`, `SEL-`…). |

## 5. Observability

- `GET /health` liveness, `GET /ready` readiness, `GET /metrics` counters.
- Every response carries `X-Request-Id` (echoed or generated); logs are structured and include the request id, method, path, status and duration.
- In tests logging is suppressed to keep output readable.
- Webhook ingestion records provider, external id, attempts, status and last error, de-duplicating by provider reference.

## 6. Reliability

- **Duplicate events**: payment webhook unique on `(provider, external_id)`; replays are acknowledged without side effects.
- **Timeouts**: the Python client has a bounded timeout and one retry; on failure the deterministic fallback is used and marked.
- **Process restarts**: the demo DB is a file; the API reconnects and preserves state. WAL mode with `busy_timeout`.
- **Non-idempotent actions are never blindly retried**: settlement requires an explicit idempotency key.
- **Transactions**: seeding and multi-row mutations (e.g. policy + coverages + insured parties) run inside a transaction.

## 7. Performance

- Lists are paginated (`page`, `pageSize`, capped at 100) with validated sort fields.
- Indexes cover measured access paths: policy by customer, claim by status/officer/created, audit by entity/time, settlement by status, partial index for referred quotes and pending appeals.
- The Python rating benchmark prints throughput; the API smoke script exercises the full flow end-to-end.

## 8. Known limitations

1. The runnable demo uses embedded SQLite; the production PostgreSQL schema is provided but no `pg` adapter ships in this environment. The swap is documented in `database/README.md`.
2. Redis is provisioned in Compose for future rate limiting/background jobs; the current API performs in-process rate limiting on login.
3. Object storage is local (`STORAGE_DIR`); the interface is isolated so S3-compatible storage can replace it.
4. Email/SMS notifications are simulated and persisted, not delivered.
5. There is no real payment network, KYC provider or identity document handling by design.
