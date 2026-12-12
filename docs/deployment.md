# InsureCore — Deployment

Two supported paths: **local** (no Docker) and **containerised** (Docker Compose). Production notes follow.

## 1. Local deployment

```bash
# API
cd apps/api && npm ci && npm run build && npm run seed && npm start   # :4000

# Web
cd apps/web && npm ci && npm run build && npm start                    # :3000

# Pricing service (optional)
cd services/pricing-analytics && pip install -r requirements.txt
python -m uvicorn main:app --host 0.0.0.0 --port 8001
```

Environment: copy `.env.example` to `.env` at the repo root (API reads its own environment). Minimum for local development:

```dotenv
NODE_ENV=development
PORT=4000
DATABASE_PATH=./insurecore.db
STORAGE_DIR=./storage
JWT_SECRET=dev-only-change-me-please-64-characters-minimum
PAYMENT_WEBHOOK_SECRET=dev-only-whatsapp-style-secret
PYTHON_SERVICE_URL=http://127.0.0.1:8001
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
```

## 2. Containerised stack

```bash
cp .env.example .env
# set POSTGRES_PASSWORD, JWT_SECRET, PAYMENT_WEBHOOK_SECRET
docker compose up --build -d
docker compose ps
```

Services:

| Service | Port (internal) | Notes |
| --- | --- | --- |
| `nginx` | 80 → host `8080` | Single entry point; `/` → web, `/api` → API |
| `web` | 3000 | Next.js standalone, non-root |
| `api` | 4000 | Express, `/data` volume for DB + storage |
| `pricing` | 8001 | FastAPI rating + analytics, non-root |
| `postgres` | 5432 | PostgreSQL 16, schema auto-applied from `database/schema.postgres.sql` |
| `redis` | 6379 | Reserved for rate limiting / jobs |

Open `http://localhost:8080`. Health: `/health`, `/ready`, `/proxy-health`.

All services define `healthcheck`s; `depends_on` uses `condition: service_healthy`, so a broken dependency fails the rollout instead of serving errors.

## 3. Production configuration

Set at minimum:

| Variable | Requirement |
| --- | --- |
| `NODE_ENV` | `production` |
| `JWT_SECRET` | ≥ 64 random characters, from a secret manager |
| `PAYMENT_WEBHOOK_SECRET` | Independent random value |
| `DATABASE_URL` | PostgreSQL DSN (for the production adapter) |
| `POSTGRES_PASSWORD` | Strong, not the example |
| `PYTHON_SERVICE_URL` | Internal service DNS (`http://pricing:8001`) |
| `NEXT_PUBLIC_API_URL` | `/api/v1` behind the proxy (build arg) |
| `STORAGE_DRIVER` | `local` today; S3-compatible adapter is isolated for swap |
| `HTTP_PORT` | Host port for Nginx (default 8080) |

The API refuses to start in production if required secrets are missing or still set to a development default.

### TLS

Terminate TLS at a managed load balancer / ingress or add certificates to Nginx and redirect `:80 → :443`. `deploy/nginx.conf` already sets HSTS-compatible security headers, disables server tokens, limits body size to 12 MB and proxies with keepalive.

### Database

1. Provision PostgreSQL 16 with automated backups and PITR.
2. Apply `database/schema.postgres.sql` (Compose does this on first boot via `docker-entrypoint-initdb.d`; outside Compose run `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/schema.postgres.sql`).
3. Enable connection pooling (PgBouncer or managed pooler).
4. Restrict network access to the API and migration runner only.

## 4. Release process

1. Merge to `main` — CI runs Python tests, API build+tests, web tests+build, security scans, container builds and Playwright.
2. Tag `vX.Y.Z` — the release workflow re-verifies, pushes images to `ghcr.io/<repo>/{api,web,pricing}:<tag>` and creates a GitHub release.
3. Deploy the pinned tag. Never deploy `latest` to production.
4. Apply schema migrations before starting new API instances.

## 5. Operations

| Task | Command / signal |
| --- | --- |
| Liveness | `GET /health` |
| Readiness | `GET /ready` (DB reachable) |
| Metrics | `GET /metrics` |
| Logs | `docker compose logs -f api` (structured, includes request id) |
| Backup (demo) | copy the `api-data` volume / `insurecore.db` |
| Backup (prod) | managed PostgreSQL snapshots + WAL archiving |
| Scale web/api | horizontal behind Nginx; API is stateless apart from the DB and storage |

## 6. Rollback

- **Images:** redeploy the previous tag; containers are immutable.
- **Schema:** migrations are forward-only and additive. A destructive change requires a new expand/contract migration pair planned in advance. Never edit an applied migration.
- **Data:** restore from the last verified snapshot; replay is safe because settlements are idempotent and webhooks de-duplicated.
- **Feature flag:** the Python service can be disabled by pointing `PYTHON_SERVICE_URL` at an unreachable host; the deterministic TS fallback keeps quoting and analytics available and marks the response `source: fallback`.

## 7. Smoke verification after deploy

```bash
node scripts/smoke.mjs                     # full lifecycle against localhost:4000
npx playwright test --project=chromium     # UI critical flows
```

Both are also part of CI.
