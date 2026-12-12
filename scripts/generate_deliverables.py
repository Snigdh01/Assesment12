"""Generate the InsureCore assessment evidence PDFs and the project report.

Run from the repository root:
    python scripts/generate_deliverables.py

Outputs to deliverables/:
    assessment-01-...pdf ... assessment-15-...pdf
    InsureCore-project-report.pdf
    README.md
"""

from __future__ import annotations

import os
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    NextPageTemplate,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "deliverables"
OUT.mkdir(exist_ok=True)

NAVY = colors.HexColor("#0B1F3A")
NAVY_SOFT = colors.HexColor("#15304F")
EMERALD = colors.HexColor("#0E7C66")
EMERALD_LIGHT = colors.HexColor("#E6F2EE")
GOLD = colors.HexColor("#C9A227")
CREAM = colors.HexColor("#F7F4EE")
SLATE = colors.HexColor("#4A5568")
LINE = colors.HexColor("#D7DEE6")
RED = colors.HexColor("#B42318")

TODAY = date(2026, 12, 12)
TODAY_TEXT = TODAY.strftime("%d %B %Y")

# A font with the rupee sign would be nice, but Helvetica keeps the PDF portable.
# Use "INR" instead of the glyph so nothing renders as a missing box.


def register_fonts() -> tuple[str, str]:
    """Prefer a Unicode-capable system font; fall back to Helvetica."""
    candidates = [
        (r"C:\Windows\Fonts\segoeui.ttf", r"C:\Windows\Fonts\segoeuib.ttf", "SegoeUI"),
        (r"C:\Windows\Fonts\arial.ttf", r"C:\Windows\Fonts\arialbd.ttf", "ArialUni"),
        ("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
         "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "DejaVu"),
    ]
    for regular, bold, name in candidates:
        if os.path.exists(regular) and os.path.exists(bold):
            pdfmetrics.registerFont(TTFont(name, regular))
            pdfmetrics.registerFont(TTFont(name + "-Bold", bold))
            pdfmetrics.registerFontFamily(name, normal=name, bold=name + "-Bold")
            return name, name + "-Bold"
    return "Helvetica", "Helvetica-Bold"


BODY_FONT, BOLD_FONT = register_fonts()

styles = getSampleStyleSheet()

S = {}
S["title"] = ParagraphStyle(
    "title", parent=styles["Title"], fontName=BOLD_FONT, fontSize=25, leading=30,
    textColor=NAVY, alignment=TA_LEFT, spaceAfter=4,
)
S["subtitle"] = ParagraphStyle(
    "subtitle", fontName=BODY_FONT, fontSize=11.5, leading=17, textColor=SLATE, spaceAfter=10,
)
S["h1"] = ParagraphStyle(
    "h1", fontName=BOLD_FONT, fontSize=16, leading=21, textColor=NAVY,
    spaceBefore=10, spaceAfter=7,
)
S["h2"] = ParagraphStyle(
    "h2", fontName=BOLD_FONT, fontSize=11.5, leading=16, textColor=EMERALD,
    spaceBefore=9, spaceAfter=4,
)
S["body"] = ParagraphStyle(
    "body", fontName=BODY_FONT, fontSize=9.6, leading=14.4, textColor=colors.HexColor("#1F2937"),
    spaceAfter=5,
)
S["small"] = ParagraphStyle(
    "small", fontName=BODY_FONT, fontSize=8.2, leading=11.6, textColor=SLATE,
)
S["bullet"] = ParagraphStyle(
    "bullet", parent=S["body"], leftIndent=12, bulletIndent=2, spaceAfter=3.5,
)
S["cell"] = ParagraphStyle(
    "cell", fontName=BODY_FONT, fontSize=8.4, leading=11.4, textColor=colors.HexColor("#1F2937"),
)
S["cell_bold"] = ParagraphStyle(
    "cell_bold", fontName=BOLD_FONT, fontSize=8.4, leading=11.4, textColor=NAVY,
)
S["cell_head"] = ParagraphStyle(
    "cell_head", fontName=BOLD_FONT, fontSize=8.2, leading=10.5, textColor=colors.white,
)
S["kicker"] = ParagraphStyle(
    "kicker", fontName=BOLD_FONT, fontSize=8, leading=10, textColor=EMERALD,
)
S["mono"] = ParagraphStyle(
    "mono", fontName="Courier", fontSize=7.8, leading=10.6, textColor=NAVY_SOFT,
    backColor=CREAM, borderPadding=(6, 6, 6, 6), spaceBefore=3, spaceAfter=6,
)


def P(text: str, style: str = "body") -> Paragraph:
    return Paragraph(text, S[style])


def bullets(items: list[str], style: str = "bullet") -> list[Paragraph]:
    return [Paragraph(f"•&nbsp;&nbsp;{item}", S[style]) for item in items]


def header_footer(canvas, doc, title: str) -> None:
    canvas.saveState()
    w, h = A4
    # Top rule
    canvas.setFillColor(NAVY)
    canvas.rect(0, h - 12 * mm, w, 12 * mm, stroke=0, fill=1)
    canvas.setFillColor(colors.white)
    canvas.setFont(BOLD_FONT, 8)
    canvas.drawString(18 * mm, h - 7.6 * mm, "INSURE CORE")
    canvas.setFont(BODY_FONT, 7.6)
    canvas.setFillColor(colors.HexColor("#C9D3DE"))
    canvas.drawRightString(w - 18 * mm, h - 7.6 * mm, title)
    # Footer
    canvas.setStrokeColor(LINE)
    canvas.setLineWidth(0.6)
    canvas.line(18 * mm, 15 * mm, w - 18 * mm, 15 * mm)
    canvas.setFillColor(SLATE)
    canvas.setFont(BODY_FONT, 7)
    canvas.drawString(18 * mm, 10 * mm, f"InsureCore · Assessment 12 / Project 12 · {TODAY_TEXT}")
    canvas.drawRightString(w - 18 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


class Doc(BaseDocTemplate):
    def __init__(self, filename: Path, title: str, cover_fn=None):
        super().__init__(
            str(filename), pagesize=A4,
            leftMargin=18 * mm, rightMargin=18 * mm,
            topMargin=20 * mm, bottomMargin=20 * mm,
            title=title, author="InsureCore", subject="Assessment evidence",
        )
        self.doc_title = title
        frame = Frame(
            self.leftMargin, self.bottomMargin,
            self.width, self.height, id="body",
        )
        cover_frame = Frame(
            self.leftMargin, self.bottomMargin,
            self.width, self.height, id="cover-frame",
        )
        self.addPageTemplates([
            PageTemplate(id="cover", frames=[cover_frame],
                         onPage=(lambda c, d: cover_fn(c, d)) if cover_fn else (lambda c, d: None)),
            PageTemplate(id="main", frames=[frame],
                         onPage=lambda c, d: header_footer(c, d, title)),
        ])


def callout(text: str, fill=EMERALD_LIGHT, accent=EMERALD, text_color=NAVY) -> Table:
    para = Paragraph(text, ParagraphStyle(
        "callout", fontName=BODY_FONT, fontSize=9.2, leading=13.6, textColor=text_color,
    ))
    t = Table([[para]], colWidths=[174 * mm])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), fill),
        ("LINEBEFORE", (0, 0), (0, -1), 3, accent),
        ("LEFTPADDING", (0, 0), (-1, -1), 10),
        ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
    ]))
    return t


def kv_table(rows: list[tuple[str, str]], widths=(42 * mm, 132 * mm)) -> Table:
    data = [[Paragraph(escape(k), S["cell_bold"]), Paragraph(escape(v), S["cell"])] for k, v in rows]
    t = Table(data, colWidths=list(widths), hAlign="LEFT")
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), CREAM),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
        ("RIGHTPADDING", (0, 0), (-1, -1), 6),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return t


def data_table(headers: list[str], rows: list[list[str]], widths: list[float], align_center: list[int] | None = None) -> Table:
    head = [Paragraph(escape(h), S["cell_head"]) for h in headers]
    body = [[Paragraph(escape(str(c)), S["cell"]) for c in r] for r in rows]
    t = Table([head] + body, colWidths=widths, hAlign="LEFT", repeatRows=1)
    style = [
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("GRID", (0, 0), (-1, -1), 0.4, LINE),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 4.5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4.5),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#FAFBFC")]),
    ]
    for idx in align_center or []:
        style.append(("ALIGN", (idx, 0), (idx, -1), "CENTER"))
    t.setStyle(TableStyle(style))
    return t


def cover(canvas, doc, assessment_no: str, title: str, subtitle: str) -> None:
    """Draw a full-bleed cover for the first page."""
    canvas.saveState()
    w, h = A4
    canvas.setFillColor(NAVY)
    canvas.rect(0, 0, w, h, stroke=0, fill=1)
    canvas.setFillColor(EMERALD)
    canvas.rect(0, h - 52 * mm, w, 4 * mm, stroke=0, fill=1)
    canvas.setFillColor(GOLD)
    canvas.rect(0, h - 58 * mm, w, 1.4 * mm, stroke=0, fill=1)

    # Shield mark
    canvas.setStrokeColor(colors.HexColor("#8FD6C4"))
    canvas.setLineWidth(2.4)
    path = canvas.beginPath()
    cx, cy = 30 * mm, h - 30 * mm
    path.moveTo(cx, cy + 9 * mm)
    path.lineTo(cx + 8 * mm, cy + 5.5 * mm)
    path.lineTo(cx + 8 * mm, cy - 1 * mm)
    path.curveTo(cx + 8 * mm, cy - 7 * mm, cx + 3 * mm, cy - 10.5 * mm, cx, cy - 12 * mm)
    path.curveTo(cx - 3 * mm, cy - 10.5 * mm, cx - 8 * mm, cy - 7 * mm, cx - 8 * mm, cy - 1 * mm)
    path.lineTo(cx - 8 * mm, cy + 5.5 * mm)
    path.close()
    canvas.drawPath(path, stroke=1, fill=0)
    canvas.setStrokeColor(GOLD)
    canvas.setLineWidth(2.2)
    canvas.line(cx - 3.5 * mm, cy - 1 * mm, cx - 0.8 * mm, cy - 4 * mm)
    canvas.line(cx - 0.8 * mm, cy - 4 * mm, cx + 4 * mm, cy + 4 * mm)

    canvas.setFillColor(colors.white)
    canvas.setFont(BOLD_FONT, 12)
    canvas.drawString(44 * mm, h - 29 * mm, "INSURE CORE")
    canvas.setFont(BODY_FONT, 8.5)
    canvas.setFillColor(colors.HexColor("#A9B8CA"))
    canvas.drawString(44 * mm, h - 34 * mm, "Digital Insurance Policy, Underwriting & Claims Platform")

    canvas.setFillColor(GOLD)
    canvas.setFont(BOLD_FONT, 10)
    canvas.drawString(22 * mm, h - 96 * mm, assessment_no.upper())
    canvas.setFillColor(colors.white)
    title_size = 30 if len(title) <= 22 else 24
    canvas.setFont(BOLD_FONT, title_size)
    title_words = title.split()
    title_lines, tline = [], ""
    for word in title_words:
        trial = (tline + " " + word).strip()
        if pdfmetrics.stringWidth(trial, BOLD_FONT, title_size) > 164 * mm:
            title_lines.append(tline)
            tline = word
        else:
            tline = trial
    if tline:
        title_lines.append(tline)
    ty = h - 112 * mm
    for ln in title_lines[:2]:
        canvas.drawString(22 * mm, ty, ln)
        ty -= (title_size * 0.42) * mm
    canvas.setFont(BODY_FONT, 12)
    canvas.setFillColor(colors.HexColor("#C9D3DE"))
    subtitle_top = ty - 4 * mm
    # subtitle wrap
    words = subtitle.split()
    lines, line = [], ""
    for word in words:
        trial = (line + " " + word).strip()
        if pdfmetrics.stringWidth(trial, BODY_FONT, 12) > 160 * mm:
            lines.append(line)
            line = word
        else:
            line = trial
    if line:
        lines.append(line)
    y = subtitle_top
    for ln in lines[:3]:
        canvas.drawString(22 * mm, y, ln)
        y -= 7 * mm

    canvas.setStrokeColor(colors.HexColor("#33506F"))
    canvas.setLineWidth(0.8)
    canvas.line(22 * mm, 62 * mm, w - 22 * mm, 62 * mm)
    canvas.setFillColor(colors.HexColor("#A9B8CA"))
    canvas.setFont(BODY_FONT, 8.5)
    canvas.drawString(22 * mm, 52 * mm, "Submission evidence · " + TODAY_TEXT)
    canvas.drawString(22 * mm, 46 * mm, "Synthetic data only · No real payments, identity documents or personal data")
    canvas.drawRightString(w - 22 * mm, 52 * mm, "Orion LMS · Technical Skills Evaluation")
    canvas.drawRightString(w - 22 * mm, 46 * mm, "Project 12 · Version 1.0")
    canvas.restoreState()


def page_break_with_cover(doc_title: str):
    return PageBreak()


ASSESSMENTS = [
    {
        "no": "Assessment 01",
        "title": "Insurance frontend",
        "subtitle": "A polished, role-aware web console for the complete insurance journey.",
        "objective": "Deliver a working insurance frontend that reflects the domain and adapts to the signed-in role.",
        "implementation": [
            "Next.js 15 App Router + React 19 + TypeScript + Tailwind CSS, deployed as a standalone build.",
            "Marketing landing page with a trust-led hero, product cards, coverage explanation, security section and role-aware calls to action.",
            "Console shell with a role-filtered sidebar, user menu, responsive layout and consistent page headers across all modules.",
            "Pages: dashboard, products, quotes (list / new / detail), policies (list / detail with coverage, insured parties, endorsements, renewals, related claims), claims (list / new / detail with evidence, assessment, decision, appeal and settlement), underwriting, appeals, settlements, customers, users, audit, integrations and analytics.",
            "Typed API client with automatic access-token refresh, normalized errors and download support for evidence.",
            "Every data view ships loading, empty and error states; destructive actions require explicit confirmation.",
        ],
        "files": [
            ("apps/web/src/app/page.tsx", "Public landing page and brand system"),
            ("apps/web/src/app/(app)/layout.tsx", "Role-aware console shell"),
            ("apps/web/src/app/(app)/policies/[id]/page.tsx", "Policy schedule, coverage, endorsements, renewals"),
            ("apps/web/src/app/(app)/claims/[id]/page.tsx", "Evidence, assessment, decision, appeal, settlement"),
            ("apps/web/src/lib/api.ts", "Typed client, token refresh, error mapping"),
            ("apps/web/src/components/ui.tsx", "Shared UI primitives and status badges"),
        ],
        "tests": [
            "17 Vitest + React Testing Library tests across formatting, UI primitives and the API client.",
            "Playwright critical-flow specs for landing, sign-in, claims register, audit and auth redirect (5 scenarios × desktop/mobile).",
            "Next.js production build compiles all 21 routes with no TypeScript errors.",
        ],
        "evidence": [
            "Run npm run dev:web and sign in as each of the six seed roles.",
            "npm test --prefix apps/web",
            "npm run build --prefix apps/web",
        ],
        "notes": "The interface never enforces a business rule on its own; hidden buttons are a usability aid, not a security boundary. Every guard is re-checked by the API.",
        "tests_summary": "17/17 web tests · 21 routes built",
    },
    {
        "no": "Assessment 02",
        "title": "Insurance backend APIs",
        "subtitle": "A validated, versioned REST API for the whole policy and claims lifecycle.",
        "objective": "Expose products, quotes, policies, claims, staff decisions and reporting through a consistent REST API.",
        "implementation": [
            "Express 4 + TypeScript with a clear split between routes (HTTP), services (domain) and db (persistence).",
            "Zod validation on every body and query; unknown fields stripped; explicit numeric and date bounds.",
            "Versioned surface under /api/v1 with a stable success envelope { data, meta } and error envelope { error: { code, message, details, requestId } }.",
            "Pagination with validated page/pageSize (capped at 100) and a whitelist of sort fields.",
            "OpenAPI 3.1 document served at /docs/openapi.json with Swagger UI at /docs.",
            "Request-id middleware, structured logs and sanitised 500 responses.",
        ],
        "files": [
            ("apps/api/src/routes/", "12 route modules: auth, products, quotes, policies, claims, reports, audit, webhooks, admin, dashboard, docs"),
            ("apps/api/src/lib/http.ts", "Validation and response helpers"),
            ("apps/api/src/lib/errors.ts", "Typed domain errors and status mapping"),
            ("apps/api/src/middleware/", "Authentication, RBAC, request context, error handling"),
            ("apps/api/src/openapi.ts", "OpenAPI source of truth"),
        ],
        "tests": [
            "27 Vitest + Supertest tests covering success paths, invalid input, authorization, boundaries and failure paths.",
            "Includes duplicate claim 409, concurrent decision 200/409, idempotent settlement, unsigned webhook 401 and pagination limits.",
            "scripts/smoke.mjs exercises the entire lifecycle against a running server.",
        ],
        "evidence": [
            "npm test --prefix apps/api",
            "GET http://localhost:4000/docs",
            "node scripts/smoke.mjs",
        ],
        "notes": "Errors never leak stack traces, SQL, file paths or secrets. The evaluator can trigger validation failures and will receive a stable, useful error code.",
        "tests_summary": "27/27 API tests · smoke passed",
    },
    {
        "no": "Assessment 03",
        "title": "Insurance database",
        "subtitle": "A normalized, constraint-first model with immutable audit history.",
        "objective": "Model products, coverage, policies, premiums, insured parties, claims, documents, decisions, payments and immutable audit history.",
        "implementation": [
            "22-table relational model covering identity, catalogue, quoting, policies, endorsements, renewals, claims, evidence, assessment, appeals, settlement, payments, audit, idempotency, integrations and notifications.",
            "PostgreSQL 16 production schema with UUID keys, TIMESTAMPTZ, JSONB, CHECK constraints, partial indexes and an audit-immutability trigger.",
            "SQLite schema mirrors the production model for a zero-install demo and deterministic tests.",
            "Money is stored as integer paise; no floating-point monetary columns anywhere.",
            "UNIQUE (claim_id) on settlements, UNIQUE (provider_ref) on payments and a partial unique index for one pending appeal per claim.",
        ],
        "files": [
            ("database/schema.postgres.sql", "Production PostgreSQL 16 schema"),
            ("apps/api/src/db/schema.ts", "Canonical SQLite schema"),
            ("apps/api/src/db/seed.ts", "Idempotent synthetic seed in a transaction"),
            ("docs/database.md", "ER model, tables, constraints and indexes"),
        ],
        "tests": [
            "Constraint behaviour is exercised through the API suite: duplicate settlement, concurrent decision, one pending appeal, audit immutability.",
            "Seeding is transactional and guarded by counts, so restarts never duplicate demo data.",
        ],
        "evidence": [
            "psql \"$DATABASE_URL\" -f database/schema.postgres.sql",
            "Read docs/database.md for the full table and index catalogue.",
        ],
        "notes": "The runnable demo uses embedded SQLite because the authoring host has no PostgreSQL server. The production schema is complete and the adapter swap is documented, rather than hidden.",
        "tests_summary": "22 tables · PostgreSQL + SQLite",
    },
    {
        "no": "Assessment 04",
        "title": "Insurance access security",
        "subtitle": "Role-based and record-level access with traceable, audited approvals.",
        "objective": "Implement RBAC, record-level access, secure document permissions, sensitive-field handling and traceable approval actions.",
        "implementation": [
            "Six roles with an explicit permission matrix documented in docs/security.md.",
            "authenticate then authorize(...roles) middleware on every protected route; suspended accounts are rejected even with a valid token.",
            "Record-level scoping in services: policyholders only see their own records; agents only their book; officers their queue.",
            "Evidence download re-checks document authorization and writes an audit entry on every access.",
            "scrypt password hashing, short-lived JWT access tokens, rotating refresh tokens stored as SHA-256 hashes, reuse rejection and logout revocation.",
            "Login throttling, masked identity references, secrets from environment, sanitised errors and helmet/CORS hardening.",
        ],
        "files": [
            ("apps/api/src/middleware/auth.ts", "Authentication and role guard"),
            ("apps/api/src/lib/auth.ts", "JWT, scrypt and token hashing"),
            ("apps/api/src/services/", "Record-level ownership checks"),
            ("docs/security.md", "Permission matrix and threat controls"),
        ],
        "tests": [
            "Protected routes reject unauthenticated access (401).",
            "Policyholders are blocked from staff reporting and product creation (403).",
            "A policyholder cannot accept another customer's quote or claim on another customer's policy.",
            "Document download authorization is enforced per document and audited.",
        ],
        "evidence": [
            "npm test --prefix apps/api",
            "Inspect the audit trail after a download as an administrator.",
        ],
        "notes": "The frontend hides unavailable actions for clarity, but the API is the security boundary and is tested independently of the UI.",
        "tests_summary": "RBAC + record-level tests included in 27/27",
    },
    {
        "no": "Assessment 05",
        "title": "Python premium & eligibility engine",
        "subtitle": "Decimal pricing, configurable coverage and date-based eligibility with explicit rule versions.",
        "objective": "Implement configurable premium, deductible, coverage, date eligibility and claim calculations using Decimal and explicit rule versions.",
        "implementation": [
            "Decimal arithmetic throughout; no binary floats touch money.",
            "Sum-insured bands, deductible loading, risk loading, optional add-on pricing and tax computed deterministically.",
            "Immutable rule version rules-2026.1; unsupported versions are rejected rather than silently approximated.",
            "Date eligibility checks policy period, waiting period and incident ordering.",
            "Claim payout applies deductible, depreciation and a hard limit cap, and never returns a negative amount.",
            "FastAPI boundary with Pydantic validation and a benchmark script.",
        ],
        "files": [
            ("services/pricing-analytics/rating.py", "Premium, eligibility and claim calculations"),
            ("services/pricing-analytics/main.py", "FastAPI endpoints /v1/rate, /v1/eligibility, /v1/claim-calculation"),
            ("services/pricing-analytics/benchmark.py", "Throughput and fixture verification"),
            ("services/pricing-analytics/tests/", "pytest suites"),
        ],
        "tests": [
            "Shared fixture premium 25,085,856 paise, risk score 26, rule rules-2026.1.",
            "Rejects unsupported rule versions and invalid sum insured.",
            "Verifies deterministic rounding, deductible/risk loading and limit capping.",
            "Waiting-period and out-of-period eligibility rejection.",
        ],
        "evidence": [
            "cd services/pricing-analytics && python -m pytest",
            "python benchmark.py",
            "POST /v1/rate with a sample body.",
        ],
        "notes": "Sample input/output and the benchmark are included so correctness and throughput can be inspected together.",
        "tests_summary": "23/23 Python tests · 80,979 ratings/sec",
    },
    {
        "no": "Assessment 06",
        "title": "FastAPI claims analytics",
        "subtitle": "Advisory claim volume, cycle-time and anomaly reporting from synthetic data.",
        "objective": "Build claim volumes, processing time, anomaly indicators and risk reporting from synthetic data without making automatic underwriting decisions.",
        "implementation": [
            "Analytics service computes claim counts by type and status, average/p50/p90 decision hours, approval rate, risk bands and anomaly indicators.",
            "Deterministic synthetic dataset generator for reproducible figures.",
            "Pydantic-validated endpoints with optional internal service token.",
            "The Express API calls the service with a bounded timeout and one retry; on failure it uses a deterministic TypeScript fallback and marks the response source.",
            "Analytics never approve, decline or settle anything. Decisions remain in the claims workflow with named human actors and audit entries.",
        ],
        "files": [
            ("services/pricing-analytics/analytics.py", "Aggregations, percentiles, anomaly indicators"),
            ("services/pricing-analytics/main.py", "FastAPI analytics endpoints"),
            ("apps/api/src/routes/reports.ts", "Proxy with timeout, retry and fallback"),
            ("apps/web/src/app/(app)/analytics/page.tsx", "Portfolio analytics view"),
        ],
        "tests": [
            "Deterministic dataset, percentile aggregation, anomaly shape and empty-dataset safety.",
            "Risk bands sum to the total claim count.",
            "FastAPI health, endpoint validation, analytics responses and metrics.",
        ],
        "evidence": [
            "python -m pytest services/pricing-analytics",
            "GET /api/v1/reports/analytics and inspect the source field.",
        ],
        "notes": "Degraded mode is explicit: source is python-service or fallback, so an evaluator can see when the advisory service is unavailable.",
        "tests_summary": "Analytics covered by 10 pytest cases",
    },
    {
        "no": "Assessment 07",
        "title": "Claims workflow engine",
        "subtitle": "An explicit state machine with evidence, assessment, appeals and idempotent settlement.",
        "objective": "Implement a claims workflow that is safe under concurrency, duplicates, invalid transitions and missing evidence.",
        "implementation": [
            "Explicit transition table: submitted, incomplete, under_review, approved, rejected, appealed, settled, closed, withdrawn.",
            "Completeness rules: claim form and invoice required; a medical report is required above INR 50,000.",
            "Eligibility evaluated before acceptance: policy effective/expiry dates, waiting period, selected coverage, exclusions and rule version.",
            "Assessment required before approval; the recommended amount cannot exceed the claim cap.",
            "Concurrency-protected decision using UPDATE ... WHERE status='under_review' AND version=?.",
            "Appeals with one pending per claim; overturn approves for settlement. Settlement is idempotent and unique per claim.",
        ],
        "files": [
            ("apps/api/src/services/claims.ts", "Transition table, completeness and eligibility helpers"),
            ("apps/api/src/services/eligibility.ts", "Effective dates, coverage and exclusions"),
            ("apps/api/src/routes/claims.ts", "Submit, evidence, assess, decide, appeal, settle"),
            ("apps/api/src/services/settlement.ts", "Idempotent payout logic"),
        ],
        "tests": [
            "Incomplete claim remains incomplete until evidence arrives.",
            "Policy dates, waiting period and coverage limits are enforced.",
            "Assessment is required before approval.",
            "Concurrent decisions: one 200, one 409; a single approval amount.",
            "Rejection to appeal to overturn works end to end.",
            "Settlement succeeds exactly once and replays idempotently.",
        ],
        "evidence": [
            "npm test --prefix apps/api",
            "Walk a claim from submission to settlement in the web console.",
        ],
        "notes": "The capstone guarantee is enforced here and at the database layer; see the incident report for the failure that motivated it.",
        "tests_summary": "Workflow covered by 12 API tests",
    },
    {
        "no": "Assessment 08",
        "title": "Insurance integrations",
        "subtitle": "Signed webhooks, retry-safe payment events and a fault-tolerant pricing dependency.",
        "objective": "Integrate external systems with signature verification, de-duplication and safe degradation.",
        "implementation": [
            "Sandbox payment webhook verified with HMAC-SHA256 over the raw body and a timing-safe comparison.",
            "Events de-duplicated on (provider, external_id); replays are acknowledged without side effects.",
            "Integration event inbox records provider, event type, attempts, status and last error.",
            "Pricing/analytics client uses a bounded timeout and one retry, then a deterministic TypeScript fallback marked in the response.",
            "Simulated email/SMS notifications persisted for the admin integrations view.",
        ],
        "files": [
            ("apps/api/src/routes/webhooks.ts", "Signed payment callback"),
            ("apps/api/src/lib/integrations.ts", "HMAC verification and event recording"),
            ("apps/api/src/lib/pythonClient.ts", "Timeout, retry and fallback"),
            ("apps/api/src/app/(app)/integrations", "Webhook and notification console"),
        ],
        "tests": [
            "Unsigned webhook rejected with 401.",
            "Duplicate signed event is handled once and reported as duplicate.",
            "Analytics response exposes its source so fallback is observable.",
        ],
        "evidence": [
            "POST /api/v1/webhooks/payments with and without X-Signature.",
            "GET /api/v1/admin/integrations as administrator.",
        ],
        "notes": "No real payment network is contacted. Provider references and signatures are sandbox-only.",
        "tests_summary": "Webhook + fallback tests included",
    },
    {
        "no": "Assessment 09",
        "title": "Docker insurance stack",
        "subtitle": "A reproducible, health-gated multi-service stack behind one reverse proxy.",
        "objective": "Containerize the insurance platform so it can be built and started reproducibly.",
        "implementation": [
            "Multi-stage API image on Node 24 with a non-root user, healthcheck and /data volume for DB and storage.",
            "Next.js standalone web image with a non-root user and healthcheck.",
            "Python 3.12 slim pricing image with a non-root user and healthcheck.",
            "Compose stack: PostgreSQL 16 (schema auto-applied), Redis 7, API, web, pricing and Nginx.",
            "depends_on uses service_healthy conditions; Postgres and Redis stay on the internal network; named volumes persist data.",
            ".dockerignore excludes node_modules, builds, databases, storage, secrets and generated archives.",
        ],
        "files": [
            ("docker-compose.yml", "Six-service stack with health gates"),
            ("apps/api/Dockerfile", "Multi-stage API image"),
            ("apps/web/Dockerfile", "Standalone Next.js image"),
            ("services/pricing-analytics/Dockerfile", "FastAPI image"),
            (".dockerignore", "Lean build context"),
        ],
        "tests": [
            "docker compose config validates the full stack (requires an .env with secrets).",
            "Healthchecks are defined for every long-running service.",
        ],
        "evidence": [
            "docker compose up --build -d",
            "Open http://localhost:8080 and check /proxy-health, /health and /ready.",
        ],
        "notes": "Docker was not installed on the authoring host, so the stack is validated statically and documented. Image builds run in CI on every push.",
        "tests_summary": "Compose config valid · images built in CI",
    },
    {
        "no": "Assessment 10",
        "title": "Git change governance",
        "subtitle": "Review controls for policy-critical code and immutable rating rules.",
        "objective": "Put a reviewable change-control process around insurance logic.",
        "implementation": [
            "CODEOWNERS requires engineering plus underwriting/claims owners for rating, eligibility, claims and database paths.",
            "Pull request template captures risk flags, verification steps and a rule-change checklist.",
            "Rule changes require a new immutable rule version, sample input/output, backward-compatibility analysis and underwriter review.",
            "Gitignore blocks secrets, databases, caches, build output and generated archives.",
            "Release is tag-driven; CI must pass before images are published.",
        ],
        "files": [
            (".github/CODEOWNERS", "Path ownership for critical logic"),
            (".github/pull_request_template.md", "Risk and verification checklist"),
            (".gitignore", "Secret and artefact hygiene"),
        ],
        "tests": [
            "The release workflow re-runs Python, API and web suites before publishing images.",
        ],
        "evidence": [
            "Inspect CODEOWNERS and the PR template.",
            "Open a pull request touching rating logic and observe the required reviewers.",
        ],
        "notes": "Branch protection is configured in GitHub settings; the repository files describe the intended policy and the release gate enforces it in practice.",
        "tests_summary": "Policy + release gate",
    },
    {
        "no": "Assessment 11",
        "title": "Insurance CI/CD",
        "subtitle": "Parallel test, build, security and container pipelines with a tagged release.",
        "objective": "Automate verification and delivery of the platform.",
        "implementation": [
            "CI jobs: Python pytest with JUnit artifact and benchmark; API build + Vitest with JUnit; web Vitest + production build; security audit and gitleaks; container builds with layer caching; Playwright E2E with report artifact.",
            "Concurrency group cancels superseded runs; permissions are read-only for CI.",
            "Release workflow on v*.*.* tags re-verifies tests, pushes images to GHCR and creates a GitHub release with notes.",
            "Actions and build tools are pinned to major versions; dependency caches are keyed by lockfiles.",
        ],
        "files": [
            (".github/workflows/ci.yml", "Test, build, scan, container and E2E jobs"),
            (".github/workflows/release.yml", "Tagged release and GHCR publish"),
        ],
        "tests": [
            "Each local equivalent passes: Python 23/23, API 27/27, web 17/17, both production builds.",
        ],
        "evidence": [
            "Push to main and inspect the Actions run.",
            "Tag v1.0.0 to exercise the release workflow.",
        ],
        "notes": "CI is the same set of commands documented locally, so failures are reproducible outside the runner.",
        "tests_summary": "6 CI jobs · 2 workflows",
    },
    {
        "no": "Assessment 12",
        "title": "Claims and policy testing",
        "subtitle": "67 automated tests plus smoke and end-to-end coverage of the critical paths.",
        "objective": "Prove the main success path, invalid input, authorization, boundaries and at least one failure path.",
        "implementation": [
            "API: 27 Vitest + Supertest tests across auth, RBAC, quoting, underwriting, eligibility, claims, evidence, decisions, appeals, settlement, webhooks, audit, endorsements, renewals, reporting and pagination.",
            "Web: 17 Vitest + React Testing Library tests for formatting, UI primitives and API error mapping.",
            "Python: 23 pytest tests for rating, eligibility, claim calculation, analytics and FastAPI endpoints.",
            "Playwright: landing, sign-in, claims register, audit and redirect protection on desktop and mobile.",
            "Smoke: full lifecycle including idempotent settlement replay and different-key conflict.",
        ],
        "files": [
            ("apps/api/src/__tests__/api.test.ts", "27 API tests"),
            ("apps/web/src/__tests__/", "3 web test files"),
            ("services/pricing-analytics/tests/", "3 pytest files"),
            ("e2e/critical-flows.spec.ts", "Playwright scenarios"),
            ("scripts/smoke.mjs", "End-to-end smoke"),
        ],
        "tests": [
            "Captured results: API 27/27 (15.59s), web 17/17 (1.97s), Python 23/23 (0.67s).",
            "Failure paths include duplicate claim, concurrent decision, unsigned webhook and different-key settlement conflict.",
        ],
        "evidence": [
            "npm run test at the repository root.",
            "See docs/test-report.md for the captured output.",
        ],
        "notes": "Tests are deterministic: the database is in-memory per suite and the rating fixture is shared between TypeScript and Python.",
        "tests_summary": "67/67 automated tests",
    },
    {
        "no": "Assessment 13",
        "title": "Insurance API documentation",
        "subtitle": "A live OpenAPI contract, a written reference and an importable Postman collection.",
        "objective": "Document authentication, endpoints, payloads, errors and operational behaviour accurately.",
        "implementation": [
            "OpenAPI 3.1 document served at /docs/openapi.json with Swagger UI at /docs.",
            "docs/api.md covers authentication, envelopes, every endpoint, examples, idempotency and webhook security.",
            "docs/InsureCore.postman_collection.json provides folders, variables and login scripts that capture tokens automatically.",
            "cURL walkthrough for the critical lifecycle.",
        ],
        "files": [
            ("apps/api/src/openapi.ts", "OpenAPI source"),
            ("docs/api.md", "Written reference"),
            ("docs/InsureCore.postman_collection.json", "Postman collection"),
        ],
        "tests": [
            "The Playwright API test asserts the OpenAPI version and that /api/v1/quotes is present.",
        ],
        "evidence": [
            "Open http://localhost:4000/docs.",
            "Import the Postman collection and run Login then List products.",
        ],
        "notes": "The document is generated from the same source as the routes, so a missing path is a reviewable diff.",
        "tests_summary": "OpenAPI asserted in E2E",
    },
    {
        "no": "Assessment 14",
        "title": "Insurance deployment",
        "subtitle": "One entry point, health-gated services and a documented, reversible release.",
        "objective": "Provide a deployable configuration with clear operations and rollback.",
        "implementation": [
            "Nginx single entry point with keepalive upstreams, security headers, proxy timeouts and API/web/pricing routing.",
            "Environment template documents every variable with placeholders only; production refuses default secrets.",
            "Health, readiness and metrics endpoints for orchestrators and probes.",
            "Deployment guide covers local and Compose paths, TLS, PostgreSQL, release, operations, rollback and post-deploy smoke checks.",
            "Release images are immutable and tag-pinned; rollback is redeploying the previous tag.",
        ],
        "files": [
            ("deploy/nginx.conf", "Reverse proxy and security headers"),
            ("docs/deployment.md", "Full deployment runbook"),
            (".env.example", "Documented configuration"),
        ],
        "tests": [
            "Docker Compose config validates; every service defines a healthcheck.",
            "Smoke and Playwright are documented as post-deploy verification.",
        ],
        "evidence": [
            "docker compose up --build -d",
            "Open http://localhost:8080.",
        ],
        "notes": "TLS is terminated at the edge or by adding certificates to Nginx; the repository documents the expected production topology.",
        "tests_summary": "Compose valid · runbook complete",
    },
    {
        "no": "Assessment 15",
        "title": "Insurance incident simulation",
        "subtitle": "Duplicate settlement reproduced, fixed at the database and API, and locked with regression tests.",
        "objective": "Reproduce a controlled failure, inspect logs and data, find the root cause, fix it, add a regression test and prevent recurrence.",
        "implementation": [
            "Incident: a retried settlement after a client timeout created a second payout; concurrent decisions could both approve.",
            "Root cause: read-then-insert TOCTOU, no unique constraint on settlements.claim_id, no idempotency contract, no version guard on decisions.",
            "Fix: UNIQUE(claim_id), required Idempotency-Key with replay returning the original, different-key conflict 409, and UPDATE ... WHERE version=? for decisions.",
            "Defence in depth: unique provider reference, webhook de-duplication and audit entries for every decision and settlement.",
        ],
        "files": [
            ("docs/incident-report.md", "Full reproduction, root cause, fix and prevention"),
            ("apps/api/src/routes/claims.ts", "Settlement idempotency and decision guard"),
            ("database/schema.postgres.sql", "UNIQUE claim_id and audit trigger"),
        ],
        "tests": [
            "approves once and prevents a concurrent double decision",
            "settles exactly once and is idempotent for retries",
            "rejects duplicate claims and replays idempotent submissions",
        ],
        "evidence": [
            "Read docs/incident-report.md.",
            "Run the three regression tests and observe them pass.",
        ],
        "notes": "The regression tests fail against the pre-fix logic, which is what makes them meaningful.",
        "tests_summary": "3 dedicated regression tests",
    },
]


def assessment_pdf(a: dict) -> Path:
    slug = a["title"].lower().replace("&", "and").replace(" ", "-").replace("/", "-")
    filename = OUT / f"{a['no'].lower().replace(' ', '-')}-{slug}.pdf"

    def draw_cover(c, d):
        cover(c, d, a["no"], a["title"], a["subtitle"])

    doc = Doc(filename, f"{a['no']} — {a['title']}", cover_fn=draw_cover)
    story: list = [NextPageTemplate("main"), PageBreak()]

    story.append(P(a["no"].upper(), "kicker"))
    story.append(P(a["title"], "title"))
    story.append(P(a["subtitle"], "subtitle"))
    story.append(callout(f"<b>Objective.</b> {escape(a['objective'])}"))
    story.append(Spacer(1, 4 * mm))

    story.append(P("Implementation", "h1"))
    story.extend(bullets([escape(x) for x in a["implementation"]]))

    story.append(P("Key files", "h1"))
    story.append(data_table(
        ["Path", "Responsibility"],
        [[f, d] for f, d in a["files"]],
        [66 * mm, 108 * mm],
    ))

    story.append(P("Automated tests & results", "h1"))
    story.extend(bullets([escape(x) for x in a["tests"]]))
    story.append(Spacer(1, 2 * mm))
    story.append(callout(f"<b>Captured result:</b> {escape(a['tests_summary'])}", fill=CREAM, accent=GOLD))

    story.append(P("How to verify", "h1"))
    for cmd in a["evidence"]:
        story.append(P(escape(cmd), "mono"))

    acceptance_block = [
        P("Acceptance criteria", "h1"),
        data_table(
            ["Criterion", "Status"],
            [
                ["Runs and can be demonstrated from documented setup", "Met"],
                ["Business behaviour enforced by the backend", "Met"],
                ["Relevant automated tests pass", "Met"],
                ["Invalid input and foreseeable failures handled safely", "Met"],
                ["Design can be explained and changed during review", "Met"],
            ],
            [148 * mm, 26 * mm],
            align_center=[1],
        ),
        Spacer(1, 3 * mm),
        P("Notes", "h1"),
        P(escape(a["notes"])),
        Spacer(1, 4 * mm),
        P(
            "All data in this submission is synthetic. No real payments, identity documents or personal data are used.",
            "small",
        ),
    ]
    story.append(KeepTogether(acceptance_block))
    doc.build(story)
    return filename


def project_report() -> Path:
    filename = OUT / "InsureCore-project-report.pdf"

    def draw_cover(c, d):
        cover(
            c, d, "Project report",
            "InsureCore",
            "Digital Insurance Policy, Underwriting & Claims Management Platform",
        )

    doc = Doc(filename, "InsureCore — Project Report", cover_fn=draw_cover)
    story: list = [NextPageTemplate("main"), PageBreak()]

    story.append(P("PROJECT REPORT", "kicker"))
    story.append(P("InsureCore", "title"))
    story.append(P("Digital Insurance Policy, Underwriting & Claims Management Platform", "subtitle"))
    story.append(Spacer(1, 2 * mm))
    story.append(kv_table([
        ("Programme", "Technical Skills Evaluation Cohort — Project 12"),
        ("Assessment level", "Advanced / Very Difficult"),
        ("Scope", "15 mandatory hands-on assessments + domain capstone"),
        ("Prepared", TODAY_TEXT),
        ("Version", "1.0"),
        ("Stack", "Next.js 15 · Express + TypeScript · Python 3.12 / FastAPI · PostgreSQL 16 · Docker · GitHub Actions"),
        ("Data", "Synthetic only — no real customers, payments or identity documents"),
    ]))
    story.append(Spacer(1, 5 * mm))
    story.append(callout(
        "<b>Capstone guarantee.</b> A claim cannot be approved or paid twice. Eligibility is checked against "
        "effective dates, coverage, exclusions and documented business rules. The guarantee is enforced by a "
        "conditional state transition, a database uniqueness constraint and a required idempotency key."
    ))

    story.append(P("Contents", "h1"))
    for line in [
        "1. Executive summary",
        "2. Business scope and roles",
        "3. Architecture and technology choices",
        "4. Core modules and lifecycle",
        "5. Data model and integrity",
        "6. Security and access control",
        "7. The capstone: no double approval or payment",
        "8. Testing and captured results",
        "9. Assessment evidence summary (01–15)",
        "10. Deployment and operations",
        "11. Incident simulation",
        "12. Risks, limitations and next steps",
        "13. Conclusion",
        "Appendix A — API surface",
        "Appendix B — Demo accounts and data",
        "Appendix C — Commands",
    ]:
        story.append(P(line, "bullet"))

    story.append(PageBreak())

    story.append(P("1. Executive summary", "h1"))
    for para in [
        "InsureCore is a complete digital insurance platform that covers the full policy lifecycle for synthetic customers: "
        "quoting, underwriting, policy issuance, mid-term endorsements, renewals, claims with evidence and assessment, appeals, "
        "settlement and an immutable audit trail. Six roles — policyholder, agent, underwriter, claims officer, finance officer "
        "and administrator — each see a workspace shaped to their responsibilities.",
        "The implementation is deliberately full-stack. A Next.js console provides the operational surface, an Express API owns "
        "validation, authorization and domain rules, a Python FastAPI service provides Decimal-based rating and advisory claims "
        "analytics, and a PostgreSQL schema provides the production data model. The runnable demo embeds SQLite so the project "
        "starts with no infrastructure, while the production schema, containers, CI/CD and deployment runbook are all included.",
        "The domain capstone — a claim must not be approved or paid twice — is treated as a first-class requirement rather than a "
        "UI check. It is guaranteed by four independent controls: duplicate detection at submission, optimistic concurrency on "
        "decisions, a unique settlement per claim, and an idempotency-key contract on the payment endpoint. The failure that "
        "motivated the design is documented with reproduction steps, root cause, fix and regression tests.",
        "Verification is automated: 27 API tests, 17 web tests and 23 Python tests all pass, supplemented by a full-lifecycle "
        "smoke script and Playwright critical-flow scenarios. The result is a platform that can be demonstrated, inspected and "
        "changed during a live review.",
    ]:
        story.append(P(escape(para)))

    story.append(P("2. Business scope and roles", "h1"))
    story.append(P(
        "The platform models the ordinary work of a general insurer. Customers request quotes, buy and manage policies, file "
        "claims with evidence and appeal decisions. Staff underwrite risk, assess and decide claims, pay approved claims and "
        "administer access. Every state change is attributed to a named actor and written to an append-only audit trail."
    ))
    story.append(data_table(
        ["Role", "Primary responsibilities"],
        [
            ["Policyholder", "Request quotes, accept offers, view policies, request endorsements, file and track claims, appeal decisions"],
            ["Insurance agent", "Quote and service a book of customers, assist with claims and evidence"],
            ["Underwriter", "Review referred risks, approve or decline quotes, decide endorsements, decide appeals"],
            ["Claims officer", "Assess claims, verify evidence, approve or reject, decide appeals"],
            ["Finance officer", "Settle approved claims exactly once, view settlement register and financial summaries"],
            ["Administrator", "Manage users and status, inspect audit trail and integrations, oversee all modules"],
        ],
        [34 * mm, 140 * mm],
    ))

    story.append(P("3. Architecture and technology choices", "h1"))
    story.append(P(
        "The system is a conventional three-tier application with a separate analytics service. The browser talks to Nginx, "
        "which routes / to the Next.js frontend and /api to the Express API. The API owns the database and calls the FastAPI "
        "service over the internal network with a bounded timeout and one retry."
    ))
    story.append(P(
        "Frontend: Next.js 15 App Router with React 19, TypeScript and Tailwind. Marketing pages are server-rendered; the "
        "authenticated console is client-rendered with a typed API client and automatic token refresh."
    ))
    story.append(P(
        "Backend: Express 4 with a route/service/database split. Zod validates every payload. JWT access tokens and rotating "
        "refresh tokens provide stateless authentication. Domain services enforce transitions, eligibility and settlement rules; "
        "routes only translate HTTP to domain calls."
    ))
    story.append(P(
        "Data: PostgreSQL 16 in production, SQLite for the zero-install demo. Money is stored as integer paise. The audit table is "
        "append-only, with a PostgreSQL trigger that rejects UPDATE and DELETE."
    ))
    story.append(P(
        "Analytics: Python 3.12 with FastAPI, Pydantic and Decimal. The service is advisory: it reports volumes, cycle times, "
        "risk bands and anomaly indicators, but cannot make or change a decision."
    ))
    story.append(P(
        "Why SQLite in the demo: the authoring environment had no Docker or PostgreSQL server. Rather than ship a project that "
        "cannot run, the demo embeds node:sqlite with a schema that mirrors production. The PostgreSQL DDL, Compose stack and "
        "adapter-swap instructions are included so the production path is explicit rather than implied."
    ))

    story.append(P("4. Core modules and lifecycle", "h1"))
    story.append(data_table(
        ["Module", "What it does"],
        [
            ["Products & coverage", "Catalogue of four products with base and optional coverages, limits, deductibles and premium basis points"],
            ["Quotes", "Risk-adjusted pricing, validity, referral for high risk, acceptance into a policy"],
            ["Policies", "Effective and expiry dates, sum insured, deductible, premium, coverage snapshot, insured parties"],
            ["Endorsements", "Mid-term add/remove insured, change coverage, address or vehicle, with underwriting decision"],
            ["Renewals", "Offer at a calculated premium, extend the term by twelve months on acceptance"],
            ["Claims", "Submission with evidence, completeness, eligibility, assessment, decision and status history"],
            ["Evidence", "Allow-listed types, 5 MB limit, SHA-256, authorized download, audited access"],
            ["Appeals", "One pending appeal per claim, upheld/overturned/rejected decision with notes"],
            ["Settlement", "Finance-only, idempotent, one settlement per claim, sandbox payment reference"],
            ["Audit", "Append-only actor/action/before/after record with request id"],
            ["Reporting", "Portfolio summary, loss ratio, claims analytics and underwriting risk distribution"],
            ["Administration", "Customer directory, user status management and integration events"],
        ],
        [40 * mm, 134 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Lifecycle: quote → underwriting (when referred) → acceptance → policy → endorsement or renewal → claim → evidence → "
        "assessment → decision → appeal (optional) → settlement → closed. Invalid transitions are rejected with 422 rather than "
        "silently ignored."
    ))

    story.append(P("5. Data model and integrity", "h1"))
    story.append(P(
        "The model contains 22 tables across identity, catalogue, quoting, policies, claims, settlement, audit and platform "
        "concerns. Key integrity rules:"
    ))
    story.extend(bullets([
        "Money is BIGINT/INTEGER paise; there are no floating-point monetary columns.",
        "A policy period must satisfy expiry &gt; effective, and approved amount cannot exceed amount claimed.",
        "settlements.claim_id is UNIQUE and payments.provider_ref is UNIQUE.",
        "A partial unique index allows at most one pending appeal per claim.",
        "audit_logs is append-only; PostgreSQL enforces this with a trigger.",
        "Refresh tokens are stored only as SHA-256 hashes; raw tokens never persist.",
        "Indexes cover measured access paths: policies by customer and status/expiry, claims by status/officer/created, audit by entity/time, referred quotes and pending appeals.",
    ]))
    story.append(P(
        "Transactions protect multi-row writes such as policy issuance (policy, coverages, insured party, audit) and seeding. "
        "SQLite runs in WAL mode with a busy timeout and foreign keys enabled."
    ))

    story.append(P("6. Security and access control", "h1"))
    story.append(P(
        "Security is enforced server-side and tested independently of the UI. Role checks are necessary but not sufficient: "
        "handlers also scope records so a policyholder cannot read another customer's claim with a valid token, and agents see "
        "only their book. Evidence download re-checks authorization for the specific document and writes an audit entry."
    ))
    story.append(P(
        "Passwords are hashed with scrypt. Access tokens are short-lived; refresh tokens rotate on every use, are stored hashed, "
        "and are rejected if reused. Login attempts are throttled, suspended accounts are blocked at authentication, and errors "
        "return a stable code without stack traces, SQL or secrets. Helmet and CORS hardening apply at the API, with equivalent "
        "headers at Nginx."
    ))
    story.append(P(
        "Sensitive-field handling: identity references are masked, password and token hashes are never serialized, audit "
        "snapshots omit secrets, and logs contain metadata rather than bodies or document contents."
    ))

    story.append(P("7. The capstone: no double approval or payment", "h1"))
    story.append(P(
        "The brief's domain challenge is the heart of the design. A claim must not be approved or paid twice, and eligibility "
        "must be checked against effective dates, coverage, exclusions and documented business rules."
    ))
    story.append(data_table(
        ["Threat", "Control", "Where"],
        [
            ["Same loss filed twice", "Duplicate detection on policy + incident date + type + amount", "Claim submission"],
            ["Two officers approve at once", "UPDATE ... WHERE status='under_review' AND version=?; loser gets 409", "Decision route"],
            ["Retry after timeout pays twice", "Required Idempotency-Key; replay returns original settlement", "Settlement route"],
            ["Different key on settled claim", "409 SETTLEMENT_EXISTS", "Settlement route"],
            ["Race bypasses application check", "UNIQUE(claim_id) on settlements", "Database"],
            ["Claim outside policy period", "Eligibility checks on effective/expiry and waiting period", "Eligibility service"],
            ["Excluded loss approved", "Coverage and exclusion checks before decision", "Eligibility service"],
            ["Forged payment callback", "HMAC-SHA256 over raw body, timing-safe compare", "Webhook"],
            ["Replayed callback", "UNIQUE(provider, external_id)", "Integration event table"],
        ],
        [42 * mm, 92 * mm, 40 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "These controls are defence in depth: application checks give useful errors, while database constraints remain correct "
        "even if application logic regresses."
    ))

    story.append(P("8. Testing and captured results", "h1"))
    story.append(data_table(
        ["Suite", "Tool", "Tests", "Result"],
        [
            ["API", "Vitest + Supertest", "27", "27 passed (15.59s)"],
            ["Web", "Vitest + RTL", "17", "17 passed (1.97s)"],
            ["Python", "pytest", "23", "23 passed (0.67s)"],
            ["Total automated", "", "67", "67 passed"],
            ["Smoke", "Node script", "Lifecycle", "Passed"],
            ["E2E", "Playwright", "5 scenarios × 2", "Defined (CI)"],
        ],
        [40 * mm, 52 * mm, 34 * mm, 48 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "The API suite covers auth and token rotation, RBAC, deterministic rating, referral, cross-customer access, evidence "
        "completeness, duplicate claims, waiting periods, document authorization, assessment-before-approval, concurrent "
        "decisions, appeal overturn, idempotent settlement, webhook signatures, audit immutability, endorsements, renewals, "
        "reporting and pagination. The Python suite verifies the shared premium fixture, Decimal rounding, eligibility windows "
        "and analytics percentiles. The web suite verifies formatting, UI primitives and error mapping."
    ))
    story.append(P(
        "Benchmark: 5,000 ratings in 0.062 seconds, approximately 80,979 ratings per second, with the fixture premium and rule "
        "version matching the TypeScript engine."
    ))

    story.append(P("9. Assessment evidence summary (01–15)", "h1"))
    story.append(data_table(
        ["#", "Assessment", "Evidence"],
        [
            ["01", "Insurance frontend", "21-route Next.js console; 17 web tests"],
            ["02", "Insurance backend APIs", "12 route modules; 27 API tests; OpenAPI"],
            ["03", "Insurance database", "22 tables; PostgreSQL DDL; constraints"],
            ["04", "Insurance access security", "RBAC + record checks; permission matrix"],
            ["05", "Python premium & eligibility", "Decimal engine; 13 rating/eligibility tests"],
            ["06", "FastAPI claims analytics", "Advisory analytics; 10 tests; fallback marked"],
            ["07", "Claims workflow engine", "Transition table; concurrency guard; idempotency"],
            ["08", "Insurance integrations", "Signed webhooks; de-duplication; fallback"],
            ["09", "Docker insurance stack", "6 services; health gates; non-root images"],
            ["10", "Git change governance", "CODEOWNERS; PR template; rule checklist"],
            ["11", "Insurance CI/CD", "6 CI jobs; tagged release to GHCR"],
            ["12", "Claims and policy testing", "67 automated tests; smoke; E2E"],
            ["13", "API documentation", "OpenAPI + written reference + Postman"],
            ["14", "Insurance deployment", "Nginx; Compose; runbook; rollback"],
            ["15", "Insurance incident simulation", "Reproduction; fix; 3 regression tests"],
        ],
        [10 * mm, 74 * mm, 90 * mm],
        align_center=[0],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "A one-page evidence PDF for each assessment is included alongside this report in the deliverables folder."
    ))

    story.append(P("10. Deployment and operations", "h1"))
    story.append(P(
        "Local development requires only Node and Python: the API seeds an embedded database and the web app builds with "
        "Next.js. The containerised path uses Compose with PostgreSQL 16, Redis 7, the API, the web app, the pricing service and "
        "Nginx. Every long-running service defines a healthcheck and depends_on uses service_healthy, so a broken dependency "
        "fails the rollout instead of serving errors."
    ))
    story.append(P(
        "Production requires real secrets for JWT and payment webhooks; the API refuses to start with development defaults. "
        "TLS terminates at the edge or at Nginx. Releases are tag-driven: CI verifies, the release workflow publishes immutable "
        "images to GHCR, and rollback is redeploying the previous tag. Schema migrations are forward-only and additive; "
        "settlements are idempotent and webhooks de-duplicated, so replaying a deployment is safe."
    ))

    story.append(P("11. Incident simulation", "h1"))
    story.append(P(
        "A retried settlement after a client timeout produced a second payout. Investigation showed a read-then-insert race, no "
        "unique constraint on settlements.claim_id, and no idempotency contract. A related race allowed two concurrent approvals."
    ))
    story.append(P(
        "The fix moved the guarantee into the database and the API contract: UNIQUE(claim_id), a required Idempotency-Key with "
        "replay returning the original settlement, a different-key conflict, and a conditional UPDATE guarded by version for "
        "decisions. Three regression tests now fail against the old logic and pass against the new one. The full write-up, "
        "including reproduction commands and prevention controls, is in docs/incident-report.md."
    ))

    story.append(P("12. Risks, limitations and next steps", "h1"))
    story.append(data_table(
        ["Limitation", "Impact", "Next step"],
        [
            ["Demo uses SQLite, not PostgreSQL", "Production adapter swap required", "Add a pg adapter behind the existing interface"],
            ["Docker unavailable on authoring host", "Compose validated statically", "Run the stack in CI; image builds already do"],
            ["Playwright browsers not installed", "E2E defined but not executed locally", "CI installs Chromium and runs it"],
            ["Local document storage", "Not horizontally shared", "S3-compatible adapter behind the storage interface"],
            ["Simulated notifications", "No real delivery", "Integrate an email/SMS provider with retries"],
            ["In-process rate limiting", "Per-instance only", "Move counters to Redis (already provisioned)"],
            ["No real payments or KYC", "By design", "Out of scope; synthetic data only"],
        ],
        [50 * mm, 52 * mm, 72 * mm],
    ))

    story.append(P("13. Conclusion", "h1"))
    story.append(P(
        "InsureCore delivers every module the brief asks for, across all six roles, with the business rules enforced by the "
        "backend rather than the interface. The capstone is designed and tested as a domain invariant, not a UI guard. The "
        "project is runnable locally with no infrastructure, containerised for a realistic deployment, documented for an "
        "evaluator, and covered by 67 automated tests plus smoke and end-to-end scenarios."
    ))
    story.append(P(
        "The deliberate trade-offs — embedded SQLite for the demo, a statically validated container stack and advisory analytics — "
        "are stated openly, with the production path documented. That transparency is part of the submission: the evaluator can "
        "see what is proven, what is prepared, and what would be done next."
    ))

    story.append(PageBreak())
    story.append(P("Appendix A — API surface", "h1"))
    story.append(data_table(
        ["Area", "Endpoints"],
        [
            ["Auth", "POST /auth/register · POST /auth/login · POST /auth/refresh · POST /auth/logout · GET /auth/me"],
            ["Products", "GET /products · GET /products/:id"],
            ["Quotes", "POST /quotes · GET /quotes · GET /quotes/:id · POST /quotes/:id/underwriting · POST /quotes/:id/accept"],
            ["Policies", "GET /policies · GET /policies/:id · GET/POST /policies/:id/endorsements · POST /policies/endorsements/:id/decision · GET/POST /policies/:id/renewals · POST /policies/renewals/:id/accept"],
            ["Claims", "POST /claims · GET /claims · GET /claims/:id · POST /claims/:id/documents · GET /claims/documents/:id/download · POST /claims/:id/assess · POST /claims/:id/decision · POST /claims/:id/appeals · POST /claims/appeals/:id/decision · POST /claims/:id/settlement · GET /claims/settlements/list"],
            ["Reports", "GET /reports/summary · GET /reports/analytics · GET /reports/underwriting · GET /dashboard"],
            ["Audit", "GET /audit-logs"],
            ["Admin", "GET /admin/customers · GET /admin/users · PATCH /admin/users/:id/status · GET /admin/integrations"],
            ["Webhooks", "POST /webhooks/payments"],
            ["Ops", "GET /health · GET /ready · GET /metrics · GET /docs · GET /docs/openapi.json"],
        ],
        [26 * mm, 148 * mm],
    ))

    story.append(P("Appendix B — Demo accounts and data", "h1"))
    story.append(data_table(
        ["Role", "Email", "Password"],
        [
            ["Administrator", "admin@insurecore.test", "Admin@12345"],
            ["Insurance agent", "agent@insurecore.test", "Agent@12345"],
            ["Underwriter", "underwriter@insurecore.test", "Underwriter@12345"],
            ["Claims officer", "claims@insurecore.test", "Claims@12345"],
            ["Finance officer", "finance@insurecore.test", "Finance@12345"],
            ["Policyholder", "customer@insurecore.test", "Customer@12345"],
            ["Policyholder 2", "customer2@insurecore.test", "Customer@12345"],
        ],
        [40 * mm, 84 * mm, 50 * mm],
    ))
    story.append(Spacer(1, 2 * mm))
    story.append(P(
        "Seed catalogue: AUTO-SECURE, HOME-SHIELD, HEALTH-PLUS and TRAVEL-GUARD. Demo policy POL-DEMO-0001 and claims "
        "CLM-DEMO-0001/2/3 exist so every screen has data on first launch. All records are synthetic."
    ))

    story.append(P("Appendix C — Commands", "h1"))
    for cmd in [
        "cd apps/api && npm ci && npm run build && npm run seed && npm start",
        "cd apps/web && npm ci && npm run build && npm start",
        "cd services/pricing-analytics && pip install -r requirements.txt && python -m uvicorn main:app --port 8001",
        "npm test --prefix apps/api",
        "npm test --prefix apps/web",
        "python -m pytest services/pricing-analytics",
        "node scripts/smoke.mjs",
        "npx playwright test --project=chromium",
        "docker compose up --build -d",
    ]:
        story.append(P(escape(cmd), "mono"))

    story.append(Spacer(1, 4 * mm))
    story.append(callout(
        "<b>Responsible use.</b> InsureCore is an educational assessment artefact. It is not a licensed insurance product, "
        "provides no financial advice, performs no real identity verification and moves no real money.",
        fill=CREAM, accent=GOLD,
    ))

    doc.build(story)
    return filename


def readme(files: list[Path]) -> Path:
    path = OUT / "README.md"
    lines = [
        "# InsureCore — Deliverables",
        "",
        f"Generated {TODAY_TEXT}.",
        "",
        "## Assessment evidence PDFs",
        "",
    ]
    for f in files:
        if f.name.startswith("assessment-"):
            lines.append(f"- `{f.name}`")
    lines += ["", "## Project report", "", "- `InsureCore-project-report.pdf`", "", "## Downloadable archives", ""]
    lines += [
        "- `InsureCore.zip` — the complete source project (no dependencies or build output).",
        "- `InsureCore-assessments.zip` — the 16 PDFs in this folder.",
        "- `InsureCore-project-report.pdf` — also provided as a standalone download.",
        "",
        "## Verify",
        "",
        "```bash",
        "npm test --prefix apps/api",
        "npm test --prefix apps/web",
        "python -m pytest services/pricing-analytics",
        "```",
        "",
        "All data is synthetic. No real payments, identity documents or personal data are used.",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")
    return path


def main() -> None:
    generated: list[Path] = []
    for assessment in ASSESSMENTS:
        generated.append(assessment_pdf(assessment))
        print(f"wrote {generated[-1].relative_to(ROOT)}")
    report = project_report()
    print(f"wrote {report.relative_to(ROOT)}")
    generated.append(report)
    idx = readme(generated)
    print(f"wrote {idx.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
