#!/bin/sh
# Copy the Terraform-generated SSH key into the container with safe permissions
# (bind-mounted files from Windows are world-readable and ssh rejects them).
set -e
mkdir -p /root/.ssh
chmod 700 /root/.ssh
if [ -f /work/.tools/stockflow-aws-key.pem ]; then
  cp /work/.tools/stockflow-aws-key.pem /root/.ssh/stockflow-aws-key.pem
  chmod 600 /root/.ssh/stockflow-aws-key.pem
fi
# The bind mount is world-writable, so Ansible would ignore ansible.cfg unless
# it is referenced explicitly.
if [ -f /work/ansible/ansible.cfg ]; then
  export ANSIBLE_CONFIG=/work/ansible/ansible.cfg
fi
export ANSIBLE_HOST_KEY_CHECKING=False
exec "$@"
