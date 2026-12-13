#!/usr/bin/env bash
set -euo pipefail

# Builds versioned Docker images for all ShopEasy services (v1, v2, and v2-broken for rollback demo)

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "============================================================"
echo " Building ShopEasy Versioned Docker Images (v1, v2, v2-broken)"
echo "============================================================"

echo ""
echo "[1/7] Building shopeasy/catalogue-service:v1 (Stable release)"
docker build --build-arg APP_VERSION=v1 --build-arg SIMULATE_BUG=false \
  -t shopeasy/catalogue-service:v1 ./services/catalogue-service

echo ""
echo "[2/7] Building shopeasy/catalogue-service:v2 (Feature release: 10% Flash Sale)"
docker build --build-arg APP_VERSION=v2 --build-arg SIMULATE_BUG=false \
  -t shopeasy/catalogue-service:v2 ./services/catalogue-service

echo ""
echo "[3/7] Building shopeasy/catalogue-service:v2-broken (Simulated faulty release for rollback demo)"
docker build --build-arg APP_VERSION=v2-broken --build-arg SIMULATE_BUG=true \
  -t shopeasy/catalogue-service:v2-broken ./services/catalogue-service

echo ""
echo "[4/7] Building shopeasy/auth-service:v1"
docker build --build-arg APP_VERSION=v1 \
  -t shopeasy/auth-service:v1 ./services/auth-service

echo ""
echo "[5/7] Building shopeasy/order-service:v1"
docker build --build-arg APP_VERSION=v1 \
  -t shopeasy/order-service:v1 ./services/order-service

echo ""
echo "[6/7] Building shopeasy/nginx:v1"
docker build --build-arg APP_VERSION=v1 \
  -t shopeasy/nginx:v1 ./nginx

echo ""
echo "[7/7] Verifying versioned images:"
docker images --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}\t{{.CreatedSince}}" | grep -E "REPOSITORY|shopeasy/"

echo ""
echo "Done! Start the full cluster with:"
echo "  docker compose up -d"
