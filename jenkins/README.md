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

Prerequisite: Docker Desktop is running.

```powershell
cd "C:\Users\dell\Desktop\Deveops project\jenkins"
docker compose up -d --build
docker compose ps
```

Expected containers: `jenkins`, `sonarqube`, `sonar-db`.

| Service | URL | Login |
|---|---|---|
| Jenkins | http://localhost:8080 | `admin` / `StockFlowJenkins123!` |
| SonarQube | http://localhost:9000 | `admin` / `admin` on first start |

Override the local Jenkins password and registry namespace before starting if you want different values:

```powershell
$env:JENKINS_ADMIN_PASSWORD = "YourStrongPassword123!"
$env:DOCKER_REGISTRY = "docker.io/your-dockerhub-username"
docker compose up -d
```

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
   - Repository URL: `https://github.com/<your-user>/<your-repo>.git`
   - Credentials: your GitHub credentials if the repository is private
   - Branch: `*/main`
   - Script Path: `Jenkinsfile`
4. Save, then click **Build Now** for the first run.

## 5. GitHub webhook

1. Push the repository to GitHub.
2. GitHub repository → **Settings → Webhooks → Add webhook**:
   - Payload URL: `http://<jenkins-public-host>:8080/github-webhook/`
   - Content type: `application/json`
   - Events: **Just the push event** (add pull requests separately if needed)
3. Make sure Jenkins is reachable from GitHub. On a local laptop this usually needs a tunnel (for example `ngrok http 8080`); in AWS, Ansible configures Nginx HTTPS in front of Jenkins.
4. Verify: **Manage Jenkins → System → GitHub → Advanced → Re-register hooks** is optional; a quick push should start a build automatically.

The webhook endpoint is `/github-webhook/` (note the trailing slash). Jenkins verifies the payload using the GitHub plugin, not a shared secret in this setup.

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
| GitHub webhook does not trigger a build | Jenkins is not reachable from GitHub, the job is missing the GitHub hook trigger, or the webhook URL lacks the trailing slash. |
| `docker build` fails with `docker-credential-desktop not found` | Use the Jenkins container's Docker CLI (it has no desktop credential helper); do not run the pipeline on the Windows host. |
| Trivy reports vulnerabilities | Review `reports/trivy-*.txt` archived by the build. Set `TRIVY_EXIT_CODE=1` in the job environment to make HIGH/CRITICAL findings fail the pipeline. |
