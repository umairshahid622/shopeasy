#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "============================================================"
echo " Starting ShopEasy in GitHub Codespaces"
echo "============================================================"

# Wait for Docker daemon inside Codespace to become ready
for i in $(seq 1 30); do
  if docker info >/dev/null 2>&1; then
    break
  fi
  echo "Waiting for Docker daemon... (${i}/30)"
  sleep 2
done

chmod +x scripts/*.sh scripts/load-test.mjs

if [ ! -f .env ]; then
  cp .env.example .env
fi

# Build versioned images once if not already present
if ! docker image inspect shopeasy/catalogue-service:v1 >/dev/null 2>&1; then
  ./scripts/build-versions.sh
fi

docker compose up -d
docker compose ps

# Automatically set forwarded port 8080 to Public when running inside GitHub Codespaces
if [ -n "${CODESPACE_NAME:-}" ] && command -v gh >/dev/null 2>&1; then
  gh codespace ports visibility 8080:public -c "$CODESPACE_NAME" 2>/dev/null || true
  echo ""
  echo "Public Cloud URL: https://${CODESPACE_NAME}-8080.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
fi

echo "============================================================"
echo " ShopEasy is running on port 8080!"
echo " Demo login: demo@shopeasy.local / Password123!"
echo "============================================================"
