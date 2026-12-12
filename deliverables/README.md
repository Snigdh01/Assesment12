# InsureCore — Deliverables

Generated 12 December 2026.

## Assessment evidence PDFs

- `assessment-01-insurance-frontend.pdf`
- `assessment-02-insurance-backend-apis.pdf`
- `assessment-03-insurance-database.pdf`
- `assessment-04-insurance-access-security.pdf`
- `assessment-05-python-premium-and-eligibility-engine.pdf`
- `assessment-06-fastapi-claims-analytics.pdf`
- `assessment-07-claims-workflow-engine.pdf`
- `assessment-08-insurance-integrations.pdf`
- `assessment-09-docker-insurance-stack.pdf`
- `assessment-10-git-change-governance.pdf`
- `assessment-11-insurance-ci-cd.pdf`
- `assessment-12-claims-and-policy-testing.pdf`
- `assessment-13-insurance-api-documentation.pdf`
- `assessment-14-insurance-deployment.pdf`
- `assessment-15-insurance-incident-simulation.pdf`

## Project report

- `InsureCore-project-report.pdf`

## Downloadable archives

- `InsureCore.zip` — the complete source project (no dependencies or build output).
- `InsureCore-assessments.zip` — the 16 PDFs in this folder.
- `InsureCore-project-report.pdf` — also provided as a standalone download.

## Verify

```bash
npm test --prefix apps/api
npm test --prefix apps/web
python -m pytest services/pricing-analytics
```

All data is synthetic. No real payments, identity documents or personal data are used.
