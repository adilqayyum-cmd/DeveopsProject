# Architecture & Infrastructure Design

## 1. Three-tier architecture

| Tier | Components | Responsibility |
|---|---|---|
| Presentation | React 18 SPA served by Nginx (unprivileged, port 8080) | UI, client-side routing, `/api` reverse proxy, security headers |
| Application | FastAPI + Uvicorn, SQLAlchemy 2, Pydantic v2, PyJWT, Argon2 | REST API, JWT auth, validation, stock business rules, reports |
| Data | PostgreSQL 16 + Alembic migrations | Durable storage, constraints, row-level locking, audit trail |

Local Docker Compose uses two networks: `data_net` (db + backend) and `app_net` (backend + frontend). The frontend cannot reach the database. PostgreSQL is published only on `127.0.0.1` and stores data in the named volume `stockflow_postgres_data`.

## 2. Core data model

```text
users 1 ─── * stock_transactions * ─── 1 products * ─── 1 categories
                                            │
                                            └── 0..1 suppliers
```

- `products.quantity_on_hand` is never accepted from create/update payloads; it starts at 0 and changes only through stock movements.
- `stock_transactions` is append-only. Each row stores type (`IN`/`OUT`), quantity, previous quantity, new quantity, cost snapshot, reference, note, user and timestamp.
- Low stock means `quantity_on_hand <= reorder_level` for an active product.
- Soft delete (`products.is_active=false`) preserves transaction history; categories/suppliers in use cannot be deleted (HTTP 409).
- Full column list: `backend/app/models.py` and `backend/alembic/versions/0001_initial.py`.

## 3. Stock consistency

**Stock Out** runs inside one database transaction:

1. `SELECT ... FROM products WHERE id = :id FOR UPDATE` locks the product row.
2. If `requested > quantity_on_hand`, return HTTP 409 and roll back.
3. Otherwise update `quantity_on_hand` and insert the `OUT` transaction, then commit.

Concurrent stock-out requests for the same product are serialized by PostgreSQL. The database also enforces `CHECK (quantity_on_hand >= 0)` and `CHECK (new_quantity >= 0)`.

**Stock In** adds quantity and updates `cost_price` with the weighted average when a unit cost is supplied:

```text
new_cost = (previous_qty * old_cost + received_qty * unit_cost) / (previous_qty + received_qty)
```

SQLite is used only for fast automated tests; it ignores `FOR UPDATE`. Concurrency will be demonstrated against PostgreSQL once Docker is running.

## 4. API overview (`/api/v1`)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me` |
| Categories | `GET/POST /categories`, `PUT/DELETE /categories/{id}` |
| Suppliers | `GET/POST /suppliers`, `PUT/DELETE /suppliers/{id}` |
| Products | `GET/POST /products`, `GET /products/options`, `GET/PUT/DELETE /products/{id}` |
| Stock | `POST /stock/in`, `POST /stock/out`, `GET /stock/low-stock` |
| Transactions | `GET /transactions` (type, product, date range, search, pagination) |
| Dashboard | `GET /dashboard/summary` |
| Reports | `GET /reports/overview?days=7|30|90` |
| Health | `GET /health`, `GET /api/v1/health` |

All routes except login and health require `Authorization: Bearer <token>`. Swagger UI is available at `/docs` outside production.

## 5. Target AWS topology (Stages 3–4)

Region `us-east-1`, VPC `10.20.0.0/16`, cost-conscious K3s instead of EKS.

| Role | Instance | Subnet | Notes |
|---|---|---|---|
| CI/CD | 1 × `t3.large` (2 vCPU, 8 GB) | Public | Jenkins, SonarQube, optional Trivy, Nginx TLS proxy |
| K3s server | 1 × `t3.medium` (2 vCPU, 4 GB) | Private | Control plane, Traefik ingress |
| K3s application node | 1 × `t3.medium` | Private | frontend, backend (HPA), PostgreSQL + PVC |
| K3s monitoring node | 1 × `t3.medium` | Private, labeled/tainted | Prometheus, Grafana, Alertmanager |
| NAT instance | 1 × `t3.micro` | Public | Outbound internet for private nodes; cheaper than NAT Gateway |

Approximate on-demand cost: **~$175/month** (compute ~$159, public IPv4 ~$7, EBS ~$8, state bucket <$2). Prices are planning estimates and must be checked with the AWS Pricing Calculator. Stopping instances between work sessions reduces cost substantially.

Security plan:

- Public listener is HTTPS on the CI/CD host only. Jenkins UI is protected by basic auth and an admin IP allowlist; only `/github-webhook/` is publicly reachable.
- SonarQube, PostgreSQL, Kubernetes API, Prometheus and Grafana are never open to `0.0.0.0/0`.
- PostgreSQL is a ClusterIP Service backed by a PersistentVolumeClaim; database data never lives in container storage.
- SSH restricted to `admin_cidr` (or replaced by SSM Session Manager).

Terraform layout (Stage 3): reusable modules for network, security and compute; S3 backend with versioning/encryption and DynamoDB locking; separate state keys per environment; state files and real `tfvars` never committed.

Ansible layout (Stage 4): roles `common`, `docker`, `k3s_server`, `k3s_agent`, `jenkins`, `sonarqube`, `nat`; idempotent playbooks; secrets via Ansible Vault / Jenkins credentials.

## 6. DevOps workflow (Stages 5–8)

```text
git push → GitHub webhook → Jenkins
  → checkout → backend tests → frontend tests/build
  → SonarQube analysis + Quality Gate
  → Docker build (immutable SHA tag) → Trivy scan (optional)
  → push to Docker Hub / GHCR
  → helm upgrade --install --atomic
  → K3s rolling update → Prometheus scrape → Grafana dashboards/alerts
```

Terraform and Ansible run in a separate infrastructure pipeline or controlled setup process, not on every application commit.

## 7. Kubernetes workload plan (Stages 6–7)

| Workload | Kind | Replicas | Probes | Resources (requests → limits) |
|---|---|---|---|---|
| frontend | Deployment | 2 | `/healthz` on 8080 | 50m/128Mi → 200m/256Mi |
| backend | Deployment | 2–5 (HPA 60% CPU) | `/api/v1/health` | 100m/256Mi → 500m/512Mi |
| postgres | StatefulSet | 1 | `pg_isready` | 250m/256Mi → 500m/512Mi |
| prometheus | StatefulSet | 1 | HTTP | 200m/512Mi → 500m/1Gi |
| grafana | Deployment | 1 | `/api/health` | 100m/128Mi → 300m/256Mi |

Planned demonstrations: pod self-healing, HPA under load, rolling update, `helm rollback`, persistent database volume surviving pod deletion, automated pipeline failure on SonarQube quality gate, Terraform recreate, Ansible re-run idempotence.

## 8. Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| K3s on EC2 instead of EKS | No control-plane fee, small footprint, shows Kubernetes fundamentals | Self-managed control plane |
| Nginx proxies `/api` | Single origin, no CORS, backend stays internal | Frontend and backend share a network |
| Row lock + DB check constraints | Strong stock consistency without app-level mutexes | PostgreSQL-specific guarantee |
| Soft-delete products | Keeps audit history intact | Deleted items remain in the database |
| JWT in `localStorage` | Simple SPA auth for a student project | XSS-sensitive; httpOnly cookie is a future enhancement |
| NAT instance instead of NAT Gateway | ~$7/month vs ~$32/month | Single point of failure, lower throughput |
