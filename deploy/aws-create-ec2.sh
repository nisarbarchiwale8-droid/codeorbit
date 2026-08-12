#!/bin/bash
# Creates the EC2 instance + security group + key pair for CodeOrbit.
# Idempotent-ish: re-running skips steps whose resource already exists.
set -euo pipefail

REGION="us-east-1"
INSTANCE_TYPE="m7i-flex.large"   # 2 vCPU / 8GB RAM — free-tier eligible on this account
KEY_NAME="codeorbit-key"
SG_NAME="codeorbit-sg"
INSTANCE_NAME="codeorbit-vm"
DEPLOY_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "==> Looking up the current Ubuntu 24.04 LTS AMI for $REGION..."
AMI_ID=$(aws ssm get-parameters --region "$REGION" \
  --names /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id \
  --query 'Parameters[0].Value' --output text)
echo "    AMI: $AMI_ID"

echo "==> Creating key pair (if it doesn't already exist)..."
if ! aws ec2 describe-key-pairs --region "$REGION" --key-names "$KEY_NAME" >/dev/null 2>&1; then
  aws ec2 create-key-pair --region "$REGION" --key-name "$KEY_NAME" \
    --query 'KeyMaterial' --output text > "$DEPLOY_DIR/$KEY_NAME.pem"
  chmod 400 "$DEPLOY_DIR/$KEY_NAME.pem"
  echo "    Saved private key to deploy/$KEY_NAME.pem"
else
  echo "    Key pair already exists — reusing (make sure deploy/$KEY_NAME.pem matches it)."
fi

VPC_ID=$(aws ec2 describe-vpcs --region "$REGION" --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)

echo "==> Creating security group (if it doesn't already exist)..."
SG_ID=$(aws ec2 describe-security-groups --region "$REGION" \
  --filters "Name=group-name,Values=$SG_NAME" "Name=vpc-id,Values=$VPC_ID" \
  --query 'SecurityGroups[0].GroupId' --output text 2>/dev/null || echo "None")
if [ "$SG_ID" = "None" ] || [ -z "$SG_ID" ]; then
  SG_ID=$(aws ec2 create-security-group --region "$REGION" \
    --group-name "$SG_NAME" --description "CodeOrbit app + SSH" --vpc-id "$VPC_ID" \
    --query 'GroupId' --output text)
  aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
    --protocol tcp --port 22 --cidr 0.0.0.0/0 >/dev/null
  aws ec2 authorize-security-group-ingress --region "$REGION" --group-id "$SG_ID" \
    --protocol tcp --port 4000 --cidr 0.0.0.0/0 >/dev/null
  echo "    Created security group $SG_ID (22 + 4000 open)"
else
  echo "    Security group already exists: $SG_ID"
fi
# Port 2000 (Piston) is deliberately NOT opened here — startup-script.sh binds
# it to 127.0.0.1 only, reachable solely by the app on the same instance.

echo "==> Launching EC2 instance ($INSTANCE_TYPE)..."
INSTANCE_ID=$(aws ec2 run-instances --region "$REGION" \
  --image-id "$AMI_ID" \
  --instance-type "$INSTANCE_TYPE" \
  --key-name "$KEY_NAME" \
  --security-group-ids "$SG_ID" \
  --user-data "file://$DEPLOY_DIR/startup-script.sh" \
  --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$INSTANCE_NAME}]" \
  --block-device-mappings 'DeviceName=/dev/sda1,Ebs={VolumeSize=20,VolumeType=gp3}' \
  --query 'Instances[0].InstanceId' --output text)
echo "    Instance: $INSTANCE_ID"

echo "==> Waiting for the instance to enter 'running' state..."
aws ec2 wait instance-running --region "$REGION" --instance-ids "$INSTANCE_ID"

PUBLIC_IP=$(aws ec2 describe-instances --region "$REGION" --instance-ids "$INSTANCE_ID" \
  --query 'Reservations[0].Instances[0].PublicIpAddress' --output text)

echo ""
echo "Instance running. Public IP: $PUBLIC_IP"
echo "The startup script is still installing Node/Docker/Piston in the background (~2-3 min)."
echo "Next: run ./package-app.sh then ./aws-deploy.sh"
echo "$PUBLIC_IP" > "$DEPLOY_DIR/.vm-ip"
echo "$INSTANCE_ID" > "$DEPLOY_DIR/.instance-id"
