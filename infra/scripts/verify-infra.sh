#!/usr/bin/env bash
set -euo pipefail

# Automated validation script for AgriSense M1 Infrastructure (PostgreSQL + Mosquitto TLS)
# Verifies all 13 runtime checks individually.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "${ROOT_DIR}"

if [[ ! -f .env ]]; then
  echo "Error: .env not found. Copy .env.example to .env and configure it." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source .env
set +a

: "${MQTT_DEVICE_02_ID:=esp32-greenhouse-02}"

echo "=== 0. Validate Docker Compose Configuration ==="
docker compose -f docker-compose.infra.yml config -q && echo "PASS: compose config valid"

echo "=== 1-2. PostgreSQL Container & Health Check ==="
docker compose -f docker-compose.infra.yml ps postgres
PG_HEALTH="$(docker inspect -f '{{.State.Health.Status}}' agrisense-postgres)"
echo "PostgreSQL health: ${PG_HEALTH}"
[[ "${PG_HEALTH}" == "healthy" ]]

echo "=== 3. PostgreSQL Authenticated Connection ==="
docker exec agrisense-postgres pg_isready -U "${POSTGRES_USER}" -d "${POSTGRES_DB}"
docker exec agrisense-postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -c "SELECT version();"

echo "=== 4. Mosquitto Container & Health Check ==="
docker compose -f docker-compose.infra.yml ps mosquitto
MQTT_HEALTH="$(docker inspect -f '{{.State.Health.Status}}' agrisense-mosquitto)"
echo "Mosquitto health: ${MQTT_HEALTH}"
[[ "${MQTT_HEALTH}" == "healthy" ]]

echo "=== 5-6. MQTT TLS 8883 & Valid Credentials ==="
docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_BACKEND_USER}" -P "${MQTT_BACKEND_PASSWORD}" \
  -t "agrisense/devices/${MQTT_DEVICE_ID}/commands" \
  -m '{"commandId":"test-1","action":"PING"}' -q 1
echo "PASS: Backend published over TLS 8883"

echo "=== 7. Invalid Credentials Rejection ==="
if docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_DEVICE_ID}" -P "wrong_password" \
  -t "agrisense/devices/${MQTT_DEVICE_ID}/telemetry" -m '{}' 2>/dev/null; then
  echo "FAIL: Invalid credentials accepted"
  exit 1
fi
echo "PASS: Invalid credentials rejected"

echo "=== 8. Anonymous Access Rejection ==="
if docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -t "agrisense/devices/${MQTT_DEVICE_ID}/telemetry" -m '{}' 2>/dev/null; then
  echo "FAIL: Anonymous access accepted"
  exit 1
fi
echo "PASS: Anonymous access rejected"

echo "=== 9-12. Pub/Sub & ACL Isolation Verification ==="
# Start backend subscriber in background for 4s to capture delivered messages
TMP_SUB="$(mktemp)"
docker exec agrisense-mosquitto mosquitto_sub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_BACKEND_USER}" -P "${MQTT_BACKEND_PASSWORD}" \
  -t "agrisense/devices/#" -v -W 4 > "${TMP_SUB}" 2>/dev/null &
SUB_PID=$!
sleep 1

# 9. Device A authorized telemetry publish (MUST be received)
docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_DEVICE_ID}" -P "${MQTT_DEVICE_PASSWORD}" \
  -t "agrisense/devices/${MQTT_DEVICE_ID}/telemetry" \
  -m '{"soilMoisturePct":45.0,"auth":"ok"}' -q 1

# 10. Device A unauthorized publish to Device B's telemetry (MUST NOT be received)
docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_DEVICE_ID}" -P "${MQTT_DEVICE_PASSWORD}" \
  -t "agrisense/devices/${MQTT_DEVICE_02_ID}/telemetry" \
  -m '{"soilMoisturePct":99.0,"auth":"denied"}' -q 1 || true

# 11. Device A unauthorized publish to commands (MUST NOT be received)
docker exec agrisense-mosquitto mosquitto_pub \
  -h localhost -p 8883 --cafile /mosquitto/certs/ca.crt \
  -u "${MQTT_DEVICE_ID}" -P "${MQTT_DEVICE_PASSWORD}" \
  -t "agrisense/devices/${MQTT_DEVICE_ID}/commands" \
  -m '{"action":"HACK"}' -q 1 || true

wait "${SUB_PID}" || true
cat "${TMP_SUB}"

grep -q "agrisense/devices/${MQTT_DEVICE_ID}/telemetry" "${TMP_SUB}"
echo "PASS: Device A authorized telemetry received"

if grep -q "agrisense/devices/${MQTT_DEVICE_02_ID}/telemetry" "${TMP_SUB}"; then
  echo "FAIL: Device A published to Device B topic!"
  rm -f "${TMP_SUB}"
  exit 1
fi
echo "PASS: Device A blocked from Device B topic"

if grep -q "agrisense/devices/${MQTT_DEVICE_ID}/commands" "${TMP_SUB}"; then
  echo "FAIL: Device A published to commands topic!"
  rm -f "${TMP_SUB}"
  exit 1
fi
echo "PASS: Device A blocked from publishing to commands topic"
rm -f "${TMP_SUB}"

echo "=== 13. PostgreSQL Volume Persistence Across Restart ==="
docker exec agrisense-postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" \
  -c "CREATE TABLE IF NOT EXISTS _m1_persist_check (id INT PRIMARY KEY, note TEXT); INSERT INTO _m1_persist_check (id, note) VALUES (1, 'persisted') ON CONFLICT (id) DO NOTHING;"
docker compose -f docker-compose.infra.yml restart postgres
sleep 3
PERSIST_VAL="$(docker exec agrisense-postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -tAc "SELECT note FROM _m1_persist_check WHERE id = 1;")"
[[ "${PERSIST_VAL}" == "persisted" ]]
docker exec agrisense-postgres psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -c "DROP TABLE _m1_persist_check;"
echo "PASS: PostgreSQL persistence verified across container restart"

echo "=== ALL 13 M1 RUNTIME CHECKS PASSED ==="
