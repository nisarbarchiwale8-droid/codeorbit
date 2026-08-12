#!/bin/bash
# Cloud-agnostic boot script (GCE startup-script metadata / EC2 user-data both
# run this as root on first boot). Installs everything the app needs; the app
# code itself is deployed separately via deploy.sh (SCP), so this script never
# needs to know about a git repo or rebuild on every boot. Works on both Debian
# (GCP's debian-12 image) and Ubuntu (AWS's Ubuntu 24.04 AMI) — Docker's apt
# repo differs between the two, so it's picked up from /etc/os-release.
set -euo pipefail

echo "[startup] Installing Node.js 22 (http-proxy-middleware requires >=22.15)..."
curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
apt-get install -y nodejs

echo "[startup] Installing Docker..."
apt-get update
apt-get install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
OS_ID=$(. /etc/os-release && echo "$ID")
curl -fsSL "https://download.docker.com/linux/${OS_ID}/gpg" -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${OS_ID} $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io

echo "[startup] Starting self-hosted Piston (code execution sandbox) on localhost:2000 only..."
# Bound to 127.0.0.1, not 0.0.0.0 — Piston executes arbitrary submitted code and
# must never be reachable from outside this VM, only by the app itself.
mkdir -p /opt/piston-data
docker rm -f piston_api 2>/dev/null || true
docker run --privileged -v /opt/piston-data:/piston -dit -p 127.0.0.1:2000:2000 --name piston_api --restart unless-stopped ghcr.io/engineer-man/piston

echo "[startup] Preparing app directory..."
mkdir -p /opt/codeorbit
useradd -r -s /usr/sbin/nologin codeorbit 2>/dev/null || true
chown -R codeorbit:codeorbit /opt/codeorbit

echo "[startup] Installing systemd unit (not started yet — no app code deployed)..."
cat > /etc/systemd/system/codeorbit.service <<'EOF'
[Unit]
Description=CodeOrbit collaborative editor server
After=network.target docker.service

[Service]
Type=simple
User=codeorbit
WorkingDirectory=/opt/codeorbit/server
ExecStart=/usr/bin/node src/index.js
Restart=on-failure
RestartSec=5
EnvironmentFile=/opt/codeorbit/server/.env

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable codeorbit.service

echo "[startup] Done. Waiting for app code to be deployed via deploy.sh."
