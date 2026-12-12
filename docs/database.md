# InsureCore — Database

Two artefacts describe the same model:

| File | Use |
| --- | --- |
| `apps/api/src/db/schema.ts` | Canonical DDL for the runnable SQLite demo and tests |
| `database/schema.postgres.sql` | PostgreSQL 16 production schema (UUID, `TIMESTAMPTZ`, `JSONB`, triggers, partial indexes) |

Money is always an integer count of **paise** (`*_cents`, 100 paise = ₹1). There are no floating-point monetary columns.

## 1. Entity groups

```text
users ──┬── refresh_tokens
        ├── quotes ── quote_coverages ── coverage_options ── products
        ├── policies ─┬── policy_coverages
        │             ├── insured_parties
        │             ├── endorsements
        │             ├── renewals
        │             └── claims ─┬── claim_documents
        │                         ├── claim_assessments
        │                         ├── claim_status_history
        │                         ├── appeals
        │                         └── settlements ── payments
        └── audit_logs (actor)

integration_events, notifications, idempotency_keys  (platform)
```

## 2. Tables

### Identity & access
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `users` | All six roles | `email UNIQUE`, role/status `CHECK` |
| `refresh_tokens` | Rotating refresh tokens | `token_hash UNIQUE`, `expires_at`, `revoked_at` |

### Catalogue
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `products` | Insurance products | `code UNIQUE`, sum-insured range `CHECK`, `rule_version` |
| `coverage_options` | Base/optional coverages per product | `UNIQUE(product_id, code)`, `premium_bps CHECK 0..10000` |

### Quoting
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `quotes` | Priced offers | `quote_number UNIQUE`, status/underwriting `CHECK`, `risk_score 0..100` |
| `quote_coverages` | Selected coverages + priced premium | `UNIQUE(quote_id, coverage_id)` |

### Policies
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `policies` | Issued contracts | `policy_number UNIQUE`, `quote_id UNIQUE`, `expiry > effective` |
| `policy_coverages` | Coverage snapshot at issuance | `UNIQUE(policy_id, coverage_id)` |
| `insured_parties` | Named insured lives/vehicles | FK to policy |
| `endorsements` | Mid-term changes | `endorsement_number UNIQUE`, type/status `CHECK` |
| `renewals` | Renewal offers | `renewal_number UNIQUE`, status `CHECK` |

### Claims
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `claims` | Claim lifecycle | `claim_number UNIQUE`, `version`, status `CHECK`, `approved ≤ claimed` |
| `claim_documents` | Evidence metadata + SHA-256 | FK claim, storage key |
| `claim_assessments` | Officer findings | coverage flag, recommended amount |
| `claim_status_history` | Transition log | from/to status, actor |
| `appeals` | Disputes | `appeal_number UNIQUE` |
| `settlements` | One payout per claim | **`claim_id UNIQUE`**, `idempotency_key UNIQUE`, `payment_reference UNIQUE` |
| `payments` | Sandbox provider events | `provider_ref UNIQUE` |

### Platform
| Table | Purpose | Key constraints |
| --- | --- | --- |
| `audit_logs` | Append-only history | actor, action, entity, before/after JSON, request id |
| `idempotency_keys` | Replay cache | `key PRIMARY KEY`, request hash |
| `integration_events` | Webhook inbox | `UNIQUE(provider, external_id)` partial |
| `notifications` | Simulated email/SMS | channel `CHECK` |

## 3. How the capstone guarantee is enforced in data

```sql
-- PostgreSQL
CREATE TABLE settlements (
  ...
  claim_id UUID NOT NULL UNIQUE REFERENCES claims(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  ...
);

-- One pending appeal per claim
CREATE UNIQUE INDEX idx_one_pending_appeal ON appeals(claim_id) WHERE status = 'pending';

-- Claims cannot be over-approved
CONSTRAINT approved_within_claim
  CHECK (approved_amount_cents IS NULL OR approved_amount_cents <= amount_claimed_cents);
```

Combined with:

- `UPDATE claims SET status='approved', version=version+1 WHERE id=? AND status='under_review' AND version=?` — concurrent decisions cannot both succeed.
- Duplicate-claim detection at submission (policy + incident date + type + amount within the window).

## 4. Audit immutability

SQLite: the API only ever `INSERT`s into `audit_logs`; tests assert no update/delete path exists.
PostgreSQL: a trigger rejects any mutation.

```sql
CREATE OR REPLACE FUNCTION reject_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();
```

## 5. Indexes (measured access paths)

| Index | Query it serves |
| --- | --- |
| `idx_policies_customer` | Policyholder dashboard |
| `idx_policies_status_expiry` | Active/expiring policies, renewals |
| `idx_claims_status` | Claims register filters |
| `idx_claims_officer` | Officer work queue |
| `idx_claims_created` | Date-ordered pagination |
| `idx_quotes_underwriting` (partial) | Referral queue |
| `idx_audit_entity`, `idx_audit_created` | Audit search & paging |
| `idx_settlements_status` | Finance views |
| `idx_documents_claim` | Evidence list / download auth |
| `idx_one_pending_appeal` (partial unique) | One open appeal per claim |

## 6. Transactions & concurrency

- Seeding runs inside one transaction and is idempotent (counts guarded).
- Policy issuance writes policy + coverages + insured party + audit in one transaction.
- SQLite runs in WAL mode with `busy_timeout = 5000` and `foreign_keys = ON`.
- PostgreSQL uses default `READ COMMITTED`; the claims decision relies on the conditional `UPDATE ... WHERE version = ?` rather than on isolation level, so it is correct under any isolation.

## 7. Migrations & rule versions

- The demo DB is created from DDL and re-seeded; it is disposable.
- For production, apply `database/schema.postgres.sql` as migration `001` (Compose mounts it into `docker-entrypoint-initdb.d`).
- Rating and eligibility carry an immutable `rule_version` (`rules-2026.1`). Historic quotes and claims retain the version that priced them; rule changes create a new version rather than editing the old one (see `.github/CODEOWNERS` and the PR template).
