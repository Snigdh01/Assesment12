"""Versioned, deterministic insurance rating rules.

All money is handled as integer paise internally using Decimal arithmetic.
The rule version is explicit and returned with every calculation so that stored
quotes can be reconstructed and audited.
"""
from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal, ROUND_HALF_UP
from typing import Iterable

SUPPORTED_RULE_VERSIONS = ("rules-2026.1",)
TAX_RATE = Decimal("0.18")


class RuleError(ValueError):
    """Raised when a caller references an unknown rule version or invalid input."""


def q(value: Decimal) -> int:
    return int(value.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


@dataclass(frozen=True)
class CoverageInput:
    code: str
    premium_bps: int
    limit_cents: int
    deductible_cents: int = 0


@dataclass(frozen=True)
class RatingInput:
    product_code: str
    base_rate_bps: int
    sum_insured_cents: int
    term_months: int
    deductible_cents: int
    rule_version: str
    coverages: tuple[CoverageInput, ...]
    age_years: int = 30
    prior_claims: int = 0
    claim_free_years: int = 0


def risk_score(age_years: int, prior_claims: int, claim_free_years: int) -> int:
    raw = Decimal(30) + Decimal(prior_claims) * 8 + max(0, age_years - 30) * Decimal("0.4") - claim_free_years * 2
    return max(1, min(99, int(raw.quantize(Decimal("1"), rounding=ROUND_HALF_UP))))


def rate(inp: RatingInput) -> dict:
    if inp.rule_version not in SUPPORTED_RULE_VERSIONS:
        raise RuleError(f"Unsupported rule version: {inp.rule_version}")
    if inp.sum_insured_cents <= 0:
        raise RuleError("sum_insured_cents must be positive")
    if inp.base_rate_bps < 0 or inp.base_rate_bps > 10_000:
        raise RuleError("base_rate_bps must be between 0 and 10000")
    if inp.term_months <= 0:
        raise RuleError("term_months must be positive")

    sum_insured = Decimal(inp.sum_insured_cents)
    base = Decimal(inp.base_rate_bps) / Decimal(10_000) * sum_insured
    base_premium = q(base)

    breakdown: list[dict] = []
    addon_total = Decimal(0)
    for coverage in inp.coverages:
        premium = Decimal(coverage.premium_bps) / Decimal(10_000) * sum_insured
        addon_total += premium
        breakdown.append({"code": coverage.code, "premium_cents": q(premium)})
    addon_premium = q(addon_total)

    if inp.deductible_cents >= 1_000_000:
        deductible_discount = q(base * Decimal("0.02"))
    elif inp.deductible_cents >= 500_000:
        deductible_discount = q(base * Decimal("0.01"))
    else:
        deductible_discount = 0

    loading_rate = Decimal(inp.prior_claims) * Decimal("0.05")
    if inp.age_years > 60:
        loading_rate += Decimal("0.10")
    risk_loading = q((base - Decimal(deductible_discount)) * loading_rate)

    net = base - Decimal(deductible_discount) + addon_total + Decimal(risk_loading)
    taxes = q(net * TAX_RATE)
    total = q(net) + taxes

    return {
        "base_premium_cents": base_premium,
        "addon_premium_cents": addon_premium,
        "deductible_discount_cents": deductible_discount,
        "risk_loading_cents": risk_loading,
        "taxes_cents": taxes,
        "total_premium_cents": total,
        "risk_score": risk_score(inp.age_years, inp.prior_claims, inp.claim_free_years),
        "rule_version": inp.rule_version,
        "currency": "INR",
        "breakdown": breakdown,
    }


def calculate_claim(
    amount_claimed_cents: int,
    coverage_limit_cents: int,
    deductible_cents: int,
    already_paid_cents: int = 0,
    depreciation_percent: Decimal = Decimal(0),
) -> dict:
    """Compute an advisory payable amount. Never returns a negative payout."""
    if amount_claimed_cents <= 0:
        raise RuleError("amount_claimed_cents must be positive")
    if coverage_limit_cents < 0 or deductible_cents < 0 or already_paid_cents < 0:
        raise RuleError("limits and deductibles cannot be negative")
    if not (Decimal(0) <= depreciation_percent <= Decimal(100)):
        raise RuleError("depreciation_percent must be between 0 and 100")

    depreciated = Decimal(amount_claimed_cents) * (Decimal(1) - depreciation_percent / Decimal(100))
    eligible = min(q(depreciated), coverage_limit_cents)
    remaining_limit = max(0, coverage_limit_cents - already_paid_cents)
    payable = max(0, min(eligible, remaining_limit) - deductible_cents)
    return {
        "amount_claimed_cents": amount_claimed_cents,
        "eligible_amount_cents": eligible,
        "deductible_cents": deductible_cents,
        "already_paid_cents": already_paid_cents,
        "payable_cents": payable,
        "within_limit": amount_claimed_cents <= coverage_limit_cents,
        "currency": "INR",
    }


def date_eligibility(effective_date: str, expiry_date: str, incident_date: str, waiting_period_days: int) -> dict:
    from datetime import date

    try:
        effective = date.fromisoformat(effective_date)
        expiry = date.fromisoformat(expiry_date)
        incident = date.fromisoformat(incident_date)
    except ValueError as exc:
        raise RuleError("Dates must use YYYY-MM-DD") from exc
    if expiry < effective:
        raise RuleError("expiry_date cannot precede effective_date")
    if waiting_period_days < 0:
        raise RuleError("waiting_period_days cannot be negative")

    checks = {
        "policyPeriod": effective <= incident <= expiry,
        "waitingPeriod": (incident - effective).days >= waiting_period_days,
        "notFutureDated": incident <= date.today(),
    }
    return {
        "eligible": all(checks.values()),
        "checks": checks,
        "daysSinceEffective": (incident - effective).days,
        "waitingPeriodEndsOn": (effective.fromordinal(effective.toordinal() + waiting_period_days)).isoformat(),
    }
