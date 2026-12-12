"""Small correctness/performance benchmark for the rating engine.

Run: python benchmark.py
"""
import time

from rating import CoverageInput, RatingInput, rate


def main(iterations: int = 5000) -> None:
    inp = RatingInput(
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
    start = time.perf_counter()
    result = None
    for _ in range(iterations):
        result = rate(inp)
    elapsed = time.perf_counter() - start
    assert result is not None
    assert result["total_premium_cents"] == 25_085_856
    print(f"{iterations} ratings in {elapsed:.3f}s ({iterations / elapsed:,.0f} ratings/sec)")
    print(f"total_premium_cents={result['total_premium_cents']} rule={result['rule_version']} deterministic=OK")


if __name__ == "__main__":
    main()
