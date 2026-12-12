# InsureCore

**Digital Insurance Policy, Underwriting & Claims Management Platform**

InsureCore is a complete, runnable insurance platform built for Project 12 of the Technical Skills Evaluation cohort. It covers the full policy lifecycle for synthetic customers: quotes, products and coverage, policy issuance, endorsements, renewals, claims with evidence and assessment, appeals, settlement and an immutable audit trail. Every decision is enforced by the backend — the UI only reflects it.

> **Synthetic data only.** No real customers, identity documents, cards or payments are used anywhere in this project. All "payments" are sandbox simulations.

---

## 1. What is included

| Area | Technology | Location |
| --- | --- | --- |
| Web frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS | `apps/web` |
| REST API | Node.js + Express 4, TypeScript, Zod, JWT/RBAC | `apps/api` |
| Rating, eligibility & analytics | Python 3.12, FastAPI, Pydantic, Decimal, pytest | `services/pricing-analytics` |
| Demo database | Embedded `node:sqlite` (zero-install, seeded) | `apps/api/src/db` |
| Production schema | PostgreSQL 16 DDL, triggers, partial indexes | `database/schema.postgres.sql` |
| Container stack | Dockerfiles, Compose (Postgres, Redis, API, web, pricing, Nginx) | root, `deploy/` |
| CI/CD | GitHub Actions: tests, builds, image builds, Playwright, security scan, release | `.github/workflows` |
| Tests | Vitest/Supertest (API), Vitest/RTL (web), pytest (Python), Playwright (E2E) | co-located |
| Documentation | Architecture, database, API, deployment, assessment map, test report, incident report | `docs/` |
| Deliverables | 15 assessment evidence PDFs + project report PDF | `deliverables/` |

### The 15 mandatory assessments

1. Insurance frontend
2. Insurance backend APIs
3. Insurance database
4. Insurance access security
5. Python premium & eligibility engine
6. FastAPI claims analytics
7. Claims workflow engine
8. Insurance integrations
9. Docker insurance stack
10. Git change governance
11. Insurance CI/CD
12. Claims and policy testing
13. Insurance API documentation
14. Insurance deployment
15. Insurance incident simulation

The mapping of each assessment to code, tests and evidence is in [`docs/assessments.md`](docs/assessments.md), and a one-page evidence PDF per assessment is in `deliverables/`.

---

## 2. Quick start (local, no Docker required)

### Prerequisites

- **Node.js 24+** (the API uses the built-in `node:sqlite`; this project was verified on Node 26)
- **Python 3.11+**
- npm 10+

### 2.1 API

```bash
cd apps/api
npm install
npm run seed          # creates ./insurecore.db and loads synthetic demo data
npm run dev           # http://localhost:4000
```

Health checks: `GET http://localhost:4000/health` and `/ready`.
Interactive API docs: `http://localhost:4000/docs` (Swagger UI and OpenAPI JSON at `/docs/openapi.json`).

### 2.2 Python rating & analytics service (optional but recommended)

```bash
cd services/pricing-analytics
python -m venv .venv
.\.venv\Scripts\activate        # Windows
# source .venv/bin/activate     # macOS/Linux
pip install -r requirements.txt
python -m uvicorn main:app --port 8001
```

If the Python service is unavailable, the API automatically falls back to a deterministic TypeScript rating engine, and the analytics response marks its `source` as `fallback` so the degradation is never hidden.

### 2.3 Web frontend

```bash
cd apps/web
npm install
npm run dev           # http://localhost:3000
```

Set `NEXT_PUBLIC_API_URL` if the API is not at `http://localhost:4000/api/v1`.

### 2.4 Everything at once (from the repo root)

```bash
npm run dev:py     # terminal 1
npm run dev:api    # terminal 2
npm run dev:web    # terminal 3
```

---

## 3. Demo accounts

All passwords are hashed with scrypt in the seed. These accounts exist **only** in synthetic demo data.

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@insurecore.test` | `Admin@12345` |
| Insurance agent | `agent@insurecore.test` | `Agent@12345` |
| Underwriter | `underwriter@insurecore.test` | `Underwriter@12345` |
| Claims officer | `claims@insurecore.test` | `Claims@12345` |
| Finance officer | `finance@insurecore.test` | `Finance@12345` |
| Policyholder | `customer@insurecore.test` | `Customer@12345` |
| Policyholder 2 | `customer2@insurecore.test` | `Customer@12345` |

Seed catalogue: `AUTO-SECURE`, `HOME-SHIELD`, `HEALTH-PLUS`, `TRAVEL-GUARD`. A demo policy `POL-DEMO-0001` and three demo claims `CLM-DEMO-0001/2/3` are created so every screen has data on first launch.

### Suggested demo walkthrough

1. Sign in as **customer**, open **Quotes → New quote**, pick a product, request a quote, accept it, and a policy is issued.
2. Open the policy, request an **endorsement**; sign in as **underwriter** to approve it. Generate a renewal offer and accept it.
3. File a **claim** with a claim form and invoice; sign in as **claims officer**, record an assessment and approve.
4. Sign in as **finance officer** and settle the claim. Press pay again — the settlement is returned idempotently, never doubled.
5. Submit the same claim again — duplicate detection rejects it at submission.
6. Sign in as **admin** to inspect the append-only **audit trail**, **users** and **integrations**.

---

## 4. Test commands

```bash
# From the repository root
npm run test:api     # Vitest + Supertest — 27 tests
npm run test:web     # Vitest + React Testing Library — 17 tests
npm run test:py      # pytest — 23 tests
npm run test         # all three suites
npm run test:e2e     # Playwright critical flows (needs API + web running)
```

A captured, dated result table is kept in [`docs/test-report.md`](docs/test-report.md).

---

## 5. The capstone guarantee — a claim cannot be approved or paid twice

This is the domain-specific challenge and it is enforced at four independent layers:

1. **Duplicate claim detection** at submission: same policy + incident date + claim type + amount within the duplicate window is rejected with `409`.
2. **Optimistic concurrency** on decisions: `UPDATE claims SET ... WHERE id = ? AND status = 'under_review' AND version = ?`. The loser of a concurrent decision receives `409`, never a second approval.
3. **Unique settlement per claim**: `settlements.claim_id` is `UNIQUE` in both SQLite and PostgreSQL. A second settlement attempt fails at the database.
4. **Idempotency keys**: `POST /claims/:id/settlement` requires an `Idempotency-Key`. Replaying the same key returns the original settlement. A *different* key against an already-settled claim returns `409`.

Eligibility is checked against policy effective/expiry dates, waiting period, selected coverage, exclusions and documented business rules (`rules-2026.1`) before a claim can move to `approved`. See [`docs/incident-report.md`](docs/incident-report.md) for the reproduction, root cause and regression test of the duplicate-settlement incident.

---

## 6. Repository layout

```text
InsureCore/
├── apps/
│   ├── api/                 Express API, SQLite demo DB, OpenAPI, tests
│   └── web/                 Next.js app: marketing site + role-aware console
├── services/
│   └── pricing-analytics/   FastAPI rating + claims analytics, pytest, benchmark
├── database/
│   └── schema.postgres.sql  Production PostgreSQL 16 schema
├── deploy/                  Nginx reverse proxy config
├── docs/                    Architecture, DB, API, deployment, assessments, tests, incident
├── deliverables/            Generated assessment PDFs + project report PDF
├── scripts/                 Smoke test, PDF generators, packaging
├── e2e/                     Playwright critical-flow specs
├── .github/                 CI/CD, CODEOWNERS, PR template
├── docker-compose.yml
└── package.json             Root scripts
```

---

## 7. Documentation index

- [Architecture](docs/architecture.md) — components, request flow, design decisions, known limitations
- [Database](docs/database.md) — ER model, tables, constraints, indexes, audit immutability
- [API reference](docs/api.md) — endpoints, auth, error envelope, examples
- [Security](docs/security.md) — RBAC matrix, record-level checks, secrets, document access
- [Deployment](docs/deployment.md) — Docker Compose, TLS, operations, rollback
- [Assessment map](docs/assessments.md) — every assessment → code → test → evidence
- [Test report](docs/test-report.md) — captured results
- [Incident report](docs/incident-report.md) — duplicate settlement incident (Assessment 15)

---

## 8. Responsible use

This repository is an educational assessment artefact. It is not a licensed insurance product, does not provide financial advice, performs no real identity verification, and moves no real money. Do not load real personal or health data into it.
