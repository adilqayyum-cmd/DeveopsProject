# Jenkins CI/CD Pipeline

This folder contains the Jenkins controller image, plugin list, local Jenkins + SonarQube stack, and setup instructions for the StockFlow pipeline. The pipeline itself is [`Jenkinsfile`](../Jenkinsfile) at the repository root.

## What is included

| File | Purpose |
|---|---|
| `../Jenkinsfile` | Declarative pipeline: tests, SonarQube, Docker build, Trivy scan, registry push, Helm deploy |
| `Dockerfile` | Jenkins LTS image with Docker CLI, Compose, Python, Node.js, Helm, kubectl, Trivy, SonarScanner |
| `plugins.txt` | Jenkins plugins installed at image build time |
| `casc/casc.yaml` | Jenkins Configuration as Code: creates the admin user and global env vars |
| `docker-compose.yml` | Local Jenkins + SonarQube + SonarQube PostgreSQL stack (ports bound to `127.0.0.1`) |
| `webhook-proxy.py` | Signed-only reverse proxy: forwards just `POST /github-webhook/` to Jenkins, rejects everything else |
| `webhook-tunnel.py` | Starts proxy + tunnel, updates the GitHub webhook URL on start and after every tunnel restart |
| `.env.example` | Template for `jenkins/.env` (admin password) |

## Pipeline stages

| Stage | What it does | When it runs |
|---|---|---|
| Checkout | Clones the repository and builds an immutable image tag `<build>-<short-sha>` | Always |
| Backend Tests | Creates a Python venv, installs `requirements-dev.txt`, runs pytest with coverage and JUnit XML | `RUN_TESTS=true` |
| Frontend Tests and Build | `npm ci`, Vitest with JUnit XML, production Vite build | `RUN_TESTS=true` |
| SonarQube Analysis | Runs `sonar-scanner`, then polls the SonarQube API for the project quality gate; fails the build unless the gate status is `OK` | `RUN_SONAR=true` |
| Docker Build | Builds backend and frontend images tagged with `<build>-<short-sha>` and `latest` | Always |
| Trivy Image Scan | Saves the images and scans HIGH/CRITICAL vulnerabilities; report-only by default (`TRIVY_EXIT_CODE=0`) | `RUN_TRIVY=true` |
| Push Images | Logs in to the registry and pushes both tags | `PUSH_IMAGES=true` |
| Deploy with Helm | `helm upgrade --install --atomic --wait` into the `stockflow` namespace | `DEPLOY_TO_K8S=true` and `helm/stockflow/Chart.yaml` exists |

Parameters default to safe values for local runs: push and Kubernetes deploy are off until you configure credentials and a registry.

## 1. Start Jenkins and SonarQube locally

Prerequisite: Docker Desktop is running. Create `jenkins/.env` from the template and set a strong admin password first (it is required and gitignored):

```powershell
cd "C:\Users\dell\Desktop\Deveops project\jenkins"
Copy-Item .env.example .env
# edit .env and set JENKINS_ADMIN_PASSWORD (and optionally DOCKER_REGISTRY)
docker compose up -d --build
docker compose ps
```

Expected containers: `jenkins`, `sonarqube`, `sonar-db`.

| Service | URL | Login |
|---|---|---|
| Jenkins | http://localhost:8080 | `admin` / `JENKINS_ADMIN_PASSWORD` from `jenkins/.env` |
| SonarQube | http://localhost:9000 | `admin` / `admin` on first start |

`DOCKER_REGISTRY` can also be set in `jenkins/.env` (for example `docker.io/your-dockerhub-username`).

## 2. Configure SonarQube

1. Open http://localhost:9000, log in with `admin` / `admin`, and set a new password.
2. Create a token: **Administration → Security → Users → admin → Tokens → Generate** (name it `jenkins`). Copy the token — it is shown only once.
3. Create the project: **Projects → Create project → Manually**, project key `stockflow`, display name `StockFlow Warehouse`.
4. Create a quality gate: **Quality Gates → Create**, name it `StockFlow Gate`, and add conditions on Overall Code:
   - Coverage is less than `30` → fail
   - Duplicated lines (%) is greater than `10` → fail
   - Vulnerabilities is greater than `0` → fail
5. Assign the gate: **Projects → StockFlow Warehouse → Project Settings → Quality Gate → StockFlow Gate**.

The pipeline runs `sonar-scanner` with `-Dsonar.projectKey=stockflow` and backend coverage from `backend/coverage.xml`. After analysis it polls `/api/qualitygates/project_status`; if the gate is not `OK` the build fails.

## 3. Add Jenkins credentials

**Manage Jenkins → Credentials → System → Global credentials → Add Credentials**:

| Credential ID | Kind | Used by | Value |
|---|---|---|---|
| `sonarqube-token` | Secret text | SonarQube stage | Token generated in step 2 |
| `dockerhub-credentials` | Username with password | Push Images stage | Docker Hub username + access token (or GHCR username + PAT) |
| `kubeconfig` | Secret file | Deploy with Helm stage | kubeconfig of the K3s cluster (added in the Kubernetes stage) |

For GHCR, set `DOCKER_REGISTRY` to `ghcr.io/<owner>` and use a GitHub personal access token with `write:packages`.

## 4. Create the Jenkins pipeline job

1. Jenkins dashboard → **New Item** → name `stockflow-ci` → **Pipeline** → OK.
2. **General**: check **GitHub hook trigger for GITScm polling**.
3. **Pipeline**:
   - Definition: **Pipeline script from SCM**
   - SCM: **Git**
   - Repository URL: `https://github.com/adilqayyum-cmd/DeveopsProject.git`
   - Credentials: none for this public repository (add GitHub credentials only if you make it private)
   - Branch: `*/main`
   - Script Path: `Jenkinsfile`
4. Save, then click **Build Now** for the first run.

## 5. GitHub webhook

The job `stockflow-ci` already has **GitHub hook trigger for GITScm polling** enabled and points at `https://github.com/adilqayyum-cmd/DeveopsProject.git`. Pushes to `main` start a build automatically once a webhook delivers to Jenkins.

GitHub can only reach a public URL, and Jenkins itself must stay private. The local demo therefore exposes **only** `POST /github-webhook/` through `webhook-proxy.py`, which verifies GitHub's `X-Hub-Signature-256` HMAC before forwarding to Jenkins; every other path returns 404.

### Automatic mode (recommended)

`webhook-tunnel.py` keeps everything in sync: it starts the proxy if needed, starts the tunnel, updates the GitHub webhook payload URL, sends a test delivery, and repeats the update every time the tunnel exits or gets a new URL.

```powershell
cd "C:\Users\dell\Desktop\Deveops project"
python jenkins\webhook-tunnel.py
```

- Default tunnel is pinggy over SSH; use `--tunnel cloudflared` for cloudflared (expects `.tools/cloudflared.exe`).
- The hook is auto-detected as the existing `*/github-webhook/` hook; override with `--hook-id <id>` or `--repo owner/repo`.
- The GitHub token comes from `GITHUB_TOKEN` or `git credential fill` (Git Credential Manager).
- The webhook secret is read from `.tools\webhook_secret.txt` (override with `--secret-file`).
- Leave the terminal open. `Ctrl+C` stops the tunnel and any proxy the script started.
- A quick tunnel URL is still temporary — the script just handles the change for you. On AWS the webhook points at the permanent Nginx HTTPS address and no tunnel or proxy is needed.

### Manual mode

1. Generate a webhook secret and save it to a gitignored file:

   ```powershell
   cd "C:\Users\dell\Desktop\Deveops project"
   New-Item -ItemType Directory -Force .tools | Out-Null
   -join ((48..57) + (97..102) | Get-Random -Count 64 | ForEach-Object { [char]$_ }) | Set-Content -NoNewline .tools\webhook_secret.txt
   ```

2. Start the proxy (listens on `127.0.0.1:8081`):

   ```powershell
   python jenkins\webhook-proxy.py --port 8081 --secret-file .tools\webhook_secret.txt
   ```

3. In a second terminal, expose the proxy with a tunnel and note the `https://...` URL it prints:

   ```powershell
   # Option A — cloudflared quick tunnel
   .tools\cloudflared.exe tunnel --url http://localhost:8081
   # Option B — pinggy over SSH
   ssh -p 443 -R0:localhost:8081 a.pinggy.io
   ```

   Free tunnel URLs are temporary: they change every time the tunnel restarts, so the webhook must be updated when that happens. In AWS the webhook points at the permanent Nginx HTTPS address instead and no tunnel or proxy is needed.

4. Create the webhook (GitHub UI: **Settings → Webhooks → Add webhook**, or API):

   - Payload URL: `https://<tunnel-host>/github-webhook/` (trailing slash required)
   - Content type: `application/json`
   - Secret: contents of `.tools/webhook_secret.txt`
   - Events: **Just the push event**
   - Active: enabled

5. Verify: GitHub sends a `ping` immediately — it should show a `200` delivery, `webhook-proxy.py` logs `FORWARDED event=ping ... status=200`, and the next push to `main` starts a build automatically. Unsigned or wrongly signed requests are rejected with `403`; paths other than `/github-webhook/` return `404`.

The webhook created for this project (id `726752037`) is configured this way. The proxy checks the shared secret, so Jenkins itself does not need extra webhook configuration.

## 6. Enable push and deploy

In the job, run **Build with Parameters**:

- Set `PUSH_IMAGES=true` after `dockerhub-credentials` exists and `DOCKER_REGISTRY` points to your namespace.
- Set `DEPLOY_TO_K8S=true` after the Helm chart (`helm/stockflow`) and `kubeconfig` credential exist.

For a normal `main` push, either tick the parameters manually or adjust the defaults in `Jenkinsfile` once the registry and cluster are ready.

## Useful commands

```powershell
cd "C:\Users\dell\Desktop\Deveops project\jenkins"

docker compose ps
docker compose logs -f jenkins
docker compose logs -f sonarqube
docker compose restart jenkins
docker compose down          # stop, keep Jenkins/SonarQube data
docker compose down -v       # stop and delete all Jenkins/SonarQube data (destructive)
```

Test the CLI tools inside the Jenkins container:

```powershell
docker compose exec jenkins sh -c "docker --version && node --version && python3 --version && helm version --short && kubectl version --client && trivy --version && sonar-scanner --version"
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| `docker compose up` fails on port 8080 or 9000 | Another service uses the port. Stop it or change the `ports:` mapping in `docker-compose.yml`. |
| Jenkins shows `503` right after start | Wait 30–60 seconds for plugin loading, then refresh. |
| `docker: permission denied` while accessing `/var/run/docker.sock` | The local stack runs Jenkins as root so the mounted socket works. On EC2, Ansible adds the `jenkins` user to the `docker` group. |
| `sonar-scanner` fails with `Not authorized` | Regenerate the SonarQube token and update the `sonarqube-token` Jenkins credential. |
| Pipeline fails with `SonarQube quality gate failed with status: ERROR` | Open the SonarQube project to see which condition failed, fix the issue, and rebuild. This is the intended quality-gate behaviour. |
| Pipeline fails with `UNKNOWN` or empty gate status | The token is wrong or SonarQube is still starting. Check `docker compose logs sonarqube` and the credential value. |
| GitHub webhook does not trigger a build | Jenkins is not reachable from GitHub, the job is missing the GitHub hook trigger, the webhook URL lacks the trailing slash, or the tunnel URL changed. Check the latest delivery under **Settings → Webhooks → Recent Deliveries** and the `webhook-proxy.py` log. |
| Webhook proxy returns `403` | The webhook secret on GitHub does not match `.tools/webhook_secret.txt`. |
| Webhook proxy returns `404` | The request path is not `/github-webhook/`. Only that path is exposed. |
| `docker build` fails with `docker-credential-desktop not found` | Use the Jenkins container's Docker CLI (it has no desktop credential helper); do not run the pipeline on the Windows host. |
| Trivy reports vulnerabilities | Review `reports/trivy-*.txt` archived by the build. Set `TRIVY_EXIT_CODE=1` in the job environment to make HIGH/CRITICAL findings fail the pipeline. |
