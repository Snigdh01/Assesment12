import { config } from "../config.js";
import { badRequest } from "../lib/errors.js";

export interface RatingCoverage {
  code: string;
  name: string;
  premiumBps: number;
  limitCents: number;
  deductibleCents: number;
}

export interface RatingInput {
  productCode: string;
  baseRateBps: number;
  sumInsuredCents: number;
  termMonths: number;
  deductibleCents: number;
  coverages: RatingCoverage[];
  riskFactors?: {
    ageYears?: number;
    priorClaims?: number;
    claimFreeYears?: number;
  };
  ruleVersion: string;
}

export interface RatingResult {
  basePremiumCents: number;
  addonPremiumCents: number;
  deductibleDiscountCents: number;
  riskLoadingCents: number;
  taxesCents: number;
  totalPremiumCents: number;
  riskScore: number;
  ruleVersion: string;
  engine: "python" | "typescript-fallback";
  breakdown: Array<{ code: string; premiumCents: number }>;
}

const TAX_RATE = 0.18;

export function computeRiskScore(input: RatingInput): number {
  const age = input.riskFactors?.ageYears ?? 30;
  const claims = input.riskFactors?.priorClaims ?? 0;
  const claimFree = input.riskFactors?.claimFreeYears ?? 0;
  const raw = 30 + claims * 8 + Math.max(0, age - 30) * 0.4 - claimFree * 2;
  return Math.max(1, Math.min(99, Math.round(raw)));
}

/** Deterministic local implementation that mirrors the Python rule engine. */
export function localRating(input: RatingInput): RatingResult {
  if (!Number.isSafeInteger(input.sumInsuredCents) || input.sumInsuredCents <= 0) {
    throw badRequest("sumInsuredCents must be a positive integer");
  }
  const base = Math.round((input.sumInsuredCents * input.baseRateBps) / 10_000);
  const breakdown: Array<{ code: string; premiumCents: number }> = [];
  let addons = 0;
  for (const c of input.coverages) {
    const premium = Math.round((input.sumInsuredCents * c.premiumBps) / 10_000);
    breakdown.push({ code: c.code, premiumCents: premium });
    addons += premium;
  }
  let deductibleDiscount = 0;
  if (input.deductibleCents >= 1_000_000) deductibleDiscount = Math.round(base * 0.02);
  else if (input.deductibleCents >= 500_000) deductibleDiscount = Math.round(base * 0.01);

  const claims = input.riskFactors?.priorClaims ?? 0;
  const age = input.riskFactors?.ageYears ?? 30;
  const loadingRate = claims * 0.05 + (age > 60 ? 0.1 : 0);
  const riskLoading = Math.round((base - deductibleDiscount) * loadingRate);
  const net = base - deductibleDiscount + addons + riskLoading;
  const taxes = Math.round(net * TAX_RATE);
  return {
    basePremiumCents: base,
    addonPremiumCents: addons,
    deductibleDiscountCents: deductibleDiscount,
    riskLoadingCents: riskLoading,
    taxesCents: taxes,
    totalPremiumCents: net + taxes,
    riskScore: computeRiskScore(input),
    ruleVersion: input.ruleVersion,
    engine: "typescript-fallback",
    breakdown
  };
}

async function postWithTimeout(url: string, body: unknown, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-service-token": "internal-dev-token" },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Calls the FastAPI rating service. The service is an advisory calculator: PostgreSQL
 * remains the system of record and the API persists the returned rule version.
 * If the service is unavailable the API uses the versioned local fallback and marks
 * the result so callers can distinguish it (never silently pretending it was Python).
 */
export async function ratePremium(input: RatingInput): Promise<RatingResult> {
  const payload = {
    product_code: input.productCode,
    base_rate_bps: input.baseRateBps,
    sum_insured_cents: input.sumInsuredCents,
    term_months: input.termMonths,
    deductible_cents: input.deductibleCents,
    rule_version: input.ruleVersion,
    risk_factors: {
      age_years: input.riskFactors?.ageYears ?? 30,
      prior_claims: input.riskFactors?.priorClaims ?? 0,
      claim_free_years: input.riskFactors?.claimFreeYears ?? 0
    },
    coverages: input.coverages.map((c) => ({
      code: c.code,
      premium_bps: c.premiumBps,
      limit_cents: c.limitCents,
      deductible_cents: c.deductibleCents
    }))
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await postWithTimeout(`${config.pythonServiceUrl}/v1/rate`, payload, config.pythonServiceTimeoutMs);
      if (!res.ok) break;
      const data = (await res.json()) as {
        base_premium_cents: number;
        addon_premium_cents: number;
        deductible_discount_cents: number;
        risk_loading_cents: number;
        taxes_cents: number;
        total_premium_cents: number;
        risk_score: number;
        rule_version: string;
        breakdown: Array<{ code: string; premium_cents: number }>;
      };
      return {
        basePremiumCents: data.base_premium_cents,
        addonPremiumCents: data.addon_premium_cents,
        deductibleDiscountCents: data.deductible_discount_cents,
        riskLoadingCents: data.risk_loading_cents,
        taxesCents: data.taxes_cents,
        totalPremiumCents: data.total_premium_cents,
        riskScore: data.risk_score,
        ruleVersion: data.rule_version,
        engine: "python",
        breakdown: data.breakdown.map((b) => ({ code: b.code, premiumCents: b.premium_cents }))
      };
    } catch {
      if (attempt === 1) break;
    }
  }
  return localRating(input);
}
