from analytics import analyse_claims, generate_synthetic_claims, risk_report


def test_synthetic_dataset_is_deterministic():
    a = generate_synthetic_claims(120, seed=7)
    b = generate_synthetic_claims(120, seed=7)
    assert a == b
    assert len(a) == 120
    assert {c["claim_type"] for c in a}


def test_analytics_aggregates_and_percentiles():
    claims = generate_synthetic_claims(400, seed=42)
    result = analyse_claims(claims)
    assert result["totalClaims"] == 400
    assert sum(result["byStatus"].values()) == 400
    assert result["p50DecisionHours"] <= result["p90DecisionHours"]
    assert result["averageDecisionHours"] >= 0
    assert 0 <= result["approvalRate"] <= 100
    assert result["note"].startswith("Advisory analytics only")


def test_anomaly_indicators_have_expected_shape():
    result = analyse_claims(generate_synthetic_claims(400, seed=42))
    assert isinstance(result["anomalyIndicators"], list)
    for indicator in result["anomalyIndicators"]:
        assert indicator["claimId"].startswith("SYN-")
        assert "indicator" in indicator


def test_empty_dataset_is_safe():
    result = analyse_claims([])
    assert result["totalClaims"] == 0
    assert result["byType"] == []
    assert result["anomalyIndicators"] == []


def test_risk_report_bands_sum_to_total():
    claims = generate_synthetic_claims(200, seed=3)
    report = risk_report(claims)
    assert sum(report["bands"].values()) == 200
    assert report["advisoryOnly"] is True
    assert round(sum(report["bandPercentages"].values()), 1) == 100.0
