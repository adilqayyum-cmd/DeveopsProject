# Monitoring — Prometheus + Grafana on K3s

Installed on the EC2 K3s cluster through the Ansible role `ansible/roles/monitoring`.

## Components

| Component | Helm release | Chart | Version |
|---|---|---|---|
| Prometheus server (3d retention, 2 Gi PVC) | `prometheus` (ns `monitoring`) | `prometheus-community/prometheus` 31.3.1 | Prometheus v3.17.0 |
| Alertmanager | (same release) | bundled | — |
| node-exporter | (same release) | bundled | — |
| kube-state-metrics | (same release) | bundled | — |
| Grafana (1 Gi PVC) | `grafana` (ns `monitoring`) | `grafana/grafana` 10.5.15 | Grafana 12.3.1 |

## Files

| File | Purpose |
|---|---|
| `prometheus-values.yaml` | Retention, PVC, scrape interval, resource limits |
| `grafana-values.yaml` | Persistence, resources, Traefik ingress, Prometheus datasource, dashboard sidecar |
| `dashboards/stockflow-overview.json` | Provisioned dashboard "StockFlow Overview" |

## Install / update

```bash
./ansible/run.sh --tags monitoring
```

The role copies the files to `/home/ubuntu/stockflow/monitoring`, installs/upgrades both Helm releases with `--wait`, and creates the `stockflow-dashboard` ConfigMap (label `grafana_dashboard=1`) that the Grafana sidecar loads automatically.

## Access

| Service | URL | Login |
|---|---|---|
| Grafana | http://grafana.3.110.32.44.nip.io | `admin` / password in `.tools/ec2-grafana-password.txt` |
| Prometheus (internal) | `kubectl -n monitoring port-forward svc/prometheus-server 9090:80` → http://localhost:9090 | none |

Grafana uses the `nip.io` hostname so Traefik can route it by Host without a custom domain. Prometheus and Alertmanager stay ClusterIP-only.

## Dashboard panels

"StockFlow Overview" (`uid: stockflow-overview`, refresh 30s):
- Backend CPU / memory, Frontend CPU / memory, PostgreSQL CPU / memory (cAdvisor metrics)
- Node CPU usage, node memory usage, root disk usage (node-exporter)
- StockFlow running pods (kube-state-metrics)

## Verified

- Pods in `monitoring`: `grafana` 3/3, `prometheus-server` 2/2, `prometheus-alertmanager` 2/2, `prometheus-kube-state-metrics` 1/1, `prometheus-prometheus-node-exporter` 1/1 — all Running
- Prometheus: 9 scrape targets up; cAdvisor, node-exporter and kube-state-metrics series present
- Grafana `/api/health` → `database: ok`; datasource `Prometheus` (`uid: prometheus`) configured; dashboard `StockFlow Overview` listed
- All dashboard PromQL queries return data through the Grafana datasource proxy (e.g. backend memory ~80 MB, 3 running StockFlow pods)
- EC2 memory after install: 3.8 Gi used, 3.8 Gi available (plus 2 Gi swap)
