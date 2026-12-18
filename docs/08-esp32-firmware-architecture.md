# M5 ESP32 Firmware Architecture & Validation Plan

> **Status:** Phase 6 (M5 Planning — Conditionally Reviewed). **Firmware implementation is BLOCKED** until the Hardware Dependency Gate in [07-hardware-requirements.md](./07-hardware-requirements.md) is satisfied.

---

## 1. Compatibility with Existing Backend (M1–M4)

The ESP32 firmware must implement the **exact** MQTT over TLS contract already verified in M1–M4:

- **Broker:** `mqtts://<LAN_OR_HOST_IP>:8883` (TLS 1.2+, CA verified via embedded `ca.crt` PEM)
- **Authentication:** Username = `deviceId` (e.g., `esp32-greenhouse-01`), Password = device-specific password in Mosquitto `pwfile` (future production: mTLS client cert + key).
- **Topics:**
  - Publish `agrisense/devices/{deviceId}/telemetry` (QoS 1)
  - Publish `agrisense/devices/{deviceId}/status` (QoS 1, retained, LWT `{"deviceId":"...","status":"offline"}`)
  - Subscribe `agrisense/devices/{deviceId}/commands` (QoS 1)
  - Publish `agrisense/devices/{deviceId}/acks` (QoS 1)
- **Payloads:** Exact v1 JSON schemas defined in [02-data-flow.md](./02-data-flow.md) (`schemaVersion: 1`, `WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`).

---

## 2. Firmware Stack & Modular Architecture (`firmware/esp32/`)

Recommended toolchain: **PlatformIO** (C++ / Arduino framework for ESP32) so pure C++ logic (validation, calibration, safety timers) can be unit-tested on host (`native` env) separately from hardware drivers!

```text
firmware/esp32/
├── platformio.ini          # esp32dev + native unit-test environments
├── include/
│   ├── config.example.h    # Wi-Fi, MQTT host/port, deviceId, calibration constants (no secrets)
│   └── ca_cert.h           # Local dev CA certificate (public ca.crt PEM only, never ca.key!)
├── src/
│   ├── main.cpp            # Non-blocking millis() scheduler + esp_task_wdt
│   ├── sensors.cpp         # ADC multi-sample averaging, calibration, bounds/NaN fault detection
│   ├── actuators.cpp       # Relay driver, boot-safe OFF, local max-runtime cutoff
│   ├── safety.cpp          # Independent local watchdog & disconnect/fault fail-safe state machine
│   └── mqtt_client.cpp     # Espressif esp-mqtt (TLS + QoS 1 + LWT) + bounded FreeRTOS command queue
└── test/                   # Native host unit tests for calibration, JSON parsing, and safety timers
```

---

## 3. Core Firmware Safety & Resilience Design (With Explicit Assumptions)

1. **Safe Relay Defaults:**
   - In `setup()`, configure relay GPIOs to the confirmed `OFF` logic level **before** enabling Wi-Fi or MQTT.
   - Hardware `10kΩ` pull resistors on relay GPIOs must match the confirmed relay polarity (`active-LOW` vs `active-HIGH`) so relays stay `OFF` while GPIOs are high-impedance during boot/reset/flashing.
2. **Independent Local Pump Safety Timer:**
   - Whenever `WATER_PUMP` turns `ON` (via `AUTOMATION` or `MANUAL`), record `pumpOnStartedAtMs = millis()` and `pumpMaxDurationMs` (capped at `min(cmd.maxDurationSec, HARD_LOCAL_PUMP_CAP_SEC)`).
   - **Assumption:** `HARD_LOCAL_PUMP_CAP_SEC` (e.g. `120s` demonstration default) must be sized against the confirmed pump flow rate (L/min) and reservoir/bed capacity so a stuck-ON state cannot overflow or run dry.
   - Every loop iteration checks `millis() - pumpOnStartedAtMs >= pumpMaxDurationMs`; if exceeded, firmware **immediately forces the pump relay `OFF`** locally without waiting for the cloud backend, and publishes a state/ack update if connected.
3. **Disconnect, Reset, Brownout & Sensor Fault Fail-Safe:**
   - **Disconnect Cutoff (`15s` default):** If Wi-Fi/MQTT disconnects while `WATER_PUMP` is `ON` for longer than `OFFLINE_PUMP_GRACE_SEC` (configurable demonstration default `15s`), force `WATER_PUMP` `OFF` locally. **Assumption:** `15s` assumes normal Wi-Fi roams recover faster than `15s` and that unattended irrigation beyond `15s` without cloud supervision is unsafe.
   - **Reset & Brownout (`BOR`):** Keep ESP32 brownout detector enabled so voltage sags trigger a clean reset; **assumption:** external `10kΩ` pull resistors hold the relay `OFF` even if the `3.3V` rail sags while the `5V` coil rail remains energized.
   - **Sensor Faults:** If sensor reads `NaN` or out-of-range ADC/I2C values, mark sensor fault, do not publish fabricated defaults, and force dependent actuators `OFF`.
4. **Hardware Watchdog (`esp_task_wdt`):**
   - Enable ESP32 task watchdog (e.g. `10s` timeout) fed in the main non-blocking `loop()` so any TLS/Wi-Fi hang triggers a clean reboot into safe `OFF` relay state.
5. **Non-Blocking Reconnect:**
   - Exponential backoff (`2s` -> `30s`) for Wi-Fi and MQTT reconnection without `delay()` blocking local safety checks.
6. **TLS Certificate, SANs & Credential Provisioning:**
   - **Mosquitto ACL Compatibility:** Firmware MQTT `username` MUST equal `{deviceId}` (e.g. `esp32-greenhouse-01`) to satisfy `acl.conf` (`pattern write agrisense/devices/%u/...`, `pattern read agrisense/devices/%u/commands`), with a unique device password in `pwfile`.
   - **LAN IP/Hostname SAN Requirement:** `generate-certs.sh` currently includes `localhost` and `127.0.0.1`. Because a physical ESP32 connects over Wi-Fi to the broker's **LAN IP** (or LAN hostname), `generate-certs.sh` must be extended to include the broker's LAN IP in `server.crt` SANs before physical TLS testing.
   - Embed **only** the public `ca.crt` PEM in `ca_cert.h` (never `ca.key` or `server.key`). Keep Wi-Fi SSID/password and MQTT device password in a gitignored `secrets.h` (with a committed `config.example.h`).

---

## 4. Verification Split: Host/Simulated vs. Physical Hardware

| Verification Item | Testable Without Hardware (Host / Simulator) | Requires Physical Hardware |
| :--- | :--- | :--- |
| Calibration math & ADC-to-% mapping | Yes (PlatformIO `native` unit tests) | Yes (wet/dry soil calibration curve) |
| JSON command validation & ack formatting | Yes (host unit tests + Mosquitto TLS) | — |
| Local pump max-runtime & disconnect cutoff logic | Yes (mocked `millis()` unit tests) | Yes (bench test with relay + LED/12V load) |
| Firmware compilation (`pio run`) | Yes (PlatformIO CI build) | — |
| Wi-Fi + TLS `8883` handshake on ESP32 heap | No | **Yes** (real ESP32 + LAN IP SAN cert) |
| Sensor electrical stability & relay flyback | No | **Yes** (multimeter / oscilloscope / bench load) |

---

## 5. M5 Implementation Plan (Next Steps After Approval)
1. Confirm exact ESP32 board model and sensor hardware from owner.
2. Add LAN IP SAN support to `generate-certs.sh` if needed for physical ESP32 connection.
3. Implement `firmware/esp32/` modules + PlatformIO `native` unit tests for safety/calibration/command parsing.
4. Verify `pio test` (host unit tests) and `pio run` (ESP32 firmware compile).
5. Provide owner flashing & bench-test checklist (marking physical hardware tests unverified until executed on real hardware).
