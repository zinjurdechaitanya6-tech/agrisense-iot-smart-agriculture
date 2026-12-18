# Sensor Simulation Strategy & Synthetic Dataset

> **Status:** Phase 1 — Planned Specification (Simulator-First Development).

---

## 1. Simulator-First Philosophy

Physical ESP32 hardware is not assumed to be available during development. A standalone **Virtual Device Simulator** (`apps/simulator`) will implement the exact MQTT + TLS contract defined in [02-data-flow.md](./02-data-flow.md), allowing full end-to-end testing of ingestion, automation, safety cutoffs, WebSockets, and analytics before flashing any hardware.

---

## 2. Physical Environment & Sensor Modeling

The simulator models a greenhouse/plot environment over time (`dt` step, default `5s`–`15s`, configurable speed multiplier e.g. `1x`, `10x`, `60x`):

1. **Temperature (`temperatureC`):**
   - Diurnal sinusoidal curve (e.g., `18°C` night low, `34°C` afternoon peak) + Gaussian noise.
   - Drops toward ambient/target when `fan === 'ON'`.
2. **Air Humidity (`humidityPct`):**
   - Inversely correlated with temperature + slight increase during irrigation + Gaussian noise, clamped to `[0, 100]`.
3. **Soil Moisture (`soilMoisturePct`):**
   - Continuous evaporation/drainage decay proportional to temperature.
   - Increases at a realistic rate (e.g., `+0.8%/sec`) when `pump === 'ON'`, with a slight percolation lag after `pump` turns `OFF`.
4. **Light Intensity (`lightLux`):**
   - Diurnal solar curve (`0 lux` at night, up to `~45,000 lux` midday).
   - Adds supplemental `+8,000 lux` when `light === 'ON'`.

---

## 3. Fault Injection Modes (For Safety Verification)

The simulator supports CLI flags or HTTP/stdin triggers to inject realistic failures:

| Fault Mode | Simulated Behavior | Expected Platform Response |
| :--- | :--- | :--- |
| `sensor-nan` | Sends `null` / out-of-range value (e.g., `-999`) or `sensorFaults: ["DHT22_READ_FAIL"]` | Automation stops affected actuator, raises `CRITICAL` alert |
| `stuck-sensor` | Freezes `soilMoisturePct` at `20%` even while `pump === 'ON'` | Max pump runtime cutoff triggers, pump forced `OFF`, cooldown enforced |
| `network-drop` | Abruptly closes TCP/TLS socket without MQTT `DISCONNECT` | Mosquitto publishes LWT `offline`; dashboard marks device offline |
| `ack-timeout` | Receives command but drops `acks` response | Backend marks command `TIMEOUT` and alerts operator |
