#!/usr/bin/env bash
set -euo pipefail

# Initializes Mosquitto pwfile with the backend account and initial dev device(s)
# using credentials from .env.

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
ENV_FILE="${ROOT_DIR}/.env"
CONFIG_DIR="${ROOT_DIR}/infra/mosquitto/config"
PWFILE="${CONFIG_DIR}/pwfile"

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Error: ${ENV_FILE} not found. Copy .env.example to .env first." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1090
source "${ENV_FILE}"
set +a

: "${MQTT_BACKEND_USER:?MQTT_BACKEND_USER is required in .env}"
: "${MQTT_BACKEND_PASSWORD:?MQTT_BACKEND_PASSWORD is required in .env}"
: "${MQTT_DEVICE_ID:?MQTT_DEVICE_ID is required in .env}"
: "${MQTT_DEVICE_PASSWORD:?MQTT_DEVICE_PASSWORD is required in .env}"
: "${MQTT_DEVICE_02_ID:=esp32-greenhouse-02}"
: "${MQTT_DEVICE_02_PASSWORD:?MQTT_DEVICE_02_PASSWORD is required in .env}"

rm -f "${PWFILE}"
touch "${PWFILE}"

if command -v mosquitto_passwd >/dev/null 2>&1; then
  mosquitto_passwd -b "${PWFILE}" "${MQTT_BACKEND_USER}" "${MQTT_BACKEND_PASSWORD}"
  mosquitto_passwd -b "${PWFILE}" "${MQTT_DEVICE_ID}" "${MQTT_DEVICE_PASSWORD}"
  mosquitto_passwd -b "${PWFILE}" "${MQTT_DEVICE_02_ID}" "${MQTT_DEVICE_02_PASSWORD}"
else
  docker run --rm -v "${CONFIG_DIR}:/mosquitto/config" eclipse-mosquitto:2.0 \
    sh -c "mosquitto_passwd -b /mosquitto/config/pwfile '${MQTT_BACKEND_USER}' '${MQTT_BACKEND_PASSWORD}' && \
           mosquitto_passwd -b /mosquitto/config/pwfile '${MQTT_DEVICE_ID}' '${MQTT_DEVICE_PASSWORD}' && \
           mosquitto_passwd -b /mosquitto/config/pwfile '${MQTT_DEVICE_02_ID}' '${MQTT_DEVICE_02_PASSWORD}'"
fi

chmod 644 "${PWFILE}"
echo "Mosquitto pwfile initialized at ${PWFILE}."
