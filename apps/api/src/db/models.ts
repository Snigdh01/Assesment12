export interface ProductRow {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  base_rate_bps: number;
  min_sum_insured_cents: number;
  max_sum_insured_cents: number;
  term_months: number;
  waiting_period_days: number;
  active: number;
  rule_version: string;
  created_at: string;
}

export interface CoverageRow {
  id: string;
  product_id: string;
  code: string;
  name: string;
  description: string;
  coverage_type: "base" | "optional";
  limit_cents: number;
  deductible_cents: number;
  premium_bps: number;
  is_optional: number;
}

export interface QuoteRow {
  id: string;
  quote_number: string;
  customer_id: string;
  agent_id: string | null;
  product_id: string;
  sum_insured_cents: number;
  term_months: number;
  deductible_cents: number;
  base_premium_cents: number;
  addon_premium_cents: number;
  taxes_cents: number;
  total_premium_cents: number;
  status: string;
  underwriting_status: string;
  risk_score: number;
  rule_version: string;
  valid_until: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PolicyRow {
  id: string;
  policy_number: string;
  quote_id: string | null;
  customer_id: string;
  agent_id: string | null;
  product_id: string;
  status: "pending" | "active" | "lapsed" | "cancelled" | "expired";
  effective_date: string;
  expiry_date: string;
  sum_insured_cents: number;
  deductible_cents: number;
  annual_premium_cents: number;
  rule_version: string;
  created_at: string;
  updated_at: string;
}

export interface ClaimRow {
  id: string;
  claim_number: string;
  policy_id: string;
  claimant_id: string;
  incident_date: string;
  reported_date: string;
  claim_type: string;
  description: string;
  amount_claimed_cents: number;
  status:
    | "submitted"
    | "incomplete"
    | "under_review"
    | "approved"
    | "rejected"
    | "appealed"
    | "settled"
    | "closed"
    | "withdrawn";
  deductible_cents: number;
  approved_amount_cents: number | null;
  assigned_officer_id: string | null;
  completeness_json: string;
  decision_by: string | null;
  decision_at: string | null;
  decision_notes: string | null;
  version: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentRow {
  id: string;
  claim_id: string;
  uploaded_by: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  storage_key: string;
  category: string;
  status: string;
  verified_by: string | null;
  created_at: string;
}

export interface SettlementRow {
  id: string;
  settlement_number: string;
  claim_id: string;
  approved_by: string;
  amount_cents: number;
  status: string;
  payment_reference: string | null;
  idempotency_key: string;
  created_at: string;
  paid_at: string | null;
}
