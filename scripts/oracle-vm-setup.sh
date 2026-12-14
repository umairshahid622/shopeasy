#!/usr/bin/env bash
set -euo pipefail

# One-shot setup script for an Oracle Cloud (OCI) Always Free Ubuntu 24.04 VM
# Works on both Ampere ARM (VM.Standard.A1.Flex) and AMD Micro (VM.Standard.E2.1.Micro)
# Handles OCI's default iptables firewall rule for HTTP port 80 automatically!

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "============================================================"
echo " ShopEasy Oracle Cloud (OCI) Ubuntu VM Setup"
echo "============================================================"

# 1. Create 2 GB swap file if none exists (essential on 1 GB E2.1.Micro VMs)
if [ "$(swapon --show | wc -l)" -eq 0 ]; then
  echo "[1/5] Creating 2 GB swap file..."
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  if ! grep -q '/swapfile' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
else
  echo "[1/5] Swap already configured — skipping."
fi

# 2. Open HTTP port 80 in OCI's host iptables firewall (OCI blocks port 80 by default!)
echo "[2/5] Opening TCP port 80 in Oracle Cloud VM iptables firewall..."
if ! sudo iptables -C INPUT -m state --state NEW -p tcp --dport 80 -j ACCEPT 2>/dev/null; then
  sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || \
    sudo iptables -I INPUT 1 -m state --state NEW -p tcp --dport 80 -j ACCEPT
fi
if command -v netfilter-persistent >/dev/null 2>&1; then
  sudo netfilter-persistent save || true
fi

# 3. Install Docker Engine & Docker Compose plugin if not installed
if ! command -v docker >/dev/null 2>&1; then
  echo "[3/5] Installing Docker Engine & Docker Compose plugin..."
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
  TARGET_USER="${SUDO_USER:-${USER:-ubuntu}}"
  if id "$TARGET_USER" >/dev/null 2>&1; then
    sudo usermod -aG docker "$TARGET_USER"
  fi
else
  echo "[3/5] Docker already installed — skipping."
fi

# 4. Generate production .env exposed on port 80
if [ ! -f .env ]; then
  echo "[4/5] Creating .env (port 80 with generated random secrets)..."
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
  echo "[4/5] Existing .env found — keeping current configuration."
fi

# 5. Build versioned Docker images & launch stack
echo "[5/5] Building versioned Docker images and starting ShopEasy on port 80..."
chmod +x scripts/*.sh scripts/load-test.mjs
sudo docker compose down 2>/dev/null || true
sudo ./scripts/build-versions.sh
sudo docker compose up -d
sudo docker compose ps

PUBLIC_IP=$(curl -s --max-time 3 ifconfig.me || echo "<OCI_PUBLIC_IP>")
echo ""
echo "============================================================"
echo " ShopEasy is live at: http://${PUBLIC_IP}"
echo " Demo login: demo@shopeasy.local / Password123!"
echo " Note: Ensure TCP port 80 is also allowed in your OCI VCN"
echo "       Security List (Ingress Rule: 0.0.0.0/0 -> Port 80)."
echo "============================================================"
