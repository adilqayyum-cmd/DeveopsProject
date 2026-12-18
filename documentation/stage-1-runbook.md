# Stage 1 Runbook — Application

This runbook explains how to run, test and verify the Stage 1 application.

## 1. Prerequisites

- Git
- Python 3.11 or 3.12
- Node.js 20+ and npm (for frontend development/build outside Docker)
- Docker Desktop with WSL2 backend (for the PostgreSQL stack)

## 2. Run with Docker Compose (recommended)

Execute from the repository root.

```bash
cp .env.example .env
```

Edit `.env` and set strong values for `POSTGRES_PASSWORD`, `JWT_SECRET_KEY` and `ADMIN_PASSWORD`. Keep the local database password free of `@ : / ? # %` characters because Compose builds `DATABASE_URL` from it.

```bash
docker compose up --build -d
docker compose ps
```

Expected result: `db`, `backend` and `frontend` are `running` and then `healthy`; `db` and `backend` ports are bound to `127.0.0.1` only; `frontend` maps `0.0.0.0:3000->8080`.

Verify:

```bash
curl http://localhost:8000/api/v1/health
# {"status":"ok","database":"ok","service":"Warehouse Inventory API","version":"1.0.0","environment":"development"}

curl -I http://localhost:3000
# HTTP/1.1 200 OK

curl http://localhost:3000/api/v1/health
# same JSON, proving Nginx proxies /api to the backend
```

Open http://localhost:3000 and sign in with `ADMIN_USERNAME` / `ADMIN_PASSWORD` from `.env`.

Check logs if a container is unhealthy:

```bash
docker compose logs --tail=100 db
docker compose logs --tail=100 backend
docker compose logs --tail=100 frontend
```

Stop:

```bash
docker compose down        # keeps database data
docker compose down -v     # deletes database data (destructive)
```

## 3. Run without Docker

### Backend

From `backend/` in Git Bash:

```bash
python -m venv .venv
source .venv/Scripts/activate
pip install -r requirements-dev.txt
DATABASE_URL="sqlite:///./inventory.db" SEED_DEMO_DATA=true uvicorn app.main:app --reload --port 8000
```

PowerShell equivalent for the last line:

```powershell
$env:DATABASE_URL = "sqlite:///./inventory.db"
$env:SEED_DEMO_DATA = "true"
uvicorn app.main:app --reload --port 8000
```

Default administrator when no `.env` is present: `admin` / `ChangeMe123!` (development only).

### Frontend

From `frontend/`:

```bash
npm install
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` to `http://127.0.0.1:8000`.

## 4. Automated checks

```bash
# Backend (from backend/)
.venv/Scripts/python -m pytest -q
DATABASE_URL="sqlite:///./check.db" .venv/Scripts/alembic.exe upgrade head
DATABASE_URL="sqlite:///./check.db" .venv/Scripts/alembic.exe check
rm -f check.db

# Frontend (from frontend/)
npm test
npm run build
```

Expected:

- `22 passed`
- Alembic upgrades to `0001_initial` and prints `No new upgrade operations detected.`
- `Test Files 3 passed`, `Tests 8 passed`
- Vite build succeeds and writes `dist/`

## 5. Verification log (actual results in the build environment)

Environment at build time: Windows 11, Git Bash, Python 3.11.9. Node.js 22.24.0 was downloaded into the git-ignored `.tools/` folder for the frontend checks. Docker Desktop and WSL were **not** detected, so PostgreSQL/Compose runtime checks remain open.

| Check | Result |
|---|---|
| `pytest -q` | **22 passed** (1 third-party Starlette deprecation warning) |
| Alembic `upgrade head` + `alembic check` on fresh SQLite DB | **Passed**, no drift |
| `npm test` | **8 passed** (includes login → dashboard render with mocked API) |
| `npm run build` | **Passed** — 53 modules, `dist/assets/index-*.js` ~249 kB (74 kB gzip) |
| Compose YAML parse + network/service validation | **Passed** (3 services, 2 networks, named volume) |
| Live backend + built frontend + Vite proxy smoke test | **Passed** — health, SPA fallback, login, dashboard (14 products, 4 categories, 3 suppliers, 328 units), stock in 10 @ $100 (cost 92.50 → 93.79), oversell rejected 409 (`available 58, requested 999999`), stock out 3 (58 → 55), 30-day report (30 points), 30 transactions |
| `docker compose up --build` on real Docker/PostgreSQL | **Not run** — Docker/WSL unavailable in this environment |

## 6. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `docker: command not found` | Docker Desktop not installed or not running | Install Docker Desktop, enable WSL2 integration, start Docker Desktop, reopen the terminal |
| `WSL is not installed` | Windows Subsystem for Linux feature disabled | Run `wsl --install` in an elevated PowerShell, reboot, then install Docker Desktop |
| Compose error `Set POSTGRES_PASSWORD in .env` | `.env` missing or variable empty | `cp .env.example .env` and set the values |
| Backend container restarts: `password authentication failed` | `POSTGRES_PASSWORD` changed after the volume was initialized | Use `docker compose down -v` (destructive) or restore the old password |
| Backend healthcheck fails, logs show migration error | Database not ready or invalid DB URL | Check `docker compose logs db`; confirm `DATABASE_URL`/`POSTGRES_*` consistency |
| Port 3000/8000/5432 already in use | Another local service uses the port | Stop it or change the host side of the port mapping in `docker-compose.yml` |
| Frontend shows "Unable to reach the server" | Backend not running or proxy target wrong | Check `docker compose ps`; locally confirm backend on port 8000 |
| Login fails with 401 | Wrong `ADMIN_USERNAME`/`ADMIN_PASSWORD`, or admin was seeded earlier with old values | Use the values from the first startup, or reset the database volume for local dev |
| `Insufficient stock` (409) | Stock-out quantity exceeds on-hand quantity | Reduce quantity or receive stock first; this is the intended safety rule |
| Product/category/supplier action returns 409 | Duplicate name/SKU, or deleting something in use | Use a unique value, or deactivate products/suppliers instead of deleting |
| Alembic `Can't locate revision` | Wrong working directory or stale DB | Run from `backend/`; verify `alembic current` |
| Vite dev server returns 500 for `/api` | Backend not listening on `127.0.0.1:8000` | Start backend first; or set `VITE_API_PROXY_TARGET` |

## 7. Next stage

Stage 2: initialize the professional GitHub repository (branches, PR template, protection rules, meaningful commit history), then Stage 3: Terraform AWS infrastructure.
