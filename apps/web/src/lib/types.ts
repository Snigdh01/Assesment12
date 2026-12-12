export type Role = "policyholder" | "agent" | "underwriter" | "claims_officer" | "finance_officer" | "admin";

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  phone?: string | null;
  status?: string;
  createdAt?: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  expiresAt: string;
}

export interface AuthResponse {
  user: User;
  tokens: Tokens;
}

export interface Coverage {
  id?: string;
  coverageId?: string;
  code: string;
  name: string;
  description: string;
  coverageType: "base" | "optional";
  limitCents: number;
  deductibleCents: number;
  premiumBps?: number;
  isOptional?: boolean;
  premiumCents?: number;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  description: string;
  baseRateBps: number;
  minSumInsuredCents: number;
  maxSumInsuredCents: number;
  termMonths: number;
  waitingPeriodDays: number;
  ruleVersion: string;
  active: boolean;
  coverages: Coverage[];
}

export interface Quote {
  id: string;
  quoteNumber: string;
  customerId: string;
  customerName: string;
  agentId: string | null;
  agentName: string | null;
  product: { id: string; code: string; name: string; category: string };
  sumInsuredCents: number;
  termMonths: number;
  deductibleCents: number;
  basePremiumCents: number;
  addonPremiumCents: number;
  taxesCents: number;
  totalPremiumCents: number;
  status: string;
  underwritingStatus: string;
  riskScore: number;
  ruleVersion: string;
  validUntil: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  ratingEngine?: string;
  policy: { id: string; policyNumber: string; status: string } | null;
  coverages: Coverage[];
}

export interface PolicySummary {
  id: string;
  policyNumber: string;
  quoteId: string;
  customerId: string;
  agentId: string | null;
  productId: string;
  status: string;
  effectiveDate: string;
  expiryDate: string;
  sumInsuredCents: number;
  deductibleCents: number;
  annualPremiumCents: number;
  ruleVersion: string;
  createdAt: string;
  updatedAt: string;
}

export interface Policy extends PolicySummary {
  customerName: string;
  customerEmail: string | null;
  agentName: string | null;
  product: { id: string; code: string; name: string; category: string; waitingPeriodDays: number };
  coverages: Coverage[];
  insuredParties: Array<{
    id: string;
    fullName: string;
    relationship: string;
    dateOfBirth: string | null;
    idReferenceMasked: string | null;
  }>;
  claimCounts: Record<string, number>;
  daysToExpiry: number;
}

export interface ClaimDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  status: string;
  sha256: string;
  createdAt: string;
}

export interface Claim {
  id: string;
  claimNumber: string;
  policyId: string;
  claimantId: string;
  claimantName: string;
  claimantEmail: string | null;
  assignedOfficerName: string | null;
  incidentDate: string;
  reportedDate: string;
  claimType: string;
  description: string;
  amountClaimedCents: number;
  status: string;
  deductibleCents: number;
  approvedAmountCents: number | null;
  completeness: {
    complete?: boolean;
    missing?: string[];
    checks?: Array<{ code: string; label: string; passed: boolean; detail: string }>;
  };
  decisionNotes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  policy: {
    id: string;
    policyNumber: string;
    status: string;
    effectiveDate: string;
    expiryDate: string;
    sumInsuredCents: number;
    deductibleCents: number;
  };
  product: { id: string; code: string; name: string; category: string };
  documents: ClaimDocument[];
  assessments: Array<{
    id: string;
    findings: string;
    coverageEligible: boolean;
    exclusions: string[];
    recommendedAmountCents: number;
    createdAt: string;
  }>;
  history: Array<{
    fromStatus: string | null;
    toStatus: string;
    notes: string | null;
    actorName: string | null;
    createdAt: string;
  }>;
  appeals: Array<{
    id: string;
    appealNumber: string;
    reason: string;
    status: string;
    decisionNotes: string | null;
    createdAt: string;
  }>;
  settlement: {
    id: string;
    settlementNumber: string;
    amountCents: number;
    status: string;
    paymentReference: string;
    paidAt: string | null;
    createdAt: string;
  } | null;
}

export interface Endorsement {
  id: string;
  endorsementNumber: string;
  policyId: string;
  type: string;
  effectiveDate: string;
  premiumDeltaCents: number;
  status: string;
  details: Record<string, unknown>;
  requesterName: string | null;
  decisionNotes: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface Renewal {
  id: string;
  renewalNumber: string;
  status: string;
  newPremiumCents: number;
  effectiveDate: string;
  expiryDate: string;
  createdAt: string;
  decidedAt: string | null;
}

export interface Appeal {
  id: string;
  appealNumber: string;
  claimId: string;
  claimNumber: string;
  submittedByName: string;
  reason: string;
  status: string;
  decisionNotes: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface Settlement {
  id: string;
  settlementNumber: string;
  claimId: string;
  claimNumber: string;
  policyNumber: string;
  amountCents: number;
  status: string;
  paymentReference: string;
  approvedByName: string;
  createdAt: string;
  paidAt: string | null;
}

export interface AuditEntry {
  id: string;
  actor_id: string | null;
  actor_name: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  before_json: string | null;
  after_json: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface Paginated<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ReportSummary {
  generatedAt: string;
  quotes: { total: number; byStatus: Record<string, number> };
  policies: { total: number; byStatus: Record<string, number>; writtenPremiumCents: number };
  claims: {
    total: number;
    byStatus: Record<string, number>;
    settledCount: number;
    approvedOutstandingCents: number;
    lossRatio: number;
  };
  settlements: { total: number; paidAmountCents: number; byStatus: Record<string, number> };
  customers: { total: number };
  acceptedPremiumCents: number;
}

export interface Analytics {
  source: string;
  totalClaims: number;
  totalClaimedCents?: number;
  totalApprovedCents?: number;
  approvalRate?: number;
  averageDecisionHours: number;
  p50DecisionHours?: number;
  p90DecisionHours?: number;
  byStatus?: Record<string, number>;
  byType: Array<{ type: string; count: number; claimedCents: number; approvedCents: number; approvalRate: number }>;
  anomalyIndicators: Array<{ claimId?: string; indicator: string; amountCents?: number; zScore?: number }>;
  generatedAt?: string;
  dataset?: { kind: string; count: number; seed: number };
}

export interface DashboardSummary {
  role: Role;
  activePolicies?: number;
  totalClaims?: number;
  openClaims?: number;
  renewalsDue?: Array<{ policyNumber: string; expiryDate: string }>;
  quotesAwaitingUnderwriting?: number;
  claimsByStatus?: Record<string, number>;
  claimsAwaitingReview?: number;
  approvedAwaitingSettlement?: number;
  appealsPending?: number;
}

export interface Customer {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  createdAt: string;
}

export interface StaffUser extends Customer {
  role: Role;
  status: string;
}
