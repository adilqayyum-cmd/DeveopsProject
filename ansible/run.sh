#!/usr/bin/env bash
# Run Ansible from a project-local Docker image (Ansible controller is not
# supported natively on Windows). Usage:
#   ./ansible/run.sh                 # apply site.yml
#   ./ansible/run.sh --check         # dry run
#   ./ansible/run.sh --tags k3s      # only one role
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "$HERE/.." && pwd)"
if command -v cygpath >/dev/null 2>&1; then
  HOST_HERE="$(cygpath -m "$HERE")"
  HOST_PROJECT="$(cygpath -m "$PROJECT")"
else
  HOST_HERE="$HERE"
  HOST_PROJECT="$PROJECT"
fi

if ! docker image inspect stockflow-ansible:local >/dev/null 2>&1; then
  MSYS_NO_PATHCONV=1 docker build -t stockflow-ansible:local "$HOST_HERE"
fi

EXTRA=()
if [ -f "$PROJECT/.tools/ansible-vars.yml" ]; then
  EXTRA=(-e "@/work/.tools/ansible-vars.yml")
fi

MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$HOST_PROJECT:/work" \
  -w /work/ansible \
  stockflow-ansible:local \
  ansible-playbook -i inventory.ini site.yml "${EXTRA[@]}" "$@"
