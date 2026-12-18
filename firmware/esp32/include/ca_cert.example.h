#pragma once

// =============================================================================
// Copy this file to include/ca_cert.h (gitignored) and paste the contents of
// infra/mosquitto/certs/ca.crt (PUBLIC CA CERTIFICATE ONLY — NEVER ca.key!).
// =============================================================================

static const char* AGRISENSE_CA_CERT = R"EOF(
-----BEGIN CERTIFICATE-----
PASTE_PUBLIC_CA_CERT_FROM_infra_mosquitto_certs_ca_crt_HERE
-----END CERTIFICATE-----
)EOF";
