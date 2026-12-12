"""InsureCore pricing, eligibility and claims analytics service (FastAPI).

This service is deliberately bounded:
  * premium / deductible / claim payout calculations (Decimal, versioned rules)
  * date eligibility checks
  * advisory claims analytics over synthetic data

It does not own insurance records and does not make automated underwriting or
claim decisions. PostgreSQL via the Express API is the system of record.
"""
from __future__ import annotations

import os
import time
from decimal import Decimal

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

from analytics import analyse_claims, generate_synthetic_claims, risk_report
from rating import (
    SUPPORTED_RULE_VERSIONS,
    CoverageInput,
    RatingInput,
    RuleError,
    calculate_claim,
    date_eligibility,
    rate,
)

SERVICE_TOKEN = os.getenv("INTERNAL_SERVICE_TOKEN", "internal-dev-token")
ENFORCE_TOKEN = os.getenv("ENFORCE_SERVICE_TOKEN", "false").lower() == "true"
STARTED_AT = time.time()

app = FastAPI(
    title="InsureCore Pricing & Analytics Service",
    version="1.0.0",
    description=(
        "Versioned premium, eligibility and claims analytics service. "
        "Advisory only; no automated claim or underwriting decisions."
    ),
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://localhost:4000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

metrics = {"requests": 0, "errors": 0}
activity: list[dict] = []


@app.middleware("http")
async def observe(request: Request, call_next):
    metrics["requests"] += 1
    started = time.perf_counter()
    response = await call_next(request)
    if response.status_code >= 500:
        metrics["errors"] += 1
    activity.append(
        {
            "path": request.url.path,
            "status": response.status_code,
            "durationMs": round((time.perf_counter() - started) * 1000, 2),
            "requestId": request.headers.get("x-request-id"),
        }
    )
    if len(activity) > 200:
        del activity[:-200]
    return response


def require_token(x_service_token: str | None) -> None:
    if ENFORCE_TOKEN and x_service_token != SERVICE_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid service token")


class RiskFactors(BaseModel):
    age_years: int = Field(default=30, ge=0, le=120)
    prior_claims: int = Field(default=0, ge=0, le=20)
    claim_free_years: int = Field(default=0, ge=0, le=50)


class CoverageModel(BaseModel):
    code: str = Field(min_length=2, max_length=40)
    premium_bps: int = Field(ge=0, le=10_000)
    limit_cents: int = Field(ge=0)
    deductible_cents: int = Field(default=0, ge=0)


class RateRequest(BaseModel):
    product_code: str = Field(min_length=2, max_length=40)
    base_rate_bps: int = Field(ge=0, le=10_000)
    sum_insured_cents: int = Field(gt=0)
    term_months: int = Field(default=12, gt=0, le=120)
    deductible_cents: int = Field(default=0, ge=0)
    rule_version: str = "rules-2026.1"
    risk_factors: RiskFactors = RiskFactors()
    coverages: list[CoverageModel] = Field(default_factory=list, max_length=20)

    @field_validator("rule_version")
    @classmethod
    def supported_rule(cls, value: str) -> str:
        if value not in SUPPORTED_RULE_VERSIONS:
            raise ValueError(f"Unsupported rule version. Supported: {', '.join(SUPPORTED_RULE_VERSIONS)}")
        return value


class EligibilityRequest(BaseModel):
    effective_date: str
    expiry_date: str
    incident_date: str
    waiting_period_days: int = Field(default=0, ge=0, le=365)


class ClaimCalculationRequest(BaseModel):
    amount_claimed_cents: int = Field(gt=0)
    coverage_limit_cents: int = Field(ge=0)
    deductible_cents: int = Field(default=0, ge=0)
    already_paid_cents: int = Field(default=0, ge=0)
    depreciation_percent: Decimal = Field(default=Decimal(0), ge=0, le=100)


@app.get("/health")
def health():
    return {
        "status": "ok",
        "service": "insurecore-pricing-analytics",
        "version": "1.0.0",
        "uptimeSeconds": round(time.time() - STARTED_AT, 1),
    }


@app.get("/ready")
def ready():
    return {"status": "ready", "service": "insurecore-pricing-analytics", "rules": list(SUPPORTED_RULE_VERSIONS)}


@app.get("/metrics")
def service_metrics():
    return {**metrics, "uptimeSeconds": round(time.time() - STARTED_AT, 1), "recentRequests": activity[-20:]}


@app.get("/v1/rules")
def rules(x_service_token: str | None = Header(default=None)):
    require_token(x_service_token)
    return {
        "supportedRuleVersions": list(SUPPORTED_RULE_VERSIONS),
        "activeRuleVersion": SUPPORTED_RULE_VERSIONS[-1],
        "taxRate": 0.18,
        "currency": "INR",
        "note": "Rule versions are immutable; changes require a new version and reviewed migration.",
    }


@app.post("/v1/rate")
def rate_endpoint(payload: RateRequest, x_service_token: str | None = Header(default=None)):
    require_token(x_service_token)
    try:
        result = rate(
            RatingInput(
                product_code=payload.product_code,
                base_rate_bps=payload.base_rate_bps,
                sum_insured_cents=payload.sum_insured_cents,
                term_months=payload.term_months,
                deductible_cents=payload.deductible_cents,
                rule_version=payload.rule_version,
                coverages=tuple(
                    CoverageInput(
                        code=c.code,
                        premium_bps=c.premium_bps,
                        limit_cents=c.limit_cents,
                        deductible_cents=c.deductible_cents,
                    )
                    for c in payload.coverages
                ),
                age_years=payload.risk_factors.age_years,
                prior_claims=payload.risk_factors.prior_claims,
                claim_free_years=payload.risk_factors.claim_free_years,
            )
        )
    except RuleError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return result


@app.post("/v1/eligibility")
def eligibility_endpoint(payload: EligibilityRequest, x_service_token: str | None = Header(default=None)):
    require_token(x_service_token)
    try:
        return date_eligibility(
            payload.effective_date, payload.expiry_date, payload.incident_date, payload.waiting_period_days
        )
    except RuleError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/v1/claims/calculate")
def claim_calculation_endpoint(
    payload: ClaimCalculationRequest, x_service_token: str | None = Header(default=None)
):
    require_token(x_service_token)
    try:
        return calculate_claim(
            amount_claimed_cents=payload.amount_claimed_cents,
            coverage_limit_cents=payload.coverage_limit_cents,
            deductible_cents=payload.deductible_cents,
            already_paid_cents=payload.already_paid_cents,
            depreciation_percent=payload.depreciation_percent,
        )
    except RuleError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/v1/analytics/claims")
def claims_analytics(
    count: int = 400,
    seed: int = 42,
    x_service_token: str | None = Header(default=None),
):
    require_token(x_service_token)
    if not (10 <= count <= 5000):
        raise HTTPException(status_code=422, detail="count must be between 10 and 5000")
    claims = generate_synthetic_claims(count=count, seed=seed)
    result = analyse_claims(claims)
    result["generatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    result["dataset"] = {"kind": "synthetic", "count": count, "seed": seed}
    return result


@app.get("/v1/analytics/risk")
def risk_analytics(
    count: int = 400,
    seed: int = 42,
    x_service_token: str | None = Header(default=None),
):
    require_token(x_service_token)
    if not (10 <= count <= 5000):
        raise HTTPException(status_code=422, detail="count must be between 10 and 5000")
    claims = generate_synthetic_claims(count=count, seed=seed)
    return {**risk_report(claims), "dataset": {"kind": "synthetic", "count": count, "seed": seed}}
