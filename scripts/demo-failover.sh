#!/usr/bin/env bash
set -euo pipefail

# Demonstrates Fault Tolerance (Nginx failover) + Automatic Recovery (Docker restart + healthcheck)

BASE_URL="${1:-http://localhost:${HTTP_PORT:-8080}}"
CURL_OPTS=(--noproxy 'localhost,127.0.0.1' -sS)

echo "============================================================"
echo " ShopEasy Demo 2: Container Failure & Automatic Recovery"
echo "============================================================"

echo ""
echo "[Step 1] Current cluster container status:"
docker compose ps

echo ""
echo "[Step 2] Triggering an in-container process crash via POST /api/products/simulate-crash..."
CRASH_RESP=$(curl "${CURL_OPTS[@]}" -X POST "${BASE_URL}/api/products/simulate-crash")
echo "  -> Response: ${CRASH_RESP}"
CRASHED_INSTANCE=$(echo "$CRASH_RESP" | sed -n 's/.*"crashedInstance":"\([^"]*\)".*/\1/p')
TARGET_CONTAINER="shopeasy-${CRASHED_INSTANCE:-catalogue-1}"
echo "  -> Target container crashing with exit code 1: ${TARGET_CONTAINER}"
sleep 0.4

echo ""
echo "[Step 3] Sending 12 immediate requests to verify ZERO DOWNTIME via Nginx failover:"
SUCCESS=0
for i in $(seq 1 12); do
  HEADERS=$(curl "${CURL_OPTS[@]}" -D - -o /dev/null "${BASE_URL}/api/products?failover=${i}")
  STATUS=$(echo "$HEADERS" | awk 'NR==1 {print $2}')
  SERVED_BY=$(echo "$HEADERS" | awk -F': ' 'tolower($1)=="x-served-by" {gsub("\r",""); print $2}')
  printf "  Probe #%02d -> HTTP %s | Served by: %s\n" "$i" "$STATUS" "${SERVED_BY:-unknown}"
  if [ "$STATUS" = "200" ]; then
    SUCCESS=$((SUCCESS + 1))
  fi
  sleep 0.2
done
echo "  -> Result: ${SUCCESS}/12 requests succeeded during replica crash & restart!"

echo ""
echo "[Step 4] Waiting for Docker restart policy & HEALTHCHECK to restore ${TARGET_CONTAINER}..."
for attempt in $(seq 1 20); do
  STATUS_STR=$(docker inspect --format '{{.State.Status}}' "$TARGET_CONTAINER" 2>/dev/null || echo "unknown")
  HEALTH=$(docker inspect --format '{{.State.Health.Status}}' "$TARGET_CONTAINER" 2>/dev/null || echo "starting")
  RESTARTS=$(docker inspect --format '{{.RestartCount}}' "$TARGET_CONTAINER" 2>/dev/null || echo "0")
  printf "  Check #%02d -> state=%-10s health=%-10s restartCount=%s\n" "$attempt" "$STATUS_STR" "$HEALTH" "$RESTARTS"
  if [ "$STATUS_STR" = "running" ] && [ "$HEALTH" = "healthy" ] && [ "$RESTARTS" -ge 1 ]; then
    echo "  -> ${TARGET_CONTAINER} automatically restarted (RestartCount=${RESTARTS}) and passed HEALTHCHECK!"
    break
  fi
  sleep 2
done

echo ""
echo "[Step 5] Verifying all 3 replicas are back in Nginx rotation (waiting 10s for fail_timeout)..."
sleep 10
for i in $(seq 1 6); do
  SERVED_BY=$(curl "${CURL_OPTS[@]}" -D - -o /dev/null "${BASE_URL}/api/products?recovered=${i}" | awk -F': ' 'tolower($1)=="x-served-by" {gsub("\r",""); print $2}')
  printf "  Post-recovery #%02d -> Served by: %s\n" "$i" "${SERVED_BY:-unknown}"
done

echo "============================================================"
