# Cloud-Based Inventory & Warehouse Management System

A three-tier warehouse inventory platform built as a university DevOps project, with end-to-end automation using ten DevOps tools.

**Current status:** Stage 1 (the application) and the Jenkins CI/CD pipeline are implemented and verified locally. Remaining DevOps stages are added next, one stage at a time.

## What works now

- JWT administrator login (Argon2 password hashing, protected API routes)
- Dashboard: product/category/supplier counts, stock units, inventory value, today's movements, low-stock list, recent transactions
- Products: create, edit, soft-delete, reactivate, search, filter, sort, paginate
- Categories and suppliers: full CRUD with safe-delete protection
- Stock In: atomic receipt with weighted-average cost calculation
- Stock Out: atomic issue with PostgreSQL row lock and a "never below zero" rule
- Low-stock alerts: reorder level per product, live notification bell, filterable list
- Transaction history: immutable audit trail with filters, search, date range, pagination
- Reports: valuation, category breakdown, daily movement chart, top movers, low-stock exposure, CSV export
- React + Nginx frontend, FastAPI backend, PostgreSQL 16, Alembic migrations
- Multi-stage Dockerfiles, Docker Compose, and a local database volume

## Architecture

```text
Browser
   │  HTTP :3000 (local) / HTTPS (AWS)
   ▼
Frontend container (Nginx :8080)
   ├── serves React static build (SPA fallback)
   └── proxies /api/* ──► Backend container (FastAPI :8000)
                               │  SQL :5432 (Docker network only)
                               ▼
                        PostgreSQL 16 + persistent volume
```

In AWS the same containers run on K3s (EC2), with Helm, Jenkins, SonarQube, Prometheus and Grafana added in later stages. See [documentation/architecture.md](documentation/architecture.md).

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, HTML, CSS, JavaScript, Nginx (unprivileged) |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic v2, PyJWT, Argon2, Alembic |
| Database | PostgreSQL 16 |
| Containers | Docker multi-stage builds, Docker Compose |
| Cloud / DevOps (next stages) | AWS EC2, K3s, Terraform, Ansible, Jenkins, SonarQube, Helm, Prometheus, Grafana, Trivy |

## Repository layout

```text
.
├── backend/            # FastAPI app, tests, Alembic, Dockerfile
├── frontend/           # React app, Nginx config, Dockerfile
├── database/           # Database notes (migrations live in backend/alembic)
├── docker-compose.yml  # Local three-tier stack
├── .env.example        # Environment template
├── documentation/      # Architecture and Stage 1 runbook
├── terraform/          # Stage 3 — AWS infrastructure as code
├── ansible/            # Stage 4 — server configuration
├── jenkins/            # Jenkins image, plugins, JCasC, SonarQube stack, setup guide
├── kubernetes/         # Stage 6 — manifests and scaling demos
├── helm/               # Stage 7 — charts and environment values
└── monitoring/         # Stage 8 — Prometheus rules and Grafana dashboards
```

## Run locally with Docker (recommended)

**Prerequisites:** Docker Desktop with WSL2 backend running.

```bash
cp .env.example .env
# Edit .env: change POSTGRES_PASSWORD, JWT_SECRET_KEY and ADMIN_PASSWORD
docker compose up --build -d
docker compose ps
```

Open:

| URL | Service |
|---|---|
| http://localhost:3000 | StockFlow web application |
| http://localhost:8000/docs | FastAPI Swagger UI |
| http://localhost:8000/api/v1/health | API + database health check |

Sign in with `ADMIN_USERNAME` and `ADMIN_PASSWORD` from `.env`. With `SEED_DEMO_DATA=true`, the first start creates 4 categories, 3 suppliers, 14 products and 30 days of transactions.

Useful commands:

```bash
docker compose logs -f backend     # follow API logs
docker compose down                # stop, keep database volume
docker compose down -v             # stop and delete database data (destructive)
```

## Run locally with PostgreSQL (Windows, no Docker)

The project uses a self-contained PostgreSQL 19 cluster on `127.0.0.1:5433`, with data stored in `.pgdata/` (git-ignored). The existing PostgreSQL service on port `5432` is not touched.

`.env` is already configured for this cluster: database `warehouse`, user `warehouse`, password `warehouse_local_dev_2026`.

**Start PostgreSQL after a reboot** (it is already running now):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\dell\Desktop\Deveops project\database\start_postgres.ps1"
```

To stop it: `database\stop_postgres.ps1`. First-time initialization (already done on this machine): `database\init_postgres.ps1`.

**Backend (PowerShell window 1):**

```powershell
cd "C:\Users\dell\Desktop\Deveops project\backend"
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

The backend reads `DATABASE_URL`, admin credentials and `SEED_DEMO_DATA` from the project-root `.env`.

**Frontend (PowerShell window 2):**

```powershell
cd "C:\Users\dell\Desktop\Deveops project\frontend"
$env:Path = "C:\Users\dell\Desktop\Deveops project\.tools\node-v22.24.0-win-x64;$env:Path"
npm.cmd run dev
```

Open http://localhost:5173. Vite proxies `/api` to `http://127.0.0.1:8000`.

To reset demo data, stop the backend, run `database\stop_postgres.ps1`, delete the `.pgdata` folder, run `database\init_postgres.ps1`, then run `alembic upgrade head` and start the backend again.

**SQLite fallback (no PostgreSQL):** override `$env:DATABASE_URL = "sqlite:///./inventory.db"` before starting Uvicorn.

## Tests

```bash
# Backend — 22 tests
cd backend
.venv/Scripts/python -m pytest -q

# Frontend — 8 tests + production build
cd frontend
npm test
npm run build
```

## CI/CD with Jenkins

A Dockerized Jenkins controller, SonarQube, and the declarative pipeline are included. Full setup, credentials, GitHub webhook, and troubleshooting instructions are in [jenkins/README.md](jenkins/README.md).

```powershell
cd "C:\Users\dell\Desktop\Deveops project\jenkins"
docker compose up -d --build
```

- Jenkins: http://localhost:8080 (`admin` / password from `jenkins/.env` — copy `jenkins/.env.example` and set `JENKINS_ADMIN_PASSWORD` before the first start)
- SonarQube: http://localhost:9000 (`admin` / `admin` on first start)
- Job: Pipeline from SCM, repository URL of your GitHub repo, branch `*/main`, script path `Jenkinsfile`

The root [`Jenkinsfile`](Jenkinsfile) runs: checkout → backend pytest (22 tests) → frontend Vitest + Vite build → SonarQube analysis and quality gate → Docker build with immutable `<build>-<short-sha>` tag → Trivy image scan → optional registry push → optional Helm deploy. Push and deploy are controlled by build parameters and require `dockerhub-credentials` and `kubeconfig` credentials plus the Helm chart.

## Verification status

| Check | Result |
|---|---|
| Backend pytest suite (SQLite test database) | Passed — 22 tests |
| Alembic `upgrade head` + `alembic check` | Passed — no model/migration drift |
| Frontend Vitest suite (including login → dashboard flow) | Passed — 8 tests |
| Frontend production build | Passed — 53 modules, ~249 kB JS |
| Live smoke test: backend + built frontend + proxy | Passed — login, dashboard, stock in, oversell rejection (409), stock out, reports |
| Docker Compose runtime (PostgreSQL 16 + backend + Nginx frontend) | Passed — all 3 containers healthy; login, dashboard, stock in, oversell rejection (409), stock out, reports verified through `http://localhost:3000` |
| Jenkins pipeline (Dockerized Jenkins + SonarQube + Trivy) | Passed — build #6: backend 22 tests, frontend tests + production build, SonarQube quality gate `OK` (coverage 56.8%, duplication 0.7%, 0 vulnerabilities), images tagged with `<build>-<sha>`, Trivy scanned. Failure path verified: build #5 failed with `SonarQube quality gate failed with status: ERROR` when the coverage threshold was raised above the actual value. `Push Images` and `Deploy with Helm` skipped by design until registry credentials and Helm chart exist |

## Security notes

- Never commit `.env`, Terraform state, kubeconfig, or private keys; they are in `.gitignore`.
- Change all example secrets. In `ENVIRONMENT=production` the backend refuses to start with the default JWT secret or admin password.
- PostgreSQL is bound to `127.0.0.1` in Compose and will be ClusterIP-only in Kubernetes.
- Jenkins, SonarQube, PostgreSQL and the Kubernetes API will not be exposed publicly in AWS.

## Roadmap

| Stage | Scope | Status |
|---|---|---|
| 1 | Working three-tier application + local Docker Compose | Done — verified locally with Docker Desktop (WSL2) |
| 2 | GitHub repository, branches, PR workflow, commit conventions | Next |
| 3 | Terraform: VPC, subnets, security groups, EC2, S3/DynamoDB state | Planned |
| 4 | Ansible: hardening, Docker, K3s server/agents, Jenkins host | Planned |
| 5 | Jenkins + SonarQube + Trivy pipeline | Done locally — verified with Dockerized Jenkins + SonarQube; registry push and Helm deploy stages wired and enabled via parameters |
| 6 | Kubernetes manifests, probes, HPA, self-healing demos | Planned |
| 7 | Helm charts and environment values | Planned |
| 8 | Prometheus + Grafana dashboards and alerts | Planned |
| 9 | AWS deployment, rollback/scaling demos, final report | Planned |
