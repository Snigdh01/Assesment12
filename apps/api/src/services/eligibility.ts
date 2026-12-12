import type { CoverageRow, PolicyRow, ProductRow } from "../db/models.js";
import { daysBetween } from "../lib/dates.js";

export interface EligibilityCheck {
  code: string;
  passed: boolean;
  detail: string;
}

export interface EligibilityResult {
  eligible: boolean;
  checks: EligibilityCheck[];
  coverageLimitCents: number;
  deductibleCents: number;
  waitingPeriodEndsOn: string;
  exclusions: string[];
}

interface EligibilityInput {
  policy: PolicyRow;
  product: ProductRow;
  coverages: Array<CoverageRow & { selected_limit_cents?: number; selected_deductible_cents?: number }>;
  incidentDate: string;
  claimType: string;
  amountClaimedCents: number;
  coverageCode?: string;
}

function matchesClaimType(claimType: string, coverageCode: string): boolean {
  const type = claimType.toLowerCase();
  const code = coverageCode.toLowerCase();
  const map: Record<string, string[]> = {
    hospitalisation: ["hospital"],
    hospitalization: ["hospital"],
    day_care: ["hospital"],
    accident: ["own-damage", "building", "hospital", "medical"],
    theft: ["theft", "contents", "own-damage"],
    flood: ["flood", "building"],
    baggage: ["baggage"],
    trip_cancellation: ["trip-cancel"],
    critical_illness: ["critical"],
    outpatient: ["opd"],
    maternity: ["maternity"]
  };
  if (code.includes(type.replace(/_/g, "-"))) return true;
  return (map[type] ?? []).some((token) => code.includes(token));
}

export function evaluateEligibility(input: EligibilityInput): EligibilityResult {
  const { policy, product, coverages, incidentDate, claimType, amountClaimedCents } = input;
  const checks: EligibilityCheck[] = [];
  const exclusions = [
    "War, nuclear risk and radioactive contamination",
    "Intentional self-inflicted injury or wilful damage",
    "Fraudulent or fabricated documentation"
  ];

  const withinPeriod = incidentDate >= policy.effective_date && incidentDate <= policy.expiry_date;
  checks.push({
    code: "POLICY_PERIOD",
    passed: withinPeriod,
    detail: withinPeriod
      ? `Incident date falls within ${policy.effective_date} to ${policy.expiry_date}`
      : `Incident date ${incidentDate} is outside the policy period ${policy.effective_date} to ${policy.expiry_date}`
  });

  const cancellable = policy.status === "active" || policy.status === "expired";
  checks.push({
    code: "POLICY_STATUS",
    passed: cancellable,
    detail: `Policy status is ${policy.status}`
  });

  const elapsed = daysBetween(policy.effective_date, incidentDate);
  const waitingOk = elapsed >= product.waiting_period_days;
  const waitingEnds = new Date(Date.parse(policy.effective_date + "T00:00:00Z") + product.waiting_period_days * 86_400_000)
    .toISOString()
    .slice(0, 10);
  checks.push({
    code: "WAITING_PERIOD",
    passed: waitingOk,
    detail: waitingOk
      ? `Waiting period of ${product.waiting_period_days} day(s) satisfied`
      : `Waiting period ends on ${waitingEnds}; incident occurred on day ${elapsed}`
  });

  const selected = input.coverageCode
    ? coverages.find((c) => c.code === input.coverageCode)
    : coverages.find((c) => matchesClaimType(claimType, c.code));
  const coverageOk = Boolean(selected);
  checks.push({
    code: "COVERAGE_MATCH",
    passed: coverageOk,
    detail: selected
      ? `Claim type '${claimType}' maps to coverage '${selected.name}'`
      : `No active coverage on this policy matches claim type '${claimType}'`
  });

  const coverageLimit = selected?.selected_limit_cents ?? selected?.limit_cents ?? 0;
  const deductible = selected?.selected_deductible_cents ?? selected?.deductible_cents ?? policy.deductible_cents;
  const withinLimit = amountClaimedCents > 0 && amountClaimedCents <= coverageLimit;
  checks.push({
    code: "COVERAGE_LIMIT",
    passed: withinLimit,
    detail: `Claimed ${amountClaimedCents} paise against coverage limit ${coverageLimit} paise`
  });

  // Simple versioned exclusion rule: pre-existing health conditions are excluded during
  // the first 12 months. Callers pass a claim type; this stays deterministic and testable.
  if (product.category === "health" && elapsed < 365) {
    exclusions.push("Pre-existing conditions during the first 12 months");
  }

  return {
    eligible: checks.every((c) => c.passed),
    checks,
    coverageLimitCents: coverageLimit,
    deductibleCents: deductible,
    waitingPeriodEndsOn: waitingEnds,
    exclusions
  };
}
