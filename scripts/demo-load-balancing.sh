#!/usr/bin/env bash
set -euo pipefail

# Demonstrates Nginx round-robin load balancing across catalogue-1, catalogue-2, and catalogue-3

BASE_URL="${1:-http://localhost:${HTTP_PORT:-8080}}"
REQUESTS="${2:-18}"

echo "============================================================"
echo " ShopEasy Demo 1: Nginx Load Balancing (${REQUESTS} requests)"
echo " Target: ${BASE_URL}/api/products"
echo "============================================================"

TMP_FILE="$(mktemp)"
trap 'rm -f "$TMP_FILE"' EXIT

for i in $(seq 1 "$REQUESTS"); do
  HEADERS=$(curl --noproxy 'localhost,127.0.0.1' -sS -D - -o /dev/null "${BASE_URL}/api/products?req=${i}")
  STATUS=$(echo "$HEADERS" | awk 'NR==1 {print $2}')
  SERVED_BY=$(echo "$HEADERS" | awk -F': ' 'tolower($1)=="x-served-by" {gsub("\r",""); print $2}')
  VERSION=$(echo "$HEADERS" | awk -F': ' 'tolower($1)=="x-app-version" {gsub("\r",""); print $2}')
  printf "Request #%02d -> HTTP %s | X-Served-By: %-12s | Version: %s\n" "$i" "$STATUS" "${SERVED_BY:-unknown}" "${VERSION:-unknown}"
  echo "${SERVED_BY:-unknown}" >> "$TMP_FILE"
done

echo ""
echo "--- Distribution Summary ---"
sort "$TMP_FILE" | uniq -c | awk '{printf "  %-14s : %d requests\n", $2, $1}'
echo "============================================================"
