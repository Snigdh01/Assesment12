from decimal import Decimal

import pytest

from rating import (
    CoverageInput,
    RatingInput,
    RuleError,
    calculate_claim,
    date_eligibility,
    rate,
    risk_score,
)


def auto_input(**overrides):
    defaults = dict(
        product_code="AUTO-SECURE",
        base_rate_bps=260,
        sum_insured_cents=80_000_000,
        term_months=12,
        deductible_cents=500_000,
        rule_version="rules-2026.1",
        coverages=(
            CoverageInput(code="ZERO-DEP", premium_bps=1800, limit_cents=50_000_000),
            CoverageInput(code="ROADSIDE", premium_bps=600, limit_cents=500_000),
        ),
        age_years=34,
        prior_claims=0,
        claim_free_years=3,
    )
    defaults.update(overrides)
    return RatingInput(**defaults)


def test_premium_matches_shared_rule_fixture():
    result = rate(auto_input())
    assert result["base_premium_cents"] == 2_080_000
    assert result["addon_premium_cents"] == 19_200_000
    assert result["deductible_discount_cents"] == 20_800
    assert result["risk_loading_cents"] == 0
    assert result["taxes_cents"] == 3_826_656
    assert result["total_premium_cents"] == 25_085_856
    assert result["risk_score"] == 26
    assert result["rule_version"] == "rules-2026.1"
    assert [b["code"] for b in result["breakdown"]] == ["ZERO-DEP", "ROADSIDE"]


def test_high_deductible_and_risk_loading():
    result = rate(auto_input(deductible_cents=1_000_000, age_years=70, prior_claims=2))
    assert result["deductible_discount_cents"] == 41_600
    net_before_loading = 2_080_000 - 41_600
    assert result["risk_loading_cents"] == round(net_before_loading * 0.20)
    assert result["risk_score"] == risk_score(70, 2, 3)


def test_unsupported_rule_version_is_rejected():
    with pytest.raises(RuleError, match="Unsupported rule version"):
        rate(auto_input(rule_version="rules-1999.9"))


def test_invalid_sum_insured_is_rejected():
    with pytest.raises(RuleError, match="sum_insured_cents"):
        rate(auto_input(sum_insured_cents=0))


def test_decimal_rounding_is_consistent():
    result = rate(
        auto_input(
            sum_insured_cents=12_345_679,
            base_rate_bps=333,
            deductible_cents=0,
            coverages=(CoverageInput(code="X", premium_bps=777, limit_cents=10_000_000),),
        )
    )
    assert isinstance(result["total_premium_cents"], int)
    assert result["total_premium_cents"] > result["base_premium_cents"]


def test_claim_calculation_applies_deductible_and_caps_at_limit():
    result = calculate_claim(
        amount_claimed_cents=4_500_000, coverage_limit_cents=50_000_000, deductible_cents=500_000
    )
    assert result["payable_cents"] == 4_000_000
    assert result["within_limit"] is True


def test_claim_calculation_never_returns_negative():
    result = calculate_claim(
        amount_claimed_cents=4_500_000,
        coverage_limit_cents=50_000_000,
        deductible_cents=500_000,
        already_paid_cents=49_800_000,
    )
    assert result["payable_cents"] == 0


def test_claim_depreciation_and_limit_boundary():
    result = calculate_claim(
        amount_claimed_cents=10_000_000,
        coverage_limit_cents=8_000_000,
        deductible_cents=0,
        depreciation_percent=Decimal("10"),
    )
    assert result["eligible_amount_cents"] == 8_000_000
    assert result["payable_cents"] == 8_000_000


def test_date_eligibility_waiting_period():
    blocked = date_eligibility("2026-01-01", "2026-12-31", "2026-01-15", 30)
    assert blocked["eligible"] is False
    assert blocked["checks"]["waitingPeriod"] is False
    allowed = date_eligibility("2026-01-01", "2026-12-31", "2026-02-15", 30)
    assert allowed["eligible"] is True


def test_date_eligibility_outside_policy_period():
    result = date_eligibility("2026-01-01", "2026-12-31", "2027-01-02", 0)
    assert result["checks"]["policyPeriod"] is False


def test_date_eligibility_rejects_bad_dates():
    with pytest.raises(RuleError):
        date_eligibility("01-01-2026", "2026-12-31", "2026-02-01", 0)
