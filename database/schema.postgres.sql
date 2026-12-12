-- InsureCore — PostgreSQL 16 production schema
-- Mirrors apps/api/src/db/schema.ts (SQLite demo schema).
-- Money is stored as BIGINT paise (100 paise = INR 1). Never use floating point for money.
-- Apply with: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.postgres.sql

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- Identity & access
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email          TEXT NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  full_name      TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('policyholder','agent','underwriter','claims_officer','finance_officer','admin')),
  phone          TEXT,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id);

-- ---------------------------------------------------------------------------
-- Products & coverage
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                    TEXT NOT NULL UNIQUE,
  name                    TEXT NOT NULL,
  category                TEXT NOT NULL CHECK (category IN ('auto','home','health','travel','life','business')),
  description             TEXT NOT NULL,
  base_rate_bps           INTEGER NOT NULL CHECK (base_rate_bps >= 0),
  min_sum_insured_cents   BIGINT NOT NULL CHECK (min_sum_insured_cents > 0),
  max_sum_insured_cents   BIGINT NOT NULL CHECK (max_sum_insured_cents >= min_sum_insured_cents),
  term_months             INTEGER NOT NULL DEFAULT 12 CHECK (term_months > 0),
  waiting_period_days     INTEGER NOT NULL DEFAULT 0 CHECK (waiting_period_days >= 0),
  active                  BOOLEAN NOT NULL DEFAULT TRUE,
  rule_version            TEXT NOT NULL DEFAULT 'rules-2026.1',
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS coverage_options (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id        UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  code              TEXT NOT NULL,
  name              TEXT NOT NULL,
  description       TEXT NOT NULL,
  coverage_type     TEXT NOT NULL CHECK (coverage_type IN ('base','optional')),
  limit_cents       BIGINT NOT NULL CHECK (limit_cents >= 0),
  deductible_cents  BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  premium_bps       INTEGER NOT NULL DEFAULT 0 CHECK (premium_bps BETWEEN 0 AND 10000),
  is_optional       BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE (product_id, code)
);

-- ---------------------------------------------------------------------------
-- Quotes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS quotes (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_number          TEXT NOT NULL UNIQUE,
  customer_id           UUID NOT NULL REFERENCES users(id),
  agent_id              UUID REFERENCES users(id),
  product_id            UUID NOT NULL REFERENCES products(id),
  sum_insured_cents     BIGINT NOT NULL CHECK (sum_insured_cents > 0),
  term_months           INTEGER NOT NULL CHECK (term_months > 0),
  deductible_cents      BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  base_premium_cents    BIGINT NOT NULL CHECK (base_premium_cents >= 0),
  addon_premium_cents   BIGINT NOT NULL DEFAULT 0 CHECK (addon_premium_cents >= 0),
  taxes_cents           BIGINT NOT NULL DEFAULT 0 CHECK (taxes_cents >= 0),
  total_premium_cents   BIGINT NOT NULL CHECK (total_premium_cents >= 0),
  status                TEXT NOT NULL DEFAULT 'quoted' CHECK (status IN ('draft','quoted','accepted','declined','expired')),
  underwriting_status   TEXT NOT NULL DEFAULT 'pending' CHECK (underwriting_status IN ('pending','referred','approved','declined')),
  risk_score            INTEGER NOT NULL DEFAULT 50 CHECK (risk_score BETWEEN 0 AND 100),
  rule_version          TEXT NOT NULL,
  valid_until           DATE NOT NULL,
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_quotes_customer ON quotes(customer_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_quotes_underwriting ON quotes(underwriting_status) WHERE underwriting_status = 'referred';

CREATE TABLE IF NOT EXISTS quote_coverages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quote_id          UUID NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  coverage_id       UUID NOT NULL REFERENCES coverage_options(id),
  limit_cents       BIGINT NOT NULL CHECK (limit_cents >= 0),
  deductible_cents  BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  premium_cents     BIGINT NOT NULL DEFAULT 0 CHECK (premium_cents >= 0),
  UNIQUE (quote_id, coverage_id)
);

-- ---------------------------------------------------------------------------
-- Policies
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS policies (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_number         TEXT NOT NULL UNIQUE,
  quote_id              UUID UNIQUE REFERENCES quotes(id),
  customer_id           UUID NOT NULL REFERENCES users(id),
  agent_id              UUID REFERENCES users(id),
  product_id            UUID NOT NULL REFERENCES products(id),
  status                TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','lapsed','cancelled','expired')),
  effective_date        DATE NOT NULL,
  expiry_date           DATE NOT NULL,
  sum_insured_cents     BIGINT NOT NULL CHECK (sum_insured_cents > 0),
  deductible_cents      BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  annual_premium_cents  BIGINT NOT NULL CHECK (annual_premium_cents >= 0),
  rule_version          TEXT NOT NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT policy_period_valid CHECK (expiry_date > effective_date)
);
CREATE INDEX IF NOT EXISTS idx_policies_customer ON policies(customer_id);
CREATE INDEX IF NOT EXISTS idx_policies_status_expiry ON policies(status, expiry_date);

CREATE TABLE IF NOT EXISTS policy_coverages (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id         UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  coverage_id       UUID NOT NULL REFERENCES coverage_options(id),
  limit_cents       BIGINT NOT NULL CHECK (limit_cents >= 0),
  deductible_cents  BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  UNIQUE (policy_id, coverage_id)
);

CREATE TABLE IF NOT EXISTS insured_parties (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id            UUID NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  full_name            TEXT NOT NULL,
  relationship         TEXT NOT NULL,
  date_of_birth        DATE,
  id_reference_masked  TEXT,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_insured_parties_policy ON insured_parties(policy_id);

-- ---------------------------------------------------------------------------
-- Endorsements & renewals
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS endorsements (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  endorsement_number    TEXT NOT NULL UNIQUE,
  policy_id             UUID NOT NULL REFERENCES policies(id),
  requested_by          UUID NOT NULL REFERENCES users(id),
  type                  TEXT NOT NULL CHECK (type IN ('add_insured','remove_insured','change_coverage','change_address','change_vehicle')),
  effective_date        DATE NOT NULL,
  premium_delta_cents   BIGINT NOT NULL DEFAULT 0,
  status                TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  details_json          JSONB NOT NULL DEFAULT '{}'::jsonb,
  reviewer_id           UUID REFERENCES users(id),
  decision_notes        TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at            TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_endorsements_policy ON endorsements(policy_id);
CREATE INDEX IF NOT EXISTS idx_endorsements_status ON endorsements(status);

CREATE TABLE IF NOT EXISTS renewals (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  renewal_number     TEXT NOT NULL UNIQUE,
  policy_id          UUID NOT NULL REFERENCES policies(id),
  status             TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered','accepted','declined','expired')),
  new_premium_cents  BIGINT NOT NULL CHECK (new_premium_cents >= 0),
  effective_date     DATE NOT NULL,
  expiry_date        DATE NOT NULL,
  quote_id           UUID REFERENCES quotes(id),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at         TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_renewals_policy ON renewals(policy_id);

-- ---------------------------------------------------------------------------
-- Claims, evidence, assessment, appeals
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS claims (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_number          TEXT NOT NULL UNIQUE,
  policy_id             UUID NOT NULL REFERENCES policies(id),
  claimant_id           UUID NOT NULL REFERENCES users(id),
  incident_date         DATE NOT NULL,
  reported_date         DATE NOT NULL,
  claim_type            TEXT NOT NULL,
  description           TEXT NOT NULL,
  amount_claimed_cents  BIGINT NOT NULL CHECK (amount_claimed_cents > 0),
  status                TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','incomplete','under_review','approved','rejected','appealed','settled','closed','withdrawn')),
  deductible_cents      BIGINT NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  approved_amount_cents BIGINT CHECK (approved_amount_cents IS NULL OR approved_amount_cents >= 0),
  assigned_officer_id   UUID REFERENCES users(id),
  completeness_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  decision_by           UUID REFERENCES users(id),
  decision_at           TIMESTAMPTZ,
  decision_notes        TEXT,
  version               INTEGER NOT NULL DEFAULT 1,
  idempotency_key       TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT approved_within_claim CHECK (approved_amount_cents IS NULL OR approved_amount_cents <= amount_claimed_cents)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_idempotency ON claims(claimant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_claims_policy ON claims(policy_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_officer ON claims(assigned_officer_id);
CREATE INDEX IF NOT EXISTS idx_claims_created ON claims(created_at);

CREATE TABLE IF NOT EXISTS claim_documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id     UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  uploaded_by  UUID NOT NULL REFERENCES users(id),
  file_name    TEXT NOT NULL,
  mime_type    TEXT NOT NULL,
  size_bytes   BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256       TEXT NOT NULL,
  storage_key  TEXT NOT NULL,
  category     TEXT NOT NULL DEFAULT 'evidence',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  verified_by  UUID REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_documents_claim ON claim_documents(claim_id);

CREATE TABLE IF NOT EXISTS claim_assessments (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id                 UUID NOT NULL REFERENCES claims(id),
  officer_id               UUID NOT NULL REFERENCES users(id),
  findings                 TEXT NOT NULL,
  coverage_eligible        BOOLEAN NOT NULL,
  exclusions_json          JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommended_amount_cents BIGINT NOT NULL DEFAULT 0 CHECK (recommended_amount_cents >= 0),
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assessments_claim ON claim_assessments(claim_id);

CREATE TABLE IF NOT EXISTS claim_status_history (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  claim_id    UUID NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status   TEXT NOT NULL,
  actor_id    UUID REFERENCES users(id),
  notes       TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_history_claim ON claim_status_history(claim_id);

CREATE TABLE IF NOT EXISTS appeals (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appeal_number   TEXT NOT NULL UNIQUE,
  claim_id        UUID NOT NULL REFERENCES claims(id),
  submitted_by    UUID NOT NULL REFERENCES users(id),
  reason          TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','upheld','overturned','rejected')),
  decision_notes  TEXT,
  decided_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_appeals_claim ON appeals(claim_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_pending_appeal ON appeals(claim_id) WHERE status = 'pending';

-- ---------------------------------------------------------------------------
-- Settlement & payments
-- The unique constraint on claim_id is the database-level guarantee that a
-- claim cannot be paid twice even under concurrency.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS settlements (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_number  TEXT NOT NULL UNIQUE,
  claim_id           UUID NOT NULL UNIQUE REFERENCES claims(id),
  approved_by        UUID NOT NULL REFERENCES users(id),
  amount_cents       BIGINT NOT NULL CHECK (amount_cents > 0),
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','reversed')),
  payment_reference  TEXT UNIQUE,
  idempotency_key    TEXT NOT NULL UNIQUE,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at            TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_settlements_status ON settlements(status);

CREATE TABLE IF NOT EXISTS payments (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id    UUID NOT NULL REFERENCES settlements(id),
  provider         TEXT NOT NULL DEFAULT 'sandbox-pay',
  provider_ref     TEXT NOT NULL UNIQUE,
  amount_cents     BIGINT NOT NULL CHECK (amount_cents > 0),
  status           TEXT NOT NULL CHECK (status IN ('succeeded','failed','refunded')),
  signature_valid  BOOLEAN NOT NULL DEFAULT TRUE,
  payload_json     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_settlement ON payments(settlement_id);

-- ---------------------------------------------------------------------------
-- Audit, idempotency, integrations
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id     UUID REFERENCES users(id),
  actor_role   TEXT,
  action       TEXT NOT NULL,
  entity_type  TEXT NOT NULL,
  entity_id    TEXT NOT NULL,
  before_json  JSONB,
  after_json   JSONB,
  ip_address   INET,
  request_id   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_actor ON audit_logs(actor_id);

CREATE OR REPLACE FUNCTION reject_audit_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION reject_audit_mutation();

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key              TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  endpoint         TEXT NOT NULL,
  request_hash     TEXT NOT NULL,
  response_status  INTEGER NOT NULL,
  response_json    JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS integration_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider      TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  external_id   TEXT,
  status        TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('processed','failed','retried')),
  attempts      INTEGER NOT NULL DEFAULT 1,
  last_error    TEXT,
  payload_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_integration_external ON integration_events(provider, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  channel     TEXT NOT NULL CHECK (channel IN ('email','sms')),
  recipient   TEXT NOT NULL,
  template    TEXT NOT NULL,
  subject     TEXT,
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'sent',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMIT;
