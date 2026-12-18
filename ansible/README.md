# Ansible — server configuration

Ansible configures the Ubuntu EC2 instance created by Terraform (`terraform/`). It installs everything the DevOps stack needs and starts Jenkins + SonarQube on the host.

## Layout

| File | Purpose |
|---|---|
| `ansible.cfg` | Inventory, SSH user/key, host-key checking off (ephemeral EC2) |
| `inventory.ini` | The `stockflow-server` host (`ansible_host` = Terraform `public_ip` output) |
| `site.yml` | Playbook applying the four roles |
| `roles/base` | apt packages, 2 GB swap, UTC timezone |
| `roles/docker` | Docker Engine + Compose plugin from Docker's apt repository |
| `roles/k3s` | K3s single-node server, kubeconfig for `ubuntu`, Helm 3.16.3 |
| `roles/ci` | Copies `jenkins/` stack to `/opt/stockflow/jenkins`, writes `.env`, builds and starts Jenkins + SonarQube |
| `roles/monitoring` | Installs Prometheus + Alertmanager + node-exporter + kube-state-metrics and Grafana on K3s, provisions the StockFlow dashboard |
| `Dockerfile` + `entrypoint.sh` | Ansible controller image (Ansible does not run natively on Windows) |
| `run.sh` / `run.ps1` | Wrapper that builds the image and runs `ansible-playbook` |

## Prerequisites

1. Terraform has created the instance and written `.tools/stockflow-aws-key.pem`.
2. Docker Desktop is running.
3. The EC2 security group allows SSH (port 22) from your current public IP (`ssh_allowed_cidr` in `terraform/variables.tf`).
4. Create `.tools/ansible-vars.yml` (gitignored) with the Jenkins admin password:

```yaml
jenkins_admin_password: "YourStrongPassword123!"
sonar_admin_password: "YourOtherStrongPassword123!"
grafana_admin_password: "YourGrafanaStrongPassword123!"
# optional: docker_registry: "docker.io/your-dockerhub-username"
```

On EC2 the `ci` role also writes `JENKINS_BIND_ADDRESS=0.0.0.0` and `SONAR_BIND_ADDRESS=0.0.0.0` into `/opt/stockflow/jenkins/.env` so the security group controls access (local Compose still binds to `127.0.0.1` by default). After SonarQube reports `UP`, the role changes its admin password from the default `admin` to `sonar_admin_password` if it is still the default.

`run.sh` / `run.ps1` automatically pass this file to Ansible when present.

## Run

From Git Bash:

```bash
./ansible/run.sh --check     # dry run
./ansible/run.sh             # apply everything
./ansible/run.sh --tags k3s  # only one role (base, docker, k3s, ci)
```

From PowerShell:

```powershell
.\ansible\run.ps1
.\ansible\run.ps1 --tags k3s
```

The wrapper builds the local image `stockflow-ansible:local` on first use and mounts the repository at `/work`.

## After Ansible runs

| Service | URL | Login |
|---|---|---|
| Jenkins (EC2) | `http://<public_ip>:8080` | `admin` / `jenkins_admin_password` from `.tools/ansible-vars.yml` |
| SonarQube (EC2) | `http://<public_ip>:9000` | `admin` / `sonar_admin_password` (default password is rotated automatically) |
| Grafana (K3s) | `http://grafana.<public_ip>.nip.io` | `admin` / `grafana_admin_password` |
| StockFlow (K3s) | `http://<public_ip>/` | `admin` / from Kubernetes secret `stockflow-secrets` |

On the server (via `ssh -i .tools/stockflow-aws-key.pem ubuntu@<public_ip>`):

```bash
kubectl get nodes          # K3s node Ready
helm version --short       # v3.16.3
docker ps                  # Jenkins, SonarQube, SonarDB
```

## Notes

- Re-running the playbook is safe (idempotent): K3s and Helm installs are skipped when the binary exists, the Jenkins image is only built when missing.
- Kubeconfig for the `ubuntu` user is installed at `~/.kube/config` and exported in `~/.bashrc`.
- The Jenkins container mounts the host Docker socket, so the pipeline can build images on the server.
