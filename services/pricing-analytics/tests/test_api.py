from fastapi.testclient import TestClient

from main import app

client = TestClient(app)


def test_health_and_ready():
    assert client.get("/health").status_code == 200
    ready = client.get("/ready").json()
    assert ready["status"] == "ready"
    assert "rules-2026.1" in ready["rules"]


def test_rate_endpoint_matches_fixture():
    payload = {
        "product_code": "AUTO-SECURE",
        "base_rate_bps": 260,
        "sum_insured_cents": 80_000_000,
        "term_months": 12,
        "deductible_cents": 500_000,
        "rule_version": "rules-2026.1",
        "risk_factors": {"age_years": 34, "prior_claims": 0, "claim_free_years": 3},
        "coverages": [
            {"code": "ZERO-DEP", "premium_bps": 1800, "limit_cents": 50_000_000, "deductible_cents": 0},
            {"code": "ROADSIDE", "premium_bps": 600, "limit_cents": 500_000, "deductible_cents": 0},
        ],
    }
    response = client.post("/v1/rate", json=payload)
    assert response.status_code == 200
    body = response.json()
    assert body["total_premium_cents"] == 25_085_856
    assert body["rule_version"] == "rules-2026.1"


def test_rate_endpoint_validates_input():
    bad = client.post("/v1/rate", json={"product_code": "X", "base_rate_bps": 100, "sum_insured_cents": -1})
    assert bad.status_code == 422
    unsupported = client.post(
        "/v1/rate",
        json={
            "product_code": "AUTO",
            "base_rate_bps": 100,
            "sum_insured_cents": 1000,
            "rule_version": "rules-1900.1",
        },
    )
    assert unsupported.status_code == 422


def test_eligibility_endpoint():
    response = client.post(
        "/v1/eligibility",
        json={
            "effective_date": "2026-01-01",
            "expiry_date": "2026-12-31",
            "incident_date": "2026-01-10",
            "waiting_period_days": 30,
        },
    )
    assert response.status_code == 200
    assert response.json()["eligible"] is False


def test_claim_calculation_endpoint():
    response = client.post(
        "/v1/claims/calculate",
        json={
            "amount_claimed_cents": 4_500_000,
            "coverage_limit_cents": 50_000_000,
            "deductible_cents": 500_000,
        },
    )
    assert response.status_code == 200
    assert response.json()["payable_cents"] == 4_000_000


def test_analytics_endpoints():
    claims = client.get("/v1/analytics/claims?count=120&seed=9")
    assert claims.status_code == 200
    body = claims.json()
    assert body["totalClaims"] == 120
    assert body["dataset"]["kind"] == "synthetic"

    risk = client.get("/v1/analytics/risk?count=120&seed=9")
    assert risk.status_code == 200
    assert risk.json()["advisoryOnly"] is True

    invalid = client.get("/v1/analytics/claims?count=1")
    assert invalid.status_code == 422


def test_metrics_and_rules():
    assert client.get("/metrics").status_code == 200
    rules = client.get("/v1/rules").json()
    assert rules["activeRuleVersion"] == "rules-2026.1"
