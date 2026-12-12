"""Synthetic claims analytics.

The analytics service is advisory only. It never approves, declines or prices a
live claim; PostgreSQL (owned by the Express API) remains the system of record.
"""
from __future__ import annotations

import random
import statistics
from datetime import datetime, timedelta, timezone
from decimal import Decimal

CLAIM_TYPES = [
    ("hospitalisation", 38, 8_500_000),
    ("accident", 26, 4_200_000),
    ("theft", 12, 3_100_000),
    ("flood", 8, 6_400_000),
    ("baggage", 7, 900_000),
    ("trip_cancellation", 5, 1_800_000),
    ("critical_illness", 4, 12_000_000),
]
STATUSES = ["submitted", "under_review", "approved", "rejected", "settled", "appealed"]


def generate_synthetic_claims(count: int = 400, seed: int = 42) -> list[dict]:
    """Deterministic synthetic dataset used for dashboards, demos and tests."""
    rng = random.Random(seed)
    now = datetime(2026, 12, 1, tzinfo=timezone.utc)
    claims: list[dict] = []
    for i in range(count):
        claim_type, weight, base_amount = rng.choices(CLAIM_TYPES, weights=[c[1] for c in CLAIM_TYPES], k=1)[0]
        status = rng.choices(STATUSES, weights=[12, 22, 18, 14, 28, 6], k=1)[0]
        created = now - timedelta(days=rng.randint(0, 180), hours=rng.randint(0, 23))
        decision_hours = None
        approved = 0
        if status in ("approved", "settled", "rejected", "appealed"):
            decision_hours = round(rng.lognormvariate(3.2, 0.8), 2)
            if status in ("approved", "settled"):
                ratio = rng.uniform(0.55, 0.98)
                approved = int(base_amount * ratio)
        amount = int(base_amount * rng.uniform(0.45, 1.8))
        claims.append(
            {
                "claim_id": f"SYN-{i + 1:05d}",
                "claim_type": claim_type,
                "status": status,
                "amount_claimed_cents": amount,
                "approved_amount_cents": approved,
                "created_at": created.isoformat(),
                "decision_hours": decision_hours,
                "policy_age_days": rng.randint(1, 900),
                "customer_prior_claims": rng.randint(0, 5),
            }
        )
    return claims


def _percentile(values: list[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, int(round((pct / 100) * (len(ordered) - 1)))))
    return round(ordered[index], 2)


def analyse_claims(claims: list[dict]) -> dict:
    total = len(claims)
    if total == 0:
        return {
            "totalClaims": 0,
            "byStatus": {},
            "byType": [],
            "averageDecisionHours": 0,
            "p50DecisionHours": 0,
            "p90DecisionHours": 0,
            "anomalyIndicators": [],
            "riskIndicators": [],
        }

    by_status: dict[str, int] = {}
    by_type: dict[str, dict] = {}
    decision_hours: list[float] = []
    amounts: list[int] = []

    for c in claims:
        by_status[c["status"]] = by_status.get(c["status"], 0) + 1
        entry = by_type.setdefault(
            c["claim_type"],
            {"type": c["claim_type"], "count": 0, "claimedCents": 0, "approvedCents": 0},
        )
        entry["count"] += 1
        entry["claimedCents"] += c["amount_claimed_cents"]
        entry["approvedCents"] += c["approved_amount_cents"]
        amounts.append(c["amount_claimed_cents"])
        if c.get("decision_hours") is not None:
            decision_hours.append(float(c["decision_hours"]))

    for entry in by_type.values():
        entry["approvalRate"] = (
            round(entry["approvedCents"] / entry["claimedCents"] * 100, 2) if entry["claimedCents"] else 0
        )
        entry["averageClaimCents"] = round(entry["claimedCents"] / entry["count"])

    mean_amount = statistics.fmean(amounts)
    stdev_amount = statistics.pstdev(amounts) or 1

    anomalies: list[dict] = []
    for c in claims:
        z = (c["amount_claimed_cents"] - mean_amount) / stdev_amount
        if z > 2.2:
            anomalies.append(
                {
                    "claimId": c["claim_id"],
                    "indicator": "high_value_outlier",
                    "zScore": round(z, 2),
                    "amountCents": c["amount_claimed_cents"],
                }
            )
        if c.get("decision_hours") is not None and c["decision_hours"] < 2 and c["amount_claimed_cents"] > 5_000_000:
            anomalies.append(
                {
                    "claimId": c["claim_id"],
                    "indicator": "fast_high_value_decision",
                    "decisionHours": c["decision_hours"],
                    "amountCents": c["amount_claimed_cents"],
                }
            )
        if c.get("customer_prior_claims", 0) >= 4 and c["amount_claimed_cents"] > mean_amount:
            anomalies.append(
                {
                    "claimId": c["claim_id"],
                    "indicator": "repeat_claimant_high_value",
                    "priorClaims": c["customer_prior_claims"],
                    "amountCents": c["amount_claimed_cents"],
                }
            )

    total_claimed = sum(amounts)
    total_approved = sum(c["approved_amount_cents"] for c in claims)
    open_high_value = [
        c["claim_id"]
        for c in claims
        if c["status"] in ("submitted", "under_review") and c["amount_claimed_cents"] > mean_amount * 1.5
    ]

    return {
        "totalClaims": total,
        "byStatus": by_status,
        "byType": sorted(by_type.values(), key=lambda x: x["count"], reverse=True),
        "totalClaimedCents": total_claimed,
        "totalApprovedCents": total_approved,
        "approvalRate": round(total_approved / total_claimed * 100, 2) if total_claimed else 0,
        "averageClaimCents": round(mean_amount),
        "averageDecisionHours": round(statistics.fmean(decision_hours), 2) if decision_hours else 0,
        "p50DecisionHours": _percentile(decision_hours, 50),
        "p90DecisionHours": _percentile(decision_hours, 90),
        "decisionSampleSize": len(decision_hours),
        "anomalyIndicators": anomalies[:50],
        "riskIndicators": [
            {
                "indicator": "open_high_value_claims",
                "count": len(open_high_value),
                "claimIds": open_high_value[:20],
            },
            {
                "indicator": "repeat_claimant_share",
                "percent": round(
                    sum(1 for c in claims if c.get("customer_prior_claims", 0) >= 3) / total * 100, 2
                ),
            },
        ],
        "note": "Advisory analytics only; no automated underwriting or claim decisions are made.",
    }


def risk_report(claims: list[dict]) -> dict:
    """Aggregate risk bands from synthetic claim history (advisory only)."""
    bands = {"low": 0, "medium": 0, "high": 0}
    for c in claims:
        prior = c.get("customer_prior_claims", 0)
        bands["high" if prior >= 4 else "medium" if prior >= 2 else "low"] += 1
    total = max(1, len(claims))
    return {
        "bands": bands,
        "bandPercentages": {k: round(v / total * 100, 2) for k, v in bands.items()},
        "averagePolicyAgeDays": round(
            sum(c.get("policy_age_days", 0) for c in claims) / total, 1
        ),
        "advisoryOnly": True,
    }
