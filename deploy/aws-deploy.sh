#!/bin/bash
# Ships the packaged tarball to the EC2 instance and (re)starts the app.
# Safe to re-run for updates.
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "$0")" && pwd)"
KEY_FILE="$DEPLOY_DIR/codeorbit-key.pem"
SSH_USER="ubuntu"

if [ ! -f "$DEPLOY_DIR/codeorbit-release.tar.gz" ]; then
  echo "No package found — run ./package-app.sh first." >&2
  exit 1
fi
if [ ! -f "$DEPLOY_DIR/.vm-ip" ]; then
  echo "No instance IP recorded — run ./aws-create-ec2.sh first." >&2
  exit 1
fi
VM_IP=$(cat "$DEPLOY_DIR/.vm-ip")
SSH_OPTS=(-i "$KEY_FILE" -o StrictHostKeyChecking=accept-new)

echo "==> Waiting for SSH to become available on $VM_IP..."
for i in $(seq 1 30); do
  ssh "${SSH_OPTS[@]}" "$SSH_USER@$VM_IP" 'echo ok' >/dev/null 2>&1 && break
  sleep 5
done

echo "==> Copying release to the instance..."
scp "${SSH_OPTS[@]}" "$DEPLOY_DIR/codeorbit-release.tar.gz" "$SSH_USER@$VM_IP:/tmp/codeorbit-release.tar.gz"

echo "==> Extracting, installing dependencies, and (re)starting the service..."
ssh "${SSH_OPTS[@]}" "$SSH_USER@$VM_IP" '
  sudo mkdir -p /opt/codeorbit
  sudo tar -xzf /tmp/codeorbit-release.tar.gz -C /opt/codeorbit
  cd /opt/codeorbit/server && sudo npm install --omit=dev
  sudo chown -R codeorbit:codeorbit /opt/codeorbit
  sudo chmod 600 /opt/codeorbit/server/.env
  sudo systemctl restart codeorbit.service
  sleep 2
  sudo systemctl status codeorbit.service --no-pager | head -10
  curl -s http://localhost:4000/api/health || echo "health check failed — check: sudo journalctl -u codeorbit -n 50"
'

echo ""
if [ -f "$DEPLOY_DIR/.hostname" ]; then
  echo "Deployed. Open: https://$(cat "$DEPLOY_DIR/.hostname")"
else
  echo "Deployed. Open: http://${VM_IP}:4000"
  echo "(No deploy/.hostname yet — run setup-tls-and-iam.sh to enable HTTPS.)"
fi
