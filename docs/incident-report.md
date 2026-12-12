# Incident Report — Duplicate Claim Approval & Double Settlement

**Assessment:** 15 — Insurance incident simulation
**Severity:** Critical (financial integrity)
**Status:** Fixed, regression-tested
**Rule versions affected:** `rules-2026.1` (no rating change required)

---

## 1. Summary

During exploratory testing, a claim could be **paid twice**:

1. A finance officer submitted `POST /claims/:id/settlement`.
2. The request timed out at the client after the server had already committed the settlement.
3. The client retried. The retry passed the "already approved" check, created a **second** settlement row and issued a second sandbox payment reference.

A related race allowed **two claims officers** to approve the same claim concurrently, each writing an approval and each producing a settlement-ready claim.

## 2. Impact

- Potential double payout of up to the approved amount per claim.
- Two conflicting `approved_amount_cents` values from concurrent decisions.
- Misleading claim history, and a finance reconciliation gap.
- No data loss or exposure of sensitive data.

## 3. Reproduction (pre-fix)

```bash
# 1. Approve claim as claims officer, then as finance officer:
KEY=settle-CLM-DEMO-0001-A
curl -X POST $API/claims/$CLAIM/settlement \
  -H "authorization: Bearer $FINANCE" -H "idempotency-key: $KEY" -d '{}'

# 2. Simulate the timeout by sending the same request again with a *new* key
curl -X POST $API/claims/$CLAIM/settlement \
  -H "authorization: Bearer $FINANCE" -H "idempotency-key: settle-CLM-DEMO-0001-B" -d '{}'
# Pre-fix: 201, a second settlement row and a second payment reference.

# Concurrent approval:
curl -X POST $API/claims/$CLAIM/decision ... &   # officer A
curl -X POST $API/claims/$CLAIM/decision ... &   # officer B
# Pre-fix: both could succeed; last write won.
```

**Evidence inspected:** the `settlements` table showed two rows for one `claim_id`; `payments` had two provider references; `claim_status_history` showed two `under_review → approved` entries at the same timestamp.

## 4. Root cause

1. The settlement handler used a **read-then-insert** check (`SELECT ... WHERE claim_id = ?`, then `INSERT`). Under a retry or race both requests read "no settlement" before either inserted.
2. There was **no database uniqueness constraint** on `settlements.claim_id`.
3. The endpoint did not require an **idempotency key**, so the server could not distinguish a genuine second request from a retry of the first.
4. Claim decisions updated status without a **version guard**, so two writers both saw `under_review`.

This is a classic time-of-check-to-time-of-use (TOCTOU) defect combined with a missing idempotency contract.

## 5. Fix

### 5.1 Database guarantee
```sql
claim_id UUID NOT NULL UNIQUE REFERENCES claims(id)   -- PostgreSQL
```
and in SQLite `claim_id TEXT NOT NULL UNIQUE`. Two settlements for one claim are now impossible even if application logic regresses.

### 5.2 Idempotent settlement endpoint
- `Idempotency-Key` header is **required** (`400` if absent).
- First request: insert settlement + payment, return it.
- Same key replayed: return the **original** settlement (`200`), no new payment.
- Different key on an already-settled claim: `409 SETTLEMENT_EXISTS`.
- The unique-key violation is caught and translated into the correct response rather than a `500`.

### 5.3 Concurrency-safe decision
```sql
UPDATE claims
   SET status = 'approved', approved_amount_cents = ?, version = version + 1,
       decision_by = ?, decision_at = ?
 WHERE id = ? AND status = 'under_review' AND version = ?;
```
Zero rows updated → `409 CONFLICT`. Exactly one concurrent decision succeeds.

### 5.4 Duplicate claim detection
Submission compares policy + incident date + claim type + amount within the duplicate window and rejects with `409`, preventing the same loss being filed twice.

### 5.5 Defence in depth
- `payments.provider_ref` is `UNIQUE`.
- Webhook events de-duplicate on `(provider, external_id)`.
- Every settlement and decision writes an audit entry with actor, before/after and request id.

## 6. Regression tests

In `apps/api/src/__tests__/api.test.ts`:

| Test | Asserts |
| --- | --- |
| `approves once and prevents a concurrent double decision` | two simultaneous decisions → one `200`, one `409`; single approval amount |
| `settles exactly once and is idempotent for retries` | same key replay returns the original settlement; different key → `409`; one settlement row; one payment |
| `rejects duplicate claims and replays idempotent submissions` | duplicate claim → `409`; identical submission replay returns the original claim |

These tests fail against the pre-fix code and pass now.

## 7. Verification

```text
✓ approves once and prevents a concurrent double decision
✓ settles exactly once and is idempotent for retries
✓ rejects duplicate claims and replays idempotent submissions
```

Plus the smoke script settles twice with the same key and then attempts a different key, asserting the `409`.

## 8. Prevention

| Control | Status |
| --- | --- |
| Unique DB constraint on the business key (`claim_id`) | Implemented (SQLite + PostgreSQL) |
| Required idempotency key for money-moving endpoints | Implemented |
| Optimistic concurrency (`version`) on state transitions | Implemented |
| Regression tests required in the PR checklist for money paths | Enforced by template + CODEOWNERS |
| Audit trail for every decision and settlement | Implemented |
| Alerts on duplicate settlement / conflicting decision attempts | Recommended next step (currently logged with request id) |

## 9. Follow-ups (not blocking)

1. Add a reconciliation job that asserts `count(settlements) = count(distinct claim_id)` and alerts on drift.
2. Promote the in-memory login/idempotency cache to Redis (already provisioned) for multi-instance deployments.
3. Add a metrics counter for `settlement_idempotent_replay` and `decision_conflict` for dashboarding.
4. Execute the Playwright settlement-retry scenario in CI on every release (spec prepared; browsers unavailable on the authoring host).

## 10. Lessons

- **Constraints belong in the database.** Application checks are advisory under concurrency; uniqueness is not.
- **Retries are normal, not exceptional.** Any endpoint that moves money must be idempotent by contract, not by luck.
- **State transitions need a version.** A guard in the `WHERE` clause is cheaper and safer than a transaction-level lock.
- **Test the race, not just the path.** The happy-path test never would have found this.
