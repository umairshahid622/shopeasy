#!/usr/bin/env bash
set -euo pipefail

# One-shot setup script for a fresh Ubuntu 24.04 LTS Azure VM (works on free-tier 1 GiB B1s / B2ats v2!)
# Usage on Azure VM:
#   chmod +x scripts/azure-vm-setup.sh
#   ./scripts/azure-vm-setup.sh

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "============================================================"
echo " ShopEasy Azure VM Setup (Ubuntu + Docker + Free-Tier Swap)"
echo "============================================================"

# 1. Create 2 GB swap file if none exists (prevents OOM during docker build on 1 GiB free-tier VMs)
if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  echo "[1/4] Creating 2 GB swap file for smooth builds on 1 GiB RAM VMs..."
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
else
  echo "[1/4] Swap already configured — skipping."
fi

# 2. Install Docker Engine + Compose plugin if not installed
if ! command -v docker >/dev/null 2>&1; then
  echo "[2/4] Installing Docker Engine & Docker Compose plugin..."
  export DEBIAN_FRONTEND=noninteractive
  sudo apt-get update
  sudo apt-get install -y ca-certificates curl
  sudo install -m 0755 -d /etc/apt/keyrings
  sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  sudo chmod a+r /etc/apt/keyrings/docker.asc
  echo \
    "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
    $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | \
    sudo tee /etc/apt/sources.list.d/docker.list >/dev/null
  sudo apt-get update
  sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  TARGET_USER="${SUDO_USER:-${USER:-azureuser}}"
  if id "$TARGET_USER" >/dev/null 2>&1; then
    sudo usermod -aG docker "$TARGET_USER"
  fi
else
  echo "[2/4] Docker already installed — skipping."
fi

# 3. Create production .env exposed on port 80
if [ ! -f .env ]; then
  echo "[3/4] Creating .env (port 80 with generated random secrets)..."
  RAND_PG=$(openssl rand -hex 12)
  RAND_JWT=$(openssl rand -hex 24)
  cat > .env <<EOF
POSTGRES_DB=shopeasy
POSTGRES_USER=shopeasy
POSTGRES_PASSWORD=${RAND_PG}
JWT_SECRET=${RAND_JWT}
CATALOGUE_VERSION=v1
AUTH_VERSION=v1
ORDER_VERSION=v1
NGINX_VERSION=v1
HTTP_PORT=80
EOF
else
  echo "[3/4] Existing .env found — keeping current configuration."
fi

# 4. Build versioned images & launch stack
echo "[4/4] Building versioned Docker images and starting ShopEasy on port 80..."
chmod +x scripts/*.sh scripts/load-test.mjs
sudo docker compose down 2>/dev/null || true
sudo ./scripts/build-versions.sh
sudo docker compose up -d
sudo docker compose ps

PUBLIC_IP=$(curl -s --max-time 3 ifconfig.me || echo "<AZURE_VM_PUBLIC_IP>")
echo ""
echo "============================================================"
echo " ShopEasy is live at: http://${PUBLIC_IP}"
echo " Demo login: demo@shopeasy.local / Password123!"
echo "============================================================"
