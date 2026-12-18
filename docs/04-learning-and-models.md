# Automation Engine, Safety Logic & Learning

> **Status:** Phase 4 (M3) — Deterministic Automation & Safety State Machine Implemented in `apps/backend/src/automation` and `apps/backend/src/actuators`.

> [!IMPORTANT]
> **Hardware Safety Requirement:** Cloud-side safety interlocks (`maxRuntimeSec`, `cooldownSec`, sensor fault cutoffs) are **not** a substitute for edge hardware protection. Physical ESP32 firmware (M5) must implement an independent local `millis()` / hardware watchdog timer per relay so the pump shuts off locally if cloud connectivity or MQTT commands are lost. All M3 safety tests were verified against the virtual simulator, not physical hardware.

---

## 1. Deterministic Automation Engine

Each device has independent rule configurations for its 3 actuators, evaluated on every valid telemetry message when `device.control_mode === 'AUTO'`:

| Actuator | Controlled Metric | ON Condition (Example) | OFF Condition (Hysteresis) |
| :--- | :--- | :--- | :--- |
| **Water Pump** | Soil Moisture (`%`) | `soilMoisturePct < 35.0` | `soilMoisturePct >= 50.0` |
| **Cooling Fan** | Temperature (`°C`) | `temperatureC > 30.0` | `temperatureC <= 26.0` |
| **Grow Light** | Light Intensity (`lux`) | `lightLux < 3000` (within active schedule window) | `lightLux >= 6000` (or outside schedule window) |

### Hysteresis & Anti-Chatter
- Separate `on_threshold` and `off_threshold` prevent rapid relay cycling around a single setpoint.
- Minimum state hold time (e.g., `30s`) prevents toggling on transient single-sample noise.

---

## 2. Mandatory Safety State Machine

Safety rules **override** both automated rules and manual commands:

1. **Sensor Range & Fault Validation:**
   - Valid physical bounds:
     - `soilMoisturePct`: `0.0 – 100.0`
     - `temperatureC`: `-20.0 – 80.0`
     - `humidityPct`: `0.0 – 100.0`
     - `lightLux`: `0.0 – 150000.0`
   - Readings outside bounds, `NaN`, or flagged in `health.sensorFaults` are marked invalid.
   - **Action on fault:** Immediately command affected actuator `OFF`, raise a `CRITICAL` alert, and block `AUTO` actuation until valid readings resume.
2. **Stale Telemetry / Heartbeat Timeout:**
   - If no telemetry arrives within `3 × expectedInterval` (e.g., `45s` for `15s` interval) or LWT marks device `offline`, mark device stale and raise an alert.
   - **Edge Fail-Safe (ESP32 Firmware):** ESP32 maintains an independent hardware/millis timer per relay. If `pump` exceeds `maxDurationSec` without a renewal/stop command, firmware forces the relay `OFF` locally.
3. **Maximum Pump Runtime:**
   - Hard cap per irrigation cycle (e.g., `max_runtime_sec = 120s`).
   - Even if soil moisture has not yet reached `off_threshold`, the pump is forced `OFF` when `runtime >= max_runtime_sec`.
4. **Mandatory Cooldown Period:**
   - After the pump turns `OFF` (whether by threshold or max runtime), a cooldown timer (`cooldown_sec`, e.g., `300s`) blocks any new `ON` command so water can percolate into the soil and sensors stabilize.
5. **Manual Override (`MANUAL` mode):**
   - Operators can switch a device to `MANUAL` to control actuators directly, while **max pump runtime** and **sensor fault cutoffs** remain enforced unless explicitly bypassed by an `ADMIN` emergency action.

---

## 3. Adaptive / Learning & Predictive Irrigation Readiness

- **Implemented Now (M1–M5):** Purely deterministic rule engine (`apps/backend/src/automation/automation.service.ts`) using configurable per-device/per-crop `AutomationRule` hysteresis (`onThreshold`, `offThreshold`), `maxRuntimeSec` (default `120s`), `cooldownSec` (default `300s`), `minHoldSec` (default `30s`), and `staleTimeoutSec` (default `60s`), paired with edge `SafetyFsm` enforcement. **No trained ML/predictive model or external weather API integration is currently implemented.**
- **Historical Data Foundation (Implemented):**
  - `SensorReading` (`sensor_readings`, indexed by `(deviceId, recordedAt DESC)`) stores `soilMoisture` (`%`), `temperature` (`°C`), `humidity` (`%`), `lightIntensity` (`lux`), and `recordedAt` (`Timestamptz(6)`).
  - `ActuatorCommand` (`actuator_commands`, indexed by `(deviceId, issuedAt DESC)`) records `actuatorType`, `action`, `source` (`AUTOMATION` / `MANUAL`), `status`, `issuedAt`, and `ackedAt` — providing a verifiable log of past irrigation events.
- **Proposed Predictive & Rule Enhancements (Future Work — Not Yet Implemented):**
  1. **Soil Moisture Decline Rate:** Estimate `d(soilMoisture)/dt` over non-irrigating intervals from `sensor_readings` to forecast time-to-`onThreshold`.
  2. **Temperature & Humidity Correlation:** Account for higher evapotranspiration rates when `temperature` is high and `humidity` is low.
  3. **Irrigation Event Exclusion & Absorption Modeling:** Filter out windows around `ActuatorCommand` (`WATER_PUMP`, `ON`, `ACKNOWLEDGED`) so percolation spikes do not skew drying-rate estimation.
  4. **Combined Sensor Conditions (Future `AutomationModule` Extension):** Optional cross-sensor gating (e.g., requiring `lightIntensity > minLux` alongside `soilMoisture < onThreshold` for daytime-only irrigation) implemented inside NestJS rather than external tools like Node-RED.
  5. **Weather API Rain-Skip Integration (Future `AutomationModule` Extension):** Advisory forecast check to skip scheduled/automatic irrigation when rain is predicted for outdoor plots.
  6. **Uncertainty & Safety Boundary:** Any future predictive recommendation, combined condition, or weather-skip rule must remain advisory or bounded by the existing deterministic safety interlocks (`maxRuntimeSec`, `cooldownSec`, sensor-fault cutoff, and edge `SafetyFsm`) and never bypass them.
