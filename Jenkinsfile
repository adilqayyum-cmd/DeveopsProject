// StockFlow CI/CD pipeline
//
// Stages: Checkout -> Backend Tests -> Frontend Tests & Build -> SonarQube Analysis
//         -> Docker Build -> Trivy Scan -> Push Images -> Deploy with Helm
//
// Jenkins credentials expected (Manage Jenkins -> Credentials):
//   sonarqube-token        Secret text (SonarQube user token; server URL from SONAR_HOST_URL)
//   dockerhub-credentials  Username with password (Docker Hub / GHCR)
//   kubeconfig             Secret file (kubeconfig for the target cluster)
//
// The SonarQube quality gate is evaluated through the SonarQube web API, so the
// pipeline fails when the project's quality gate status is not OK.

pipeline {
    agent any

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '20'))
        disableConcurrentBuilds()
        timeout(time: 30, unit: 'MINUTES')
    }

    parameters {
        booleanParam(name: 'RUN_TESTS', defaultValue: true, description: 'Run backend and frontend automated tests')
        booleanParam(name: 'RUN_SONAR', defaultValue: true, description: 'Run SonarQube analysis and enforce the quality gate')
        booleanParam(name: 'RUN_TRIVY', defaultValue: true, description: 'Scan the built images with Trivy')
        booleanParam(name: 'PUSH_IMAGES', defaultValue: false, description: 'Push images to the registry (requires dockerhub-credentials)')
        booleanParam(name: 'DEPLOY_TO_K8S', defaultValue: true, description: 'Deploy with Helm to K3s (requires kubeconfig credential and helm/stockflow chart)')
    }

    environment {
        REGISTRY = "${env.DOCKER_REGISTRY ?: 'docker.io/your-dockerhub-user'}"
        BACKEND_IMAGE = "${env.DOCKER_REGISTRY ?: 'docker.io/your-dockerhub-user'}/stockflow-backend"
        FRONTEND_IMAGE = "${env.DOCKER_REGISTRY ?: 'docker.io/your-dockerhub-user'}/stockflow-frontend"
        SONAR_PROJECT_KEY = 'stockflow'
        TRIVY_EXIT_CODE = "${env.TRIVY_EXIT_CODE ?: '0'}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                script {
                    def sha = sh(script: 'git rev-parse --short=7 HEAD', returnStdout: true).trim()
                    def tag = "${env.BUILD_NUMBER}-${sha}"
                    env.GIT_SHORT_SHA = sha
                    env.IMAGE_TAG = tag
                    echo "Building commit ${sha} as image tag ${tag}"
                }
            }
        }

        stage('Backend Tests') {
            when { expression { params.RUN_TESTS } }
            steps {
                dir('backend') {
                    sh '''
                        set -e
                        mkdir -p reports
                        python3 -m venv .venv-ci
                        . .venv-ci/bin/activate
                        python -m pip install --quiet --upgrade pip
                        pip install --quiet -r requirements-dev.txt
                        pytest -q --cov=app --cov-report=term-missing --cov-report=xml:coverage.xml --junitxml=reports/junit.xml
                    '''
                }
            }
            post {
                always {
                    junit testResults: 'backend/reports/junit.xml', allowEmptyResults: true
                }
            }
        }

        stage('Frontend Tests and Build') {
            when { expression { params.RUN_TESTS } }
            steps {
                dir('frontend') {
                    sh '''
                        set -e
                        npm ci --no-audit --no-fund
                        mkdir -p reports
                        npm test -- --reporter=junit --outputFile=reports/junit.xml
                        npm run build
                    '''
                }
            }
            post {
                always {
                    junit testResults: 'frontend/reports/junit.xml', allowEmptyResults: true
                }
            }
        }

        stage('SonarQube Analysis') {
            when { expression { params.RUN_SONAR } }
            steps {
                withCredentials([string(credentialsId: 'sonarqube-token', variable: 'SONAR_TOKEN')]) {
                    sh '''
                        set -e
                        sonar-scanner \
                            -Dsonar.host.url="$SONAR_HOST_URL" \
                            -Dsonar.token="$SONAR_TOKEN" \
                            -Dsonar.projectKey="$SONAR_PROJECT_KEY" \
                            -Dsonar.projectName="StockFlow Warehouse" \
                            -Dsonar.sources=backend/app,frontend/src \
                            -Dsonar.tests=backend/tests \
                            -Dsonar.exclusions="frontend/node_modules/**,frontend/dist/**,frontend/src/test/**,frontend/src/**/*.test.js,frontend/src/**/*.test.jsx,backend/.venv-ci/**,**/__pycache__/**,backend/alembic/versions/**" \
                            -Dsonar.python.coverage.reportPaths=backend/coverage.xml \
                            -Dsonar.sourceEncoding=UTF-8
                    '''
                    script {
                        def gateStatus = ''
                        def attempts = 0
                        while (gateStatus == '' && attempts < 60) {
                            sleep 5
                            attempts++
                            gateStatus = sh(
                                script: 'curl -sf -u "$SONAR_TOKEN:" "$SONAR_HOST_URL/api/qualitygates/project_status?projectKey=$SONAR_PROJECT_KEY" | jq -r .projectStatus.status || true',
                                returnStdout: true
                            ).trim()
                        }
                        echo "SonarQube quality gate status: ${gateStatus}"
                        if (gateStatus != 'OK') {
                            error("SonarQube quality gate failed with status: ${gateStatus ?: 'UNKNOWN'}")
                        }
                    }
                }
            }
        }

        stage('Docker Build') {
            steps {
                sh '''
                    set -e
                    docker build -t "$BACKEND_IMAGE:$IMAGE_TAG" -t "$BACKEND_IMAGE:latest" ./backend
                    docker build --build-arg VITE_API_BASE_URL="" -t "$FRONTEND_IMAGE:$IMAGE_TAG" -t "$FRONTEND_IMAGE:latest" ./frontend
                '''
            }
        }

        stage('Trivy Image Scan') {
            when { expression { params.RUN_TRIVY } }
            steps {
                sh '''
                    set -e
                    mkdir -p reports
                    docker save "$BACKEND_IMAGE:$IMAGE_TAG" -o /tmp/stockflow-backend.tar
                    docker save "$FRONTEND_IMAGE:$IMAGE_TAG" -o /tmp/stockflow-frontend.tar
                    trivy image --input /tmp/stockflow-backend.tar --severity HIGH,CRITICAL --ignore-unfixed --exit-code "$TRIVY_EXIT_CODE" --no-progress --format table --output reports/trivy-backend.txt
                    cat reports/trivy-backend.txt
                    trivy image --input /tmp/stockflow-frontend.tar --severity HIGH,CRITICAL --ignore-unfixed --exit-code "$TRIVY_EXIT_CODE" --no-progress --format table --output reports/trivy-frontend.txt
                    cat reports/trivy-frontend.txt
                    rm -f /tmp/stockflow-backend.tar /tmp/stockflow-frontend.tar
                '''
            }
            post {
                always {
                    archiveArtifacts artifacts: 'reports/trivy-*.txt', allowEmptyArchive: true
                }
            }
        }

        stage('Push Images') {
            when { expression { params.PUSH_IMAGES } }
            steps {
                withCredentials([usernamePassword(credentialsId: 'dockerhub-credentials', usernameVariable: 'REGISTRY_USER', passwordVariable: 'REGISTRY_PASSWORD')]) {
                    sh '''
                        set -e
                        REGISTRY_HOST="$(dirname "$REGISTRY")"
                        echo "$REGISTRY_PASSWORD" | docker login "$REGISTRY_HOST" -u "$REGISTRY_USER" --password-stdin
                        docker push "$BACKEND_IMAGE:$IMAGE_TAG"
                        docker push "$BACKEND_IMAGE:latest"
                        docker push "$FRONTEND_IMAGE:$IMAGE_TAG"
                        docker push "$FRONTEND_IMAGE:latest"
                    '''
                }
            }
        }

        stage('Deploy with Helm') {
            when {
                expression { params.DEPLOY_TO_K8S && fileExists('helm/stockflow/Chart.yaml') }
            }
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    sh '''
                        set -e
                        # K3s uses its own containerd, so import the freshly built images
                        # (the Jenkins container mounts /usr/local/bin/k3s and the containerd socket).
                        docker save "$BACKEND_IMAGE:$IMAGE_TAG" | k3s ctr images import -
                        docker save "$FRONTEND_IMAGE:$IMAGE_TAG" | k3s ctr images import -
                        helm upgrade --install stockflow ./helm/stockflow \
                            --namespace stockflow --create-namespace \
                            --set backend.image.repository="$BACKEND_IMAGE" \
                            --set backend.image.tag="$IMAGE_TAG" \
                            --set frontend.image.repository="$FRONTEND_IMAGE" \
                            --set frontend.image.tag="$IMAGE_TAG" \
                            --atomic --wait --timeout 5m
                    '''
                }
            }
        }
    }

    post {
        always {
            sh 'rm -f /tmp/stockflow-backend.tar /tmp/stockflow-frontend.tar || true'
        }
        success {
            echo "Pipeline succeeded for commit ${env.GIT_SHORT_SHA ?: 'unknown'} (image tag ${env.IMAGE_TAG})"
        }
        failure {
            echo "Pipeline failed. Check the stage logs above."
        }
    }
}
