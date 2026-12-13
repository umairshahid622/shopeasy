#!/usr/bin/env bash
set -euo pipefail

# Demonstrates Versioned Image Deployment & Instant Rollback of a Bad Release
# Prerequisite: Run ./scripts/build-versions.sh first so v1, v2, and v2-broken images exist locally.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

BASE_URL="${1:-http://localhost:${HTTP_PORT:-8080}}"

probe_api() {
  local headers status version served_by
  headers=$(curl --noproxy 'localhost,127.0.0.1' -sS -D - -o /dev/null "${BASE_URL}/api/products?t=$(date +%s)")
  status=$(echo "$headers" | awk 'NR==1 {print $2}')
  version=$(echo "$headers" | awk -F': ' 'tolower($1)=="x-app-version" {gsub("\r",""); print $2}')
  served_by=$(echo "$headers" | awk -F': ' 'tolower($1)=="x-served-by" {gsub("\r",""); print $2}')
  echo "HTTP ${status} | version=${version:-unknown} | servedBy=${served_by:-unknown}"
}

echo "============================================================"
echo " ShopEasy Demo 3: Bad Release Rollout & Quick Rollback"
echo "============================================================"

echo ""
echo "[Step 1] Baseline check on stable v1:"
echo "  -> $(probe_api)"

echo ""
echo "[Step 2] Deploying FAULTY release (shopeasy/catalogue-service:v2-broken)..."
CATALOGUE_VERSION=v2-broken docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3
sleep 4

echo ""
echo "[Step 3] Smoke testing after v2-broken deployment:"
RESULT=$(probe_api)
echo "  -> ${RESULT}"

if echo "$RESULT" | grep -q "HTTP 200"; then
  echo "  Unexpectedly received HTTP 200 — check that v2-broken image was built via ./scripts/build-versions.sh"
else
  echo "  !! ALERT: Bad release detected (non-200 response). Initiating instant rollback to v1..."
fi

echo ""
echo "[Step 4] Rolling back all catalogue replicas to known-good image tag v1..."
CATALOGUE_VERSION=v1 docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3

echo "  Waiting for rolled-back containers to report healthy..."
for attempt in $(seq 1 20); do
  H1=$(docker inspect --format '{{.State.Health.Status}}' shopeasy-catalogue-1 2>/dev/null || echo "starting")
  H2=$(docker inspect --format '{{.State.Health.Status}}' shopeasy-catalogue-2 2>/dev/null || echo "starting")
  H3=$(docker inspect --format '{{.State.Health.Status}}' shopeasy-catalogue-3 2>/dev/null || echo "starting")
  echo "  Health check #${attempt}: catalogue-1=${H1}, catalogue-2=${H2}, catalogue-3=${H3}"
  if [ "$H1" = "healthy" ] && [ "$H2" = "healthy" ] && [ "$H3" = "healthy" ]; then
    break
  fi
  sleep 2
done

echo ""
echo "[Step 5] Verifying service restoration on v1:"
for i in 1 2 3; do
  echo "  Check #${i} -> $(probe_api)"
done

echo ""
echo "Rollback complete! To deploy the HEALTHY v2 Flash Sale release instead, run:"
echo "  CATALOGUE_VERSION=v2 docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3"
echo "============================================================"
