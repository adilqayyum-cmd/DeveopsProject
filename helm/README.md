# StockFlow Helm chart

Deploys the full StockFlow stack into Kubernetes (K3s):

| Resource | Name | Notes |
|---|---|---|
| StatefulSet + PVC | `db` | PostgreSQL 16, 5 Gi `local-path` volume, `pg_isready` probes |
| Service | `db` | ClusterIP `5432` (fixed name used by `DATABASE_URL`) |
| Deployment + Service | `backend` | FastAPI on `8000`, `/api/v1/health` probes, non-root UID `10001` |
| Deployment + Service | `frontend` | React + Nginx on `8080`, `/healthz` probes |
| Ingress | `stockflow` | Traefik, path `/` → `frontend`, matches any host when `ingress.host` is empty |
| Secret | `stockflow-secrets` | PostgreSQL password, JWT secret, admin password — random on first install, preserved on upgrade |
| HPA (optional) | `backend` | Enable with `autoscaling.enabled=true` |

Service names are fixed (`db`, `backend`, `frontend`) because the frontend Nginx config proxies `/api/` to `http://backend:8000`.

## Install / upgrade

```bash
# From the repository root (kubectl/helm pointing at the cluster)
helm upgrade --install stockflow ./helm/stockflow \
  --namespace stockflow --create-namespace --wait --timeout 5m
```

With explicit images (as the Jenkins `Deploy with Helm` stage does):

```bash
helm upgrade --install stockflow ./helm/stockflow \
  --namespace stockflow --create-namespace \
  --set backend.image.repository=stockflow-backend \
  --set backend.image.tag=latest \
  --set frontend.image.repository=stockflow-frontend \
  --set frontend.image.tag=latest \
  --atomic --wait --timeout 5m
```

Lint and render locally:

```bash
helm lint helm/stockflow
helm template stockflow helm/stockflow
```

## Images in K3s

The pipeline builds images with the host Docker daemon. K3s uses its own containerd, so import them before deploying (or push to a registry and let Kubernetes pull):

```bash
docker save stockflow-backend:latest  | sudo k3s ctr images import -
docker save stockflow-frontend:latest | sudo k3s ctr images import -
```

## Values

| Key | Default | Description |
|---|---|---|
| `backend.image.repository` / `.tag` | `stockflow-backend` / `latest` | Backend image |
| `backend.replicaCount` | `1` | Backend replicas |
| `backend.seedDemoData` | `true` | Seed demo products/categories on first start |
| `frontend.image.repository` / `.tag` | `stockflow-frontend` / `latest` | Frontend image |
| `postgres.storage.size` | `5Gi` | Database volume size |
| `postgres.storage.storageClassName` | `""` | Cluster default (`local-path` in K3s) |
| `secrets.*` | `""` | Optional explicit secrets; empty = auto-generated and reused |
| `ingress.enabled` / `.className` / `.host` | `true` / `traefik` / `""` | Ingress settings |
| `autoscaling.enabled` | `false` | Enable backend HPA (CPU 70%) |

## Get the admin password

```bash
kubectl -n stockflow get secret stockflow-secrets \
  -o jsonpath='{.data.admin-password}' | base64 -d
```

## Verified on AWS (single-node K3s on EC2)

- `helm lint` — 0 failures; `helm template` renders 8 resources
- Release `stockflow` revision 2, status `deployed`; pods `backend`, `frontend`, `db` all `1/1 Running`
- `http://<EC2-IP>/` → `200`, `/healthz` → `ok`, `/api/v1/health` → `{"status":"ok","database":"ok","environment":"production"}`
- Login through the ingress with the generated admin password succeeded and `/api/v1/products` returned the 14 seeded products
