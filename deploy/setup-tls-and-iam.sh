#!/bin/bash
# One-time setup for the existing CodeOrbit instance: Elastic IP + sslip.io
# hostname, security group updates, an IAM instance role for Bedrock, and
# nginx + certbot for TLS. Idempotent — safe to re-run if a step failed partway.
set -euo pipefail

REGION="us-east-1"
DEPLOY_DIR="$(cd "$(dirname "$0")" && pwd)"
INSTANCE_ID=$(cat "$DEPLOY_DIR/.instance-id")
SG_NAME="codeorbit-sg"
ROLE_NAME="codeorbit-bedrock-role"
PROFILE_NAME="codeorbit-bedrock-profile"
CERTBOT_EMAIL="nisar.barchiwale@orbitcoretech.com"
BEDROCK_MODEL="us.anthropic.claude-sonnet-4-6"

ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)

echo "==> Allocating an Elastic IP (skipping if one is already recorded)..."
EIP_FILE="$DEPLOY_DIR/.eip-alloc-id"
if [ -f "$EIP_FILE" ]; then
  ALLOC_ID=$(cat "$EIP_FILE")
  echo "    Reusing existing allocation: $ALLOC_ID"
else
  ALLOC_ID=$(aws ec2 allocate-address --region "$REGION" --domain vpc --query 'AllocationId' --output text)
  echo "$ALLOC_ID" > "$EIP_FILE"
  echo "    Allocated: $ALLOC_ID"
fi

echo "==> Associating the Elastic IP with $INSTANCE_ID..."
aws ec2 associate-address --region "$REGION" --instance-id "$INSTANCE_ID" --allocation-id "$ALLOC_ID" >/dev/null
EIP=$(aws ec2 describe-addresses --region "$REGION" --allocation-ids "$ALLOC_ID" --query 'Addresses[0].PublicIp' --output text)
HOSTNAME="$(echo "$EIP" | tr '.' '-').sslip.io"
echo "$HOSTNAME" > "$DEPLOY_DIR/.hostname"
echo "    Elastic IP: $EIP  →  https://$HOSTNAME"

echo "==> Updating security group ($SG_NAME)..."
VPC_ID=$(aws ec2 describe-vpcs --region "$REGION" --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
SG_ID=$(aws ec2 describe-security-groups --region "$REGION" \
  --filters "Name=group-name,Values=$SG_NAME" "Name=vpc-id,Values=$VPC_ID" \
  --query 'SecurityGroups[0].GroupId' --output text)

for PORT in 80 443; do
  aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
    --protocol tcp --port "$PORT" --cidr 0.0.0.0/0 >/dev/null 2>&1 \
    && echo "    Opened $PORT" || echo "    $PORT already open"
done

MY_IP=$(curl -s https://checkip.amazonaws.com)/32
echo "    Narrowing SSH (22) to this machine's IP ($MY_IP)..."
aws ec2 revoke-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
  --protocol tcp --port 22 --cidr 0.0.0.0/0 >/dev/null 2>&1 || true
aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
  --protocol tcp --port 22 --cidr "$MY_IP" >/dev/null 2>&1 || echo "    (22 already scoped to $MY_IP)"

echo "==> Creating the Bedrock IAM role (skipping if it already exists)..."
if ! aws iam get-role --role-name "$ROLE_NAME" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE_NAME" \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  echo "    Created role $ROLE_NAME"
else
  echo "    Role already exists"
fi

cat > /tmp/codeorbit-bedrock-policy.json <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "InvokeClaudeViaInferenceProfile",
      "Effect": "Allow",
      "Action": ["bedrock:InvokeModel"],
      "Resource": [
        "arn:aws:bedrock:${REGION}:${ACCOUNT_ID}:inference-profile/${BEDROCK_MODEL}",
        "arn:aws:bedrock:us-east-1::foundation-model/anthropic.claude-sonnet-4-6",
        "arn:aws:bedrock:us-east-2::foundation-model/anthropic.claude-sonnet-4-6",
        "arn:aws:bedrock:us-west-2::foundation-model/anthropic.claude-sonnet-4-6"
      ]
    }
  ]
}
EOF
aws iam put-role-policy --role-name "$ROLE_NAME" \
  --policy-name bedrock-invoke --policy-document file:///tmp/codeorbit-bedrock-policy.json
rm -f /tmp/codeorbit-bedrock-policy.json
echo "    Policy attached"

if ! aws iam get-instance-profile --instance-profile-name "$PROFILE_NAME" >/dev/null 2>&1; then
  aws iam create-instance-profile --instance-profile-name "$PROFILE_NAME" >/dev/null
  aws iam add-role-to-instance-profile --instance-profile-name "$PROFILE_NAME" --role-name "$ROLE_NAME"
  echo "    Created instance profile $PROFILE_NAME"
  echo "    Waiting for IAM propagation..."
  sleep 10
else
  echo "    Instance profile already exists"
fi

echo "==> Attaching the instance profile to $INSTANCE_ID..."
EXISTING_ASSOC=$(aws ec2 describe-iam-instance-profile-associations --region "$REGION" \
  --filters "Name=instance-id,Values=$INSTANCE_ID" --query 'IamInstanceProfileAssociations[0].AssociationId' --output text)
if [ "$EXISTING_ASSOC" = "None" ] || [ -z "$EXISTING_ASSOC" ]; then
  aws ec2 associate-iam-instance-profile --region "$REGION" --instance-id "$INSTANCE_ID" \
    --iam-instance-profile "Name=$PROFILE_NAME" >/dev/null
  echo "    Attached"
else
  echo "    Already attached (association $EXISTING_ASSOC)"
fi

echo "==> Saving Bedrock config for package-app.sh..."
cat > "$DEPLOY_DIR/.bedrock-config" <<EOF
AWS_BEDROCK_REGION=${REGION}
BEDROCK_MODEL=${BEDROCK_MODEL}
EOF

echo "==> Installing nginx + certbot on the instance..."
KEY_FILE="$DEPLOY_DIR/codeorbit-key.pem"
SSH_OPTS=(-i "$KEY_FILE" -o StrictHostKeyChecking=accept-new)
ssh "${SSH_OPTS[@]}" "ubuntu@$EIP" "
  set -e
  sudo apt-get update -qq
  sudo apt-get install -y -qq nginx snapd build-essential python3
  sudo snap install core >/dev/null 2>&1 || sudo snap refresh core
  sudo snap install --classic certbot
  sudo ln -sf /snap/bin/certbot /usr/bin/certbot

  sudo tee /etc/nginx/sites-available/codeorbit >/dev/null <<'NGINX'
map \$http_upgrade \$connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name ${HOSTNAME};

    location / {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    client_max_body_size 3m;
}
NGINX
  sudo ln -sf /etc/nginx/sites-available/codeorbit /etc/nginx/sites-enabled/codeorbit
  sudo rm -f /etc/nginx/sites-enabled/default
  sudo nginx -t && sudo systemctl reload nginx

  sudo certbot --nginx -d '${HOSTNAME}' --redirect --agree-tos -m '${CERTBOT_EMAIL}' --no-eff-email --non-interactive
"

echo ""
echo "Done. https://${HOSTNAME} should now serve the app once package-app.sh + aws-deploy.sh are run."
