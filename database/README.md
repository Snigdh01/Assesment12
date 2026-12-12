# Database artefacts

| File | Database | Purpose |
| --- | --- | --- |
| `schema.postgres.sql` | PostgreSQL 16 | Production schema: UUID keys, `TIMESTAMPTZ`, `JSONB`, `CHECK` constraints, partial indexes, audit trigger |
| `../apps/api/src/db/schema.ts` | SQLite (`node:sqlite`) | Canonical schema for the zero-install demo and the automated test suite |

The two schemas model the same entities with the same constraints. Money is always integer paise.

## Apply the PostgreSQL schema

```bash
createdb insurecore
psql "postgres://localhost/insurecore" -v ON_ERROR_STOP=1 -f schema.postgres.sql
```

Under Docker Compose the file is mounted at `/docker-entrypoint-initdb.d/001_schema.sql` and applied automatically on first boot.

## What the PostgreSQL schema adds over the demo

- **UUID primary keys** via `gen_random_uuid()` and the `pgcrypto` extension.
- **`TIMESTAMPTZ`** timestamps and `DATE` business dates.
- **`JSONB`** for audit snapshots, coverage details, idempotency responses and integration payloads.
- **Real `INET`** for audit IP addresses.
- **Partial indexes**: referred quotes, one pending appeal per claim, non-null integration external ids, non-null claim idempotency keys.
- **Audit immutability trigger** rejecting `UPDATE`/`DELETE` on `audit_logs`.
- **`UNIQUE (claim_id)`** on settlements and `UNIQUE (provider_ref)` on payments — the final database guarantee that a claim is never paid twice.

## Production adapter swap

The runnable API uses embedded SQLite so the assessment can be demonstrated without infrastructure. Domain services accept a narrow database interface (`prepare().get/all/run`, `exec`). To run against PostgreSQL:

1. Add `pg` and a thin adapter implementing the same interface.
2. Replace `getDb()` in `apps/api/src/db/database.ts` with the adapter factory.
3. Translate placeholder syntax (`?` → `$1..$n`) in the adapter, not in the services.
4. Move multi-statement writes into explicit transactions (`BEGIN`/`COMMIT` with a client checkout).
5. Run the existing test suite against a disposable PostgreSQL database.

No route or service logic changes; the invariants are already expressed in the schema.

## Backups & migrations

- Migrations are forward-only and additive; never edit an applied file.
- Use numbered files (`002_add_x.sql`) and record applied versions.
- Take a snapshot before a destructive expand/contract pair.
- Verify restores regularly; settlements are idempotent so replaying a failed deployment is safe.
