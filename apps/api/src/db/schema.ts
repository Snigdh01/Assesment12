// Canonical SQLite DDL used by the runnable local/demo database.
// The production PostgreSQL equivalent lives in database/schema.postgres.sql.
export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('policyholder','agent','underwriter','claims_officer','finance_officer','admin')),
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('auto','home','health','travel','life','business')),
  description TEXT NOT NULL,
  base_rate_bps INTEGER NOT NULL CHECK (base_rate_bps >= 0),
  min_sum_insured_cents INTEGER NOT NULL CHECK (min_sum_insured_cents > 0),
  max_sum_insured_cents INTEGER NOT NULL CHECK (max_sum_insured_cents >= min_sum_insured_cents),
  term_months INTEGER NOT NULL DEFAULT 12 CHECK (term_months > 0),
  waiting_period_days INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  rule_version TEXT NOT NULL DEFAULT 'v1',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS coverage_options (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  coverage_type TEXT NOT NULL CHECK (coverage_type IN ('base','optional')),
  limit_cents INTEGER NOT NULL CHECK (limit_cents >= 0),
  deductible_cents INTEGER NOT NULL DEFAULT 0 CHECK (deductible_cents >= 0),
  premium_bps INTEGER NOT NULL DEFAULT 0 CHECK (premium_bps >= 0),
  is_optional INTEGER NOT NULL DEFAULT 1,
  UNIQUE (product_id, code)
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  quote_number TEXT NOT NULL UNIQUE,
  customer_id TEXT NOT NULL REFERENCES users(id),
  agent_id TEXT REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  sum_insured_cents INTEGER NOT NULL CHECK (sum_insured_cents > 0),
  term_months INTEGER NOT NULL,
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  base_premium_cents INTEGER NOT NULL,
  addon_premium_cents INTEGER NOT NULL DEFAULT 0,
  taxes_cents INTEGER NOT NULL DEFAULT 0,
  total_premium_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'quoted' CHECK (status IN ('draft','quoted','accepted','declined','expired')),
  underwriting_status TEXT NOT NULL DEFAULT 'pending' CHECK (underwriting_status IN ('pending','referred','approved','declined')),
  risk_score INTEGER NOT NULL DEFAULT 50,
  rule_version TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS quote_coverages (
  id TEXT PRIMARY KEY,
  quote_id TEXT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  coverage_id TEXT NOT NULL REFERENCES coverage_options(id),
  limit_cents INTEGER NOT NULL,
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  premium_cents INTEGER NOT NULL DEFAULT 0,
  UNIQUE (quote_id, coverage_id)
);

CREATE TABLE IF NOT EXISTS policies (
  id TEXT PRIMARY KEY,
  policy_number TEXT NOT NULL UNIQUE,
  quote_id TEXT UNIQUE REFERENCES quotes(id),
  customer_id TEXT NOT NULL REFERENCES users(id),
  agent_id TEXT REFERENCES users(id),
  product_id TEXT NOT NULL REFERENCES products(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending','active','lapsed','cancelled','expired')),
  effective_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  sum_insured_cents INTEGER NOT NULL,
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  annual_premium_cents INTEGER NOT NULL,
  rule_version TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS policy_coverages (
  id TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  coverage_id TEXT NOT NULL REFERENCES coverage_options(id),
  limit_cents INTEGER NOT NULL,
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  UNIQUE (policy_id, coverage_id)
);

CREATE TABLE IF NOT EXISTS insured_parties (
  id TEXT PRIMARY KEY,
  policy_id TEXT NOT NULL REFERENCES policies(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  relationship TEXT NOT NULL,
  date_of_birth TEXT,
  id_reference_masked TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS endorsements (
  id TEXT PRIMARY KEY,
  endorsement_number TEXT NOT NULL UNIQUE,
  policy_id TEXT NOT NULL REFERENCES policies(id),
  requested_by TEXT NOT NULL REFERENCES users(id),
  type TEXT NOT NULL CHECK (type IN ('add_insured','remove_insured','change_coverage','change_address','change_vehicle')),
  effective_date TEXT NOT NULL,
  premium_delta_cents INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  details_json TEXT NOT NULL DEFAULT '{}',
  reviewer_id TEXT REFERENCES users(id),
  decision_notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS renewals (
  id TEXT PRIMARY KEY,
  renewal_number TEXT NOT NULL UNIQUE,
  policy_id TEXT NOT NULL REFERENCES policies(id),
  status TEXT NOT NULL DEFAULT 'offered' CHECK (status IN ('offered','accepted','declined','expired')),
  new_premium_cents INTEGER NOT NULL,
  effective_date TEXT NOT NULL,
  expiry_date TEXT NOT NULL,
  quote_id TEXT REFERENCES quotes(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS claims (
  id TEXT PRIMARY KEY,
  claim_number TEXT NOT NULL UNIQUE,
  policy_id TEXT NOT NULL REFERENCES policies(id),
  claimant_id TEXT NOT NULL REFERENCES users(id),
  incident_date TEXT NOT NULL,
  reported_date TEXT NOT NULL,
  claim_type TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_claimed_cents INTEGER NOT NULL CHECK (amount_claimed_cents > 0),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','incomplete','under_review','approved','rejected','appealed','settled','closed','withdrawn')),
  deductible_cents INTEGER NOT NULL DEFAULT 0,
  approved_amount_cents INTEGER,
  assigned_officer_id TEXT REFERENCES users(id),
  completeness_json TEXT NOT NULL DEFAULT '{}',
  decision_by TEXT REFERENCES users(id),
  decision_at TEXT,
  decision_notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  idempotency_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_idempotency ON claims(claimant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS claim_documents (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  uploaded_by TEXT NOT NULL REFERENCES users(id),
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL CHECK (size_bytes >= 0),
  sha256 TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'evidence',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  verified_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS claim_assessments (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id),
  officer_id TEXT NOT NULL REFERENCES users(id),
  findings TEXT NOT NULL,
  coverage_eligible INTEGER NOT NULL,
  exclusions_json TEXT NOT NULL DEFAULT '[]',
  recommended_amount_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS claim_status_history (
  id TEXT PRIMARY KEY,
  claim_id TEXT NOT NULL REFERENCES claims(id) ON DELETE CASCADE,
  from_status TEXT,
  to_status TEXT NOT NULL,
  actor_id TEXT REFERENCES users(id),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS appeals (
  id TEXT PRIMARY KEY,
  appeal_number TEXT NOT NULL UNIQUE,
  claim_id TEXT NOT NULL REFERENCES claims(id),
  submitted_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','upheld','overturned','rejected')),
  decision_notes TEXT,
  decided_by TEXT REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  decided_at TEXT
);

CREATE TABLE IF NOT EXISTS settlements (
  id TEXT PRIMARY KEY,
  settlement_number TEXT NOT NULL UNIQUE,
  claim_id TEXT NOT NULL UNIQUE REFERENCES claims(id),
  approved_by TEXT NOT NULL REFERENCES users(id),
  amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','reversed')),
  payment_reference TEXT UNIQUE,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  settlement_id TEXT NOT NULL REFERENCES settlements(id),
  provider TEXT NOT NULL DEFAULT 'sandbox-pay',
  provider_ref TEXT NOT NULL UNIQUE,
  amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('succeeded','failed','refunded')),
  signature_valid INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  ip_address TEXT,
  request_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TRIGGER IF NOT EXISTS audit_logs_no_update
BEFORE UPDATE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete
BEFORE DELETE ON audit_logs
BEGIN
  SELECT RAISE(ABORT, 'audit_logs is append-only');
END;

CREATE TABLE IF NOT EXISTS idempotency_keys (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS integration_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_type TEXT NOT NULL,
  external_id TEXT,
  status TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('processed','failed','retried')),
  attempts INTEGER NOT NULL DEFAULT 1,
  last_error TEXT,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('email','sms')),
  recipient TEXT NOT NULL,
  template TEXT NOT NULL,
  subject TEXT,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_quotes_customer ON quotes(customer_id);
CREATE INDEX IF NOT EXISTS idx_quotes_status ON quotes(status);
CREATE INDEX IF NOT EXISTS idx_policies_customer ON policies(customer_id);
CREATE INDEX IF NOT EXISTS idx_policies_status_expiry ON policies(status, expiry_date);
CREATE INDEX IF NOT EXISTS idx_claims_policy ON claims(policy_id);
CREATE INDEX IF NOT EXISTS idx_claims_status ON claims(status);
CREATE INDEX IF NOT EXISTS idx_claims_officer ON claims(assigned_officer_id);
CREATE INDEX IF NOT EXISTS idx_documents_claim ON claim_documents(claim_id);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_settlements_status ON settlements(status);
CREATE INDEX IF NOT EXISTS idx_history_claim ON claim_status_history(claim_id);
`;
