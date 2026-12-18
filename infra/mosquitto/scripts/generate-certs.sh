#!/usr/bin/env bash
set -euo pipefail

# Generates a local development Certificate Authority (CA) and a TLS server
# certificate for Eclipse Mosquitto (port 8883).
# Private keys are never committed to version control (.gitignore).

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CERTS_DIR="$(cd "${SCRIPT_DIR}/../certs" 2>/dev/null || mkdir -p "${SCRIPT_DIR}/../certs" && cd "${SCRIPT_DIR}/../certs" && pwd)"

DAYS_CA=3650
DAYS_SERVER=825

echo "Generating AgriSense development TLS certificates in: ${CERTS_DIR}"

# 1. Generate CA private key and self-signed root certificate
openssl genrsa -out "${CERTS_DIR}/ca.key" 4096
openssl req -x509 -new -nodes \
  -key "${CERTS_DIR}/ca.key" \
  -sha256 \
  -days "${DAYS_CA}" \
  -subj "/C=US/ST=Dev/L=Local/O=AgriSense/OU=IoT-Dev/CN=AgriSense-Dev-CA" \
  -out "${CERTS_DIR}/ca.crt"

# 2. Generate Mosquitto server private key and CSR
openssl genrsa -out "${CERTS_DIR}/server.key" 2048
openssl req -new \
  -key "${CERTS_DIR}/server.key" \
  -subj "/C=US/ST=Dev/L=Local/O=AgriSense/OU=MQTT-Broker/CN=localhost" \
  -out "${CERTS_DIR}/server.csr"

# 3. Create SAN extension file for localhost, Docker service name, and 127.0.0.1
cat > "${CERTS_DIR}/server-ext.cnf" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage = digitalSignature, nonRepudiation, keyEncipherment, dataEncipherment
extendedKeyUsage = serverAuth
subjectAltName = @alt_names

[alt_names]
DNS.1 = localhost
DNS.2 = mosquitto
DNS.3 = agrisense-mosquitto
IP.1 = 127.0.0.1
EOF

# 4. Sign server certificate with CA
openssl x509 -req \
  -in "${CERTS_DIR}/server.csr" \
  -CA "${CERTS_DIR}/ca.crt" \
  -CAkey "${CERTS_DIR}/ca.key" \
  -CAcreateserial \
  -out "${CERTS_DIR}/server.crt" \
  -days "${DAYS_SERVER}" \
  -sha256 \
  -extfile "${CERTS_DIR}/server-ext.cnf"

# 5. Clean up CSR and set readable permissions for Mosquitto container (uid 1883)
rm -f "${CERTS_DIR}/server.csr" "${CERTS_DIR}/server-ext.cnf"
chmod 600 "${CERTS_DIR}/ca.key"
chmod 644 "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt" "${CERTS_DIR}/server.key"

# 6. Verify certificate chain
openssl verify -CAfile "${CERTS_DIR}/ca.crt" "${CERTS_DIR}/server.crt"
echo "TLS certificates generated and verified successfully."
