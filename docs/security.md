# InsureCore — Security

Security is enforced **server-side**. The frontend hides actions a role cannot perform, but every rule below is independently enforced by the API and covered by tests.

## 1. Roles and permissions

| Capability | Policyholder | Agent | Underwriter | Claims officer | Finance officer | Admin |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| Browse products | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create quote (own / book) | own | customers | — | — | — | ✅ |
| Underwrite / refer quote | — | — | ✅ | — | — | ✅ |
| Accept quote → policy | own | customers | — | — | — | ✅ |
| Request endorsement | own | customers | — | — | — | ✅ |
| Decide endorsement | — | — | ✅ | — | — | ✅ |
| Offer / accept renewal | own | customers | — | — | — | ✅ |
| Submit claim | own | customers | — | — | — | ✅ |
| Upload / download evidence | own claim | book | — | assigned | — | ✅ |
| Assess claim | — | — | — | ✅ | — | ✅ |
| Decide claim | — | — | — | ✅ | — | ✅ |
| Appeal | own | customers | — | — | — | ✅ |
| Decide appeal | — | — | ✅ | ✅ | — | ✅ |
| Settle claim | — | — | — | — | ✅ | ✅ |
| Reports / analytics | — | — | ✅ | ✅ | ✅ | ✅ |
| Audit trail | — | — | ✅ | ✅ | — | ✅ |
| Users / status changes | — | — | — | — | — | ✅ |
| Integrations | — | — | — | — | — | ✅ |

Implemented with `authenticate` → `authorize(...roles)` middleware. Unauthenticated requests get `401`; authenticated-but-wrong-role gets `403`; a suspended account is rejected at authentication time even with a valid token.

## 2. Record-level access

RBAC is necessary but not sufficient. Handlers additionally scope queries:

- A **policyholder** can only read quotes, policies, claims and documents tied to their own `customerId`/`claimantId`.
- An **agent** sees only customers in their book.
- A **claims officer** sees claims assigned to them or unassigned in their queue; admin sees all.
- Evidence **download** re-checks authorisation for the specific document's claim and writes an audit entry (`claim.document.downloaded`) on every access.
- Object storage keys are opaque and never derived from user-supplied names; the original filename is metadata only.

## 3. Authentication controls

| Control | Implementation |
| --- | --- |
| Password hashing | scrypt with per-user salt (Node `crypto.scrypt`) |
| Access tokens | JWT HS256, short TTL, signed with `JWT_SECRET` |
| Refresh tokens | Random 256-bit, stored only as SHA-256 hash, rotated on use, revocable |
| Reuse detection | A rotated/revoked refresh token is rejected |
| Login throttling | Per-account/ip attempt counter; `429` after `MAX_LOGIN_ATTEMPTS` |
| Suspension | `status='suspended'` blocks login and token use |
| Logout | Revokes the presented refresh token |
| Secrets | Loaded from environment; `.env` is git-ignored; `.env.example` has placeholders only |
| Production guard | Config fails fast if `JWT_SECRET`/`PAYMENT_WEBHOOK_SECRET` are missing or default in production |

## 4. Input validation & output safety

- Every request body and query is validated with **Zod**; unknown fields are stripped.
- IDs are opaque strings; SQL is parameterised everywhere (no string interpolation).
- Numeric bounds are explicit: money > 0, percentages 0–100, page sizes capped at 100, dates validated and ordered.
- Errors return a stable `{code, message, details}` envelope. Stack traces, SQL, file paths and secrets are never returned. The 500 handler logs internally against the request id.
- The API sets `helmet` headers, a strict CORS allow-list from configuration, `X-Content-Type-Options: nosniff`, frame denial and a referrer policy (Nginx adds the edge equivalents).

## 5. Documents

- Accepted MIME types are allow-listed (`application/pdf`, `image/png`, `image/jpeg`, `text/plain`); size ≤ 5 MB.
- Content is hashed (SHA-256) and stored under a generated key with the configured `STORAGE_DIR`.
- Download requires authorisation and is audited. Filenames are sanitised for the `Content-Disposition` header.
- No real identity documents are accepted or expected; the assessment uses synthetic files.

## 6. Sensitive fields

- `id_reference_masked` stores only a masked reference (e.g. `XXXX-1234`).
- Password hashes and refresh-token hashes are never serialised to clients.
- Audit `before/after` snapshots omit secrets (never include password or token fields).
- Logs include request id, method, path, status, duration and actor id — not bodies, tokens or document contents.

## 7. Integrity controls

| Threat | Control |
| --- | --- |
| Double claim approval | Conditional `UPDATE ... WHERE version=? AND status='under_review'`; second writer gets `409` |
| Double payment | `settlements.claim_id UNIQUE` + required idempotency key + different-key conflict |
| Duplicate claim | Submission-time duplicate detection within the window |
| Webhook forgery | HMAC-SHA256 over raw body with a shared secret; timing-safe comparison |
| Webhook replay | `UNIQUE(provider, external_id)` de-duplication |
| Tampered audit | Append-only API path; PostgreSQL trigger raises on `UPDATE`/`DELETE` |
| Token theft (refresh) | Rotation, hashed storage, revocation, reuse rejection |

## 8. Transport & deployment

- TLS is terminated at the edge/load balancer in production; Nginx redirects HTTP→HTTPS there.
- Security headers are set at both Nginx and the app.
- Containers run as non-root users and expose only the ports they need.
- Postgres and Redis are on an internal Docker network, not published to the host.
- Secrets come from the platform secret manager / environment, never the image.

## 9. Supply chain

- CI runs `npm audit --omit=dev --audit-level=high` for API and web, plus `gitleaks` over git history.
- Dependency versions are lockfile-pinned.
- Container images are built in CI and published to GHCR only on tagged releases.

## 10. What this project deliberately does **not** do

- No real KYC, credit checks, or identity-document ingestion.
- No real payment rails; `payments` rows are sandbox simulations with valid-signature checks.
- No PII beyond the synthetic seed. Do not load real data.
