# Validation & Performance Testing Plan (Step 11)

> **Status:** Repeatable Validation Plan & Hardware-Independent Software Baseline (`AGRISENSE_HARDWARE_CONFIRMED = 0`). Physical sensor accuracy, relay/load timing, end-to-end hardware telemetry latency, and battery runtime tests remain **PENDING** until hardware is confirmed and commissioned.

> [!CAUTION]
> **Safety & Integrity Rules:**
> - **No Physical Loads Without Datasheet Verification:** Do not connect or energize `12V DC` pump, fan, or grow-light loads until unloaded switching tests pass and all component ratings, fuses, wire gauges, and suppression are verified per [14-wiring-safety-and-commissioning.md](./14-wiring-safety-and-commissioning.md).
> - **No Fabricated Measurements:** Never mark any `PENDING` physical test as `PASS` without recorded bench/field evidence. Keep simulated/unit-test results strictly separate from physical hardware measurements.

---

## 1. Automated Hardware-Independent Software Baseline

Executed on `2026-12-18` with `AGRISENSE_HARDWARE_CONFIRMED = 0`:

| Suite | Command | Result | Duration | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **ESP32 Native C++** | `./firmware/esp32/run_native_tests.sh` | **PASS** (`17/17`, `0` failed, `0` ignored, exit `0`) | — | Covers `calibration`, `protocol`, `safety_fsm`, `mqtt_queue`, `Qos1OutboxTracker`, `MqttFragmentReassembler`. |
| **Frontend (Vitest)** | `npm run test:frontend` | **PASS** (`3` files, `10/10`, exit `0`) | `891 ms` | Covers auth, dashboard/WS, controls, rules, alerts, analytics UI. |
| **Backend (Jest)** | `npm run test:backend` | **PASS** (`6` suites, `21/21`, exit `0`) | `1.96 s` | Covers `auth`, `devices`, `telemetry`, `actuators`, `automation`, `alerts`. |
| **ESP32 Target Build** | `pio run -e esp32dev` | **BLOCKED** (External CDN) | — | Blocked on PlatformIO CDN `toolchain-riscv32-esp @ 15.2.0+20251204`. |

---

## 2. Sensor Accuracy Validation Plan (Physical — Pending)

> **Unit Precision Note:** For percentage-scale sensors (**soil moisture `%`** and **relative humidity `%RH`**), express accuracy tolerance in **percentage points (`pp`, i.e., `±X %` absolute difference)** rather than relative percentage error (`(measured - ref) / ref`), because relative percentage error becomes distorted near `0%`–`20%`. For **temperature (`°C`)**, use absolute `±°C`. For **light intensity (`lux`)**, use relative percentage error (`±%` of reading) above low-light floor or `±lux` at low lux.

| Sensor | Reference Instrument | Procedure | Target Acceptance Tolerance (Draft — Confirm Against Purchased Datasheet) |
| :--- | :--- | :--- | :--- |
| **Capacitive Soil Moisture (`GPIO34`)** | Calibrated reference soil moisture meter (or gravimetric dry/wet sample) | 1. Record raw ADC in air (`SOIL_DRY_ADC`) and water/saturated media (`SOIL_WET_ADC`).<br>2. Compare firmware `%` at dry, mid, and wet points across `>= 5` repeated readings. | Repeatability spread `<= ±3 pp`; calibrated error within reference + soil-type calibration tolerance (TBD per soil media). |
| **SHT31 Temperature (`0x44`)** | Calibrated reference thermometer / weather station | Place SHT31 in ventilated shield adjacent to reference sensor; wait `>= 10 min` thermal stabilization; log `>= 10` paired samples. | Within `±0.5 °C` to `±1.0 °C` of reference (SHT31 typical accuracy is tighter; verify exact breakout datasheet). |
| **SHT31 Humidity (`0x44`)** | Calibrated reference hygrometer / weather station | Log paired `%RH` samples alongside temperature after stabilization; avoid direct mist/condensation. | Within `±3 pp` (`±3 %RH`) of reference. |
| **BH1750 Light (`0x23`, `ADDR -> GND`)** | Calibrated reference lux meter | Position BH1750 optical window co-planar with reference lux sensor under shaded, indoor, and bright light levels; log `>= 5` paired readings per level. | Within `±15%` relative error above `100 lux` (or `±20 lux` below `100 lux`), accounting for window attenuation. |

---

## 3. Actuator Timing Validation Plan (Physical — Pending)

1. **Stage A — Unloaded Switching First (`12V` Disconnected):**
   - Verify startup/reboot keeps `GPIO25` (pump), `GPIO26` (fan), and `GPIO27` (grow light) in inactive OFF state.
   - Issue manual `ON` commands with explicit duration from dashboard/API; measure relay LED / driver output `ON` duration with stopwatch/logic analyzer and compare against `requested duration` and MQTT `acks` timestamp.
   - Verify `SafetyFsm` forces `OFF` at `maxRuntimeSec` (default `120s` or test-configured cap), enforces `cooldownSec`, and forces `OFF` on simulated Wi-Fi/MQTT disconnect without auto-resuming on reconnect.
2. **Stage B — Loaded `12V DC` Verification (Strictly Gated):**
   - Permitted **only** after fuses, wire gauges, PSU startup headroom, and motor flyback/suppression are verified from actual datasheets.
   - Repeat timing check under actual `12V DC` load and confirm zero ESP32 brownout resets during pump/fan startup.

---

## 4. System Performance Assessment

- **Firmware Publish Cadence:** `TELEMETRY_INTERVAL_MS = 10000UL` (`10 s` between valid telemetry publishes).
- **Dashboard Update Path:** ESP32 (`esp-mqtt` QoS 1) -> Mosquitto TLS (`8883`) -> NestJS `TelemetryService` (PostgreSQL `SensorReading`) -> Socket.IO `/realtime` (`telemetry:update`) -> Next.js `/dashboard`.
- **Simulated vs. Physical Separation:**
  - *Verified in Software:* Unit tests complete in `891 ms` (frontend, `10` tests) and `1.96 s` (backend, `21` tests); M3/M4 runtime audits previously verified simulator-to-dashboard WebSocket flow.
  - *Missing Physical Measurements:* End-to-end physical ESP32-to-dashboard latency (`t_ack_ui - t_cmd_issued` and `t_dashboard_render - t_esp32_publish`), Wi-Fi reconnect recovery time, and TLS handshake duration on real silicon remain **unmeasured**.

---

## 5. Optional Future Battery Runtime Assessment

> **Status:** Conceptual Methodology Only. No battery pack, BMS, solar panel, or power analyzer measurement exists in AgriSense.

If optional battery backup is evaluated later, runtime must be estimated **only** from measured power and verified battery parameters:

$$\text{Estimated Runtime (h)} = \frac{E_{\text{usable}} \text{ (Wh)} \times \eta_{\text{conv}}}{P_{\text{logic,avg}} \text{ (W)} + P_{\text{loads,avg}} \text{ (W)}}$$

- **Separate Domains:**
  - **Logic Domain (`5V` / `3.3V`):** Measure average current including ESP32 `10s` Wi-Fi/TLS TX bursts, sensors (`SHT31`, `BH1750`, soil), and relay-coil/driver draw.
  - **12V Load Domain:** Compute `P_loads,avg = V_load * I_load * duty_cycle` for pump, fan, and grow light separately, including startup surges.
- **Derating & Uncertainty:** Apply usable Depth-of-Discharge (DoD, e.g., `80%` LiFePO4 / `50%` lead-acid), DC-DC converter efficiency (`eta_conv`), and cold/hot temperature derating. Never claim measured runtime without a physical discharge test.

---

## 6. Validation Matrix

| Test ID | Objective | Equipment & Prerequisites | Procedure | Acceptance Criteria | Recorded Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **VAL-SW-01** | Verify ESP32 hardware-independent C++ safety/protocol/calibration logic | Host `clang++` | Run `./firmware/esp32/run_native_tests.sh` | `17/17` pass, `0` fail | `17/17` passed (exit `0`) | **PASS** |
| **VAL-SW-02** | Verify frontend dashboard, auth, controls, alerts, analytics | Node.js / Vitest | Run `npm run test:frontend` | All suites pass | `3` files, `10/10` passed (`891 ms`) | **PASS** |
| **VAL-SW-03** | Verify backend API, automation, safety, alerts, auth | Node.js / Jest | Run `npm run test:backend` | All suites pass | `6` suites, `21/21` passed (`1.96 s`) | **PASS** |
| **VAL-FW-01** | Compile ESP32 target firmware (`esp32dev`) | PlatformIO + `toolchain-riscv32-esp` | Run `pio run -e esp32dev` | Exit `0`, valid `.bin` | Blocked on CDN `toolchain-riscv32-esp` | **PENDING** |
| **VAL-SEN-01** | Validate soil moisture calibration & repeatability | Confirmed ESP32 + soil probe + reference meter | Measure air/mid/wet vs. reference (`>= 5` samples) | Spread `<= ±3 pp`, monotonic | Not performed | **PENDING** |
| **VAL-SEN-02** | Validate SHT31 temp & humidity accuracy | Confirmed ESP32 + SHT31 + reference weather station | Stabilize `10 min`, log `>= 10` paired points | Temp `<= ±1.0 °C`, RH `<= ±3 pp` | Not performed | **PENDING** |
| **VAL-SEN-03** | Validate BH1750 illuminance accuracy | Confirmed ESP32 + BH1750 + reference lux meter | Compare at low/mid/high light (`>= 5` samples each) | Within `±15%` (`>100 lux`) | Not performed | **PENDING** |
| **VAL-ACT-01** | Validate unloaded relay timing & `SafetyFsm` cutoff | Confirmed ESP32 + driver (`12V` disconnected) + stopwatch | Trigger `ON`, verify `maxRuntimeSec`, cooldown, disconnect OFF | Timing within `±1 s`; safe OFF on boot/fault/disconnect | Not performed | **PENDING** |
| **VAL-ACT-02** | Validate loaded `12V DC` pump/fan/light switching | Datasheet-verified PSU, fuses, suppression, `12V` loads | Run short controlled cycle; monitor `3.3V` rail stability | Zero brownout resets; `12V` load follows `reportedState` | Not performed | **PENDING** |
| **VAL-SYS-01** | Measure physical ESP32-to-dashboard telemetry & ACK latency | Running M1–M4 stack + flashed ESP32 | Timestamp `10` publishes & `5` manual commands | Telemetry `<= 10 s` cadence; UI reflects live updates | Not performed | **PENDING** |
| **VAL-BAT-01** | Measure optional battery backup runtime | Verified battery + BMS + power meter (optional) | Measure `P_logic,avg`, `P_loads,avg`, discharge test | Matches derated budget within `±15%` | Not performed (no battery) | **PENDING** |

---

## 7. Blank Validation Record Templates

### 7.1 Sensor Calibration & Accuracy Record
| Date | Sensor (`Soil`/`SHT31`/`BH1750`) | Reference Instrument | Reference Value | AgriSense Reading | Error (`pp` / `°C` / `%`) | Pass/Fail | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| | | | | | | | |

### 7.2 Actuator Timing Record
| Date | Actuator (`PUMP`/`FAN`/`LIGHT`) | Load State (`Unloaded`/`12V`) | Requested Duration (`s`) | Observed Duration (`s`) | Error (`s`) | Cooldown Enforced? | Brownout? | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| | | | | | | | | |

### 7.3 Power-Budget & Battery Assessment Record
| Date | Domain (`5V Logic` / `12V Load`) | Avg Voltage (`V`) | Avg Current (`A`) | Peak Inrush (`A`) | Duty Cycle (`%`) | Avg Power (`W`) | Battery Usable (`Wh`) | Est. Runtime (`h`) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| | | | | | | | | |
