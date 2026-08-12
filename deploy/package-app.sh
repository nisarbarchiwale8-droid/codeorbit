#!/bin/bash
# Builds the client and packages server + built client into a tarball ready to
# ship to the VM. Generates a production .env using a persisted JWT secret
# (see deploy/.jwt-secret below) and AWS Bedrock + MongoDB Atlas config.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEPLOY_DIR="$ROOT/deploy"
STAGING="$DEPLOY_DIR/.staging"

echo "==> Building client..."
(cd "$ROOT/client" && npm run build)

echo "==> Staging files..."
rm -rf "$STAGING"
mkdir -p "$STAGING/server" "$STAGING/client"
cp -r "$ROOT/server/src" "$STAGING/server/src"
cp -r "$ROOT/server/scripts" "$STAGING/server/scripts"
cp "$ROOT/server/package.json" "$STAGING/server/package.json"
cp -r "$ROOT/client/dist" "$STAGING/client/dist"

echo "==> Generating production .env..."

# Generated once and reused on every subsequent package/deploy — regenerating
# this on every run (the previous behavior) silently invalidates every signed-in
# user's session on every redeploy.
JWT_SECRET_FILE="$DEPLOY_DIR/.jwt-secret"
if [ -f "$JWT_SECRET_FILE" ]; then
  JWT_SECRET=$(cat "$JWT_SECRET_FILE")
else
  JWT_SECRET=$(openssl rand -base64 48)
  echo "$JWT_SECRET" > "$JWT_SECRET_FILE"
  chmod 600 "$JWT_SECRET_FILE"
  echo "    Generated a new JWT secret — saved to deploy/.jwt-secret (reused from now on)."
fi

# Optional — matching the app's own behavior (server/src/config.js): when unset,
# it falls back to the file-based store (server/data/db.json) with no error.
MONGODB_URI_FILE="$DEPLOY_DIR/.mongodb-uri"
if [ -f "$MONGODB_URI_FILE" ]; then
  MONGODB_URI=$(cat "$MONGODB_URI_FILE")
else
  MONGODB_URI=""
  echo "    No deploy/.mongodb-uri — using the file-based store."
fi

HOSTNAME_FILE="$DEPLOY_DIR/.hostname"
if [ -f "$HOSTNAME_FILE" ]; then
  ORIGIN="https://$(cat "$HOSTNAME_FILE")"
else
  VM_IP=$(cat "$DEPLOY_DIR/.vm-ip" 2>/dev/null || echo "REPLACE_WITH_VM_IP")
  ORIGIN="http://${VM_IP}:4000"
fi

# Bedrock model/region are read from a local file (deploy/.bedrock-config) so
# they don't need to be hardcoded here or re-typed — set once during the TLS/IAM
# setup step, after confirming the exact inference-profile ID in the Bedrock console.
BEDROCK_CONFIG_FILE="$DEPLOY_DIR/.bedrock-config"
if [ -f "$BEDROCK_CONFIG_FILE" ]; then
  # shellcheck disable=SC1090
  source "$BEDROCK_CONFIG_FILE"
fi

cat > "$STAGING/server/.env" <<EOF
PORT=4000
CLIENT_ORIGIN=${ORIGIN}
JWT_SECRET=${JWT_SECRET}
PISTON_API_URL=http://localhost:2000/api/v2
EOF
[ -n "${MONGODB_URI:-}" ] && echo "MONGODB_URI=${MONGODB_URI}" >> "$STAGING/server/.env"
[ -n "${AWS_BEDROCK_REGION:-}" ] && echo "AWS_BEDROCK_REGION=${AWS_BEDROCK_REGION}" >> "$STAGING/server/.env"
[ -n "${BEDROCK_MODEL:-}" ] && echo "BEDROCK_MODEL=${BEDROCK_MODEL}" >> "$STAGING/server/.env"

# Optional: AWS Bedrock API-key auth (a bearer token, read by the AWS SDK's
# own credential chain — an alternative to the IAM instance role for accounts
# that can't/don't want to manage IAM roles). Never typed into chat — the user
# writes this file directly on their own machine with their own terminal.
BEARER_TOKEN_FILE="$DEPLOY_DIR/.bedrock-bearer-token"
if [ -f "$BEARER_TOKEN_FILE" ]; then
  echo "AWS_BEARER_TOKEN_BEDROCK=$(cat "$BEARER_TOKEN_FILE")" >> "$STAGING/server/.env"
fi

echo "==> Creating tarball..."
tar -czf "$DEPLOY_DIR/codeorbit-release.tar.gz" -C "$STAGING" .

echo "Package ready: $DEPLOY_DIR/codeorbit-release.tar.gz"
