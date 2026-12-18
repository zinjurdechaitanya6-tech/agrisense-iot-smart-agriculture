# Testing Strategy, Roadmap & Validation Log

> **Status:** Phase 1 — Planning Complete.

---

## 1. Testing Strategy

| Layer | Test Type | Scope & Tools |
| :--- | :--- | :--- |
| **Backend Automation & Safety** | Unit Tests (`Jest`) | Hysteresis transitions, max pump runtime, cooldown enforcement, sensor fault cutoff, stale telemetry |
| **Backend API & Ingestion** | Integration Tests (`Jest` + `Supertest` + Test DB) | Auth/RBAC, device CRUD, MQTT message -> PostgreSQL persistence, analytics queries |
| **End-to-End (Simulated)** | E2E Pipeline Tests | Mosquitto TLS + Simulator + NestJS + PostgreSQL: verify telemetry -> rule trigger -> command -> ack -> WebSocket event |
| **Fault & Resilience** | Chaos / Fault Injection | Simulator fault modes (`stuck-sensor`, `sensor-nan`, `network-drop`, `ack-timeout`) |
| **Frontend** | Component & E2E (`Vitest` / `Playwright`) | Auth flow, live WebSocket chart updates, rule editor validation, manual actuator toggle |
| **ESP32 Firmware** | Static Build + Hardware Checklist | Compile check via PlatformIO/Arduino CLI; **physical hardware integration explicitly marked unverified until tested on real ESP32** |

---

## 2. Development Roadmap & Milestones

| Milestone | Scope | Key Deliverables |
| :--- | :--- | :--- |
| **M1: Infrastructure & MQTT Broker** | Local Docker Compose, PostgreSQL schema/migrations, Mosquitto with TLS + ACLs | `docker-compose.yml`, `infra/mosquitto/`, DB schema |
| **M2: Simulator & NestJS Core** | Simulator CLI, NestJS `AuthModule`, `DevicesModule`, `MqttModule`, `TelemetryModule` | Live simulated telemetry stored in PostgreSQL |
| **M3: Automation, Safety & WebSockets** | `AutomationModule`, `ActuatorsModule`, `AlertsModule`, `RealtimeModule` | Closed-loop control + safety cutoffs + live WS events |
| **M4: Next.js Dashboard & Analytics** | All frontend pages, live charts, rule editor, historical analytics, CSV export | Full-stack working web application |
| **M5: ESP32 Firmware & Docs** | Arduino/C++ firmware implementing MQTT+TLS+local safety timer + full test suite | `firmware/esp32/`, automated test reports |

---

## 3. Implementation & Validation Log

### Phase 6 — Step 12: Final Integration Validation & Project Completion (`2026-12-18`)
- **Files Reviewed:** `README.md`, `docs/01-architecture.md`, `docs/06-validation-and-changelog.md`, `docs/10-m5-software-test-plan.md`, `docs/14-wiring-safety-and-commissioning.md`, `docs/15-hardware-enclosure-and-field-deployment.md`, `docs/16-advanced-expansion-roadmap.md`, `docs/17-validation-and-performance-testing.md`.
- **Deliverables Created/Updated:**
  - Created [18-final-integration-and-completion-report.md](./18-final-integration-and-completion-report.md) with completion checklist, build/test results, demo walkthrough, and 4 readiness verdicts.
  - Updated [docs/README.md](./README.md) and [docs/06-validation-and-changelog.md](./06-validation-and-changelog.md).
- **Verified Builds & Hardware-Independent Tests (`2026-12-18`):**
  - `npm run build` (`backend`, `simulator`, `frontend`) -> **PASS** (exit `0`).
  - `./firmware/esp32/run_native_tests.sh` -> **PASS** (`17/17`, `0` failed, `0` ignored, exit `0`).
  - `npm run test:frontend` -> **PASS** (`3` files, `10/10`, `943 ms`, exit `0`).
  - `npm run test:backend` -> **PASS** (`6` suites, `22/22`, `2.085 s`, exit `0`).
- **Blocked / Pending:**
  - Live E2E (`npm run test:e2e`) and live browser validation/screenshots are **BLOCKED** in this session because Docker Desktop is not running (`unix:///Users/chaitanya/.docker/run/docker.sock` unavailable).
  - `pio run -e esp32dev` remains blocked on PlatformIO CDN `toolchain-riscv32-esp`; `AGRISENSE_HARDWARE_CONFIRMED = 0` remains disabled.

### Phase 6 — Step 8 Visualization & Analytics Implementation (`2026-12-18`)
- **Files Changed:**
  - Backend: `apps/backend/src/telemetry/dto/telemetry.dto.ts`, `apps/backend/src/telemetry/telemetry.controller.ts`, `apps/backend/src/telemetry/telemetry.service.ts`, `apps/backend/src/telemetry/telemetry.service.spec.ts`.
  - Frontend: `apps/frontend/src/types/api.ts`, `apps/frontend/src/components/TelemetryCharts.tsx`, `apps/frontend/src/components/PumpTimelineAndWaterPanel.tsx`, `apps/frontend/src/app/dashboard/page.tsx`, `apps/frontend/src/app/analytics/page.tsx`, `apps/frontend/src/__tests__/dashboard-and-ws.test.tsx`, `apps/frontend/src/__tests__/controls-rules-alerts-analytics.test.tsx`.
  - Docs: `docs/06-validation-and-changelog.md`.
- **Features Implemented:**
  1. **Soil Moisture Threshold Bands:** `TelemetryCharts` renders green (`>= offThreshold`), yellow (`onThreshold`–`offThreshold`), and red (`< onThreshold`) `ReferenceArea` bands and `ReferenceLine` markers from the device's configured `WATER_PUMP` `AutomationRule`.
  2. **Pump Activity Timeline:** `TelemetryService::getAnalytics()` pairs acknowledged `WATER_PUMP` `ON`/`OFF` commands (`ActuatorCommand`), rendered in `PumpTimelineAndWaterPanel` as a cycle-duration `BarChart` and event list.
  3. **Temperature vs. Humidity Correlation:** `TelemetryCharts` renders a Recharts `ScatterChart` comparing `temperature` (`°C`) vs. `humidity` (`%`).
  4. **Daily, Weekly & Monthly Views:** `GET /devices/:id/telemetry/analytics?view=daily|weekly|monthly` aggregates hourly (`24h`) and daily (`7d`, `30d`) buckets with min/avg/max summaries on `/analytics`.
  5. **Water Usage Reporting (Estimated vs. Measured):** Explicitly reports `Actual Measured Volume: Not Measured` (`measurementAvailable: false`, `measuredLiters: null`) and computes `Estimated Volume` only from recorded pump runtime and an operator-supplied nominal flow rate (`L/min`), clearly labeled as an estimate.
- **Verification Results (`2026-12-18`):**
  - `npm run build` (`backend`, `simulator`, `frontend`) -> **PASS** (exit `0`).
  - `npm run test:frontend` -> **PASS** (`3` files, `10/10` tests, `876 ms`, exit `0`).
  - `npm run test:backend` -> **PASS** (`6` suites, `22/22` tests, `1.906 s`, exit `0`).
- **Preservation:** Firmware, GPIO assignments, `AGRISENSE_HARDWARE_CONFIRMED = 0`, `.env`, database data, and Docker volumes were **not** modified.

### Phase 6 — Step 11: Validation & Performance Testing (`2026-12-18`)
- **Files Reviewed:** `docs/06-validation-and-changelog.md`, `docs/10-m5-software-test-plan.md`, `docs/11-esp32-installation-guide.md`, `docs/14-wiring-safety-and-commissioning.md`, `docs/15-hardware-enclosure-and-field-deployment.md`, `docs/16-advanced-expansion-roadmap.md`, `docs/README.md`.
- **Deliverables Created/Updated:**
  - Created [17-validation-and-performance-testing.md](./17-validation-and-performance-testing.md) with sensor accuracy tolerances (distinguishing percentage points `pp` from relative `%`), unloaded-first actuator timing procedures, system performance separation (simulated vs. physical), optional battery runtime methodology, full validation matrix (`VAL-SW-01`..`VAL-BAT-01`), and blank calibration/timing/power templates.
  - Updated [docs/README.md](./README.md) and [docs/06-validation-and-changelog.md](./06-validation-and-changelog.md).
- **Automated Hardware-Independent Tests Executed (`2026-12-18`):**
  - `./firmware/esp32/run_native_tests.sh` -> **PASS** (`17/17`, `0` failed, `0` ignored, exit `0`).
  - `npm run test:frontend` -> **PASS** (`3` files, `10/10`, `891 ms`, exit `0`).
  - `npm run test:backend` -> **PASS** (`6` suites, `21/21`, `1.96 s`, exit `0`).
- **Pending / Blocked:** `pio run -e esp32dev` remains blocked on PlatformIO CDN `toolchain-riscv32-esp`; `AGRISENSE_HARDWARE_CONFIRMED = 0` remains disabled; all physical sensor, actuator, latency, and battery tests remain **PENDING**.

### Phase 6 — Step 10: Advanced Expansion Roadmap (`2026-12-18`)
- **Files Reviewed:** `docs/01-architecture.md`, `docs/04-learning-and-models.md`, `docs/05-dataset.md`, `docs/07-hardware-requirements.md`, `docs/12-hardware-design-and-circuit-planning.md`, `docs/13-component-specific-procurement-specification.md`, `docs/15-hardware-enclosure-and-field-deployment.md`, `docs/06-validation-and-changelog.md`, `docs/README.md`.
- **Deliverables Created/Updated:**
  - Created [16-advanced-expansion-roadmap.md](./16-advanced-expansion-roadmap.md) evaluating pH/EC monitoring, tank level monitoring, remote farm connectivity (Wi-Fi vs. LoRa vs. ESP-NOW), and TinyML crop health classification with a prioritization matrix, phased roadmap, dependencies, and acceptance criteria.
  - Updated [docs/README.md](./README.md) documentation index and [docs/06-validation-and-changelog.md](./06-validation-and-changelog.md).
- **Preservation & Safety Status:** Documentation-only change; firmware, GPIO assignments (`GPIO34`, `GPIO21/22`, `GPIO25/26/27`), `AGRISENSE_HARDWARE_CONFIRMED = 0`, `.env`, database data, and Docker volumes remain untouched. Automated fertilizer dosing is explicitly **not** authorized, and no trained TinyML models or new sensor integrations are claimed.

### Phase 6 — Step 9: Hardware Enclosure & Field Deployment (`2026-12-18`)
- **Files Reviewed:** `docs/11-esp32-installation-guide.md`, `docs/12-hardware-design-and-circuit-planning.md`, `docs/13-component-specific-procurement-specification.md`, `docs/14-wiring-safety-and-commissioning.md`, `docs/06-validation-and-changelog.md`, `docs/README.md`.
- **Deliverables Created/Updated:**
  - Created [15-hardware-enclosure-and-field-deployment.md](./15-hardware-enclosure-and-field-deployment.md) covering IP65 enclosure selection, bottom cable glands, strain relief, drip loops, condensation/desiccant management, SHT31/BH1750/soil sensor placement, optional solar power readiness assessment, pre-deployment checklist, and field inspection/maintenance record template.
  - Updated [docs/README.md](./README.md) documentation index and [docs/06-validation-and-changelog.md](./06-validation-and-changelog.md).
- **Preservation & Safety Status:** Documentation-only change; firmware, GPIO assignments (`GPIO34`, `GPIO21/22`, `GPIO25/26/27`), `AGRISENSE_HARDWARE_CONFIRMED = 0`, `.env`, database data, and Docker volumes remain untouched. No weatherproofing, IP rating, solar circuit, or physical hardware testing is claimed.

### Phase 6 — Step 8: Data Visualization, Trends & Alerts (`2026-12-18`)
- **Files Reviewed:** `docs/01-architecture.md`, `docs/04-learning-and-models.md`, `docs/06-validation-and-changelog.md`, `apps/frontend/src/app/dashboard/page.tsx`, `apps/frontend/src/app/analytics/page.tsx`, `apps/frontend/src/app/alerts/page.tsx`, `apps/frontend/src/components/TelemetryCharts.tsx`, `apps/frontend/src/components/ActuatorControlsPanel.tsx`, `apps/backend/src/alerts/alerts.service.ts`, `apps/backend/src/automation/automation.service.ts`, `apps/backend/src/actuators/actuators.service.ts`.
- **Files Changed:** `docs/06-validation-and-changelog.md`.
- **Visualization Coverage Verified:**
  - `TelemetryCharts` renders 4 Recharts `LineChart` panels (`Soil Moisture %`, `Temperature °C`, `Air Humidity %`, `Light Intensity lux`) on both `/dashboard` (live 30-point window) and `/analytics` (`1h`, `6h`, `24h`, `7d`, `all` up to `limit=200` points).
  - `ActuatorControlsPanel` displays `Reported: ON/OFF` vs. `Desired: ON/OFF` for `WATER_PUMP`, `EXHAUST_FAN`, and `GROW_LIGHT`.
- **Alert Coverage Verified:**
  - Backend emits deduplicated alerts across `LOW_SOIL_MOISTURE`, `HIGH_TEMPERATURE`, `LOW_LIGHT_INTENSITY`, `STALE_TELEMETRY`, `SENSOR_MALFUNCTION`, `PUMP_MAX_RUNTIME`, `ACTUATOR_COMMAND_FAILED`, `ACTUATOR_COMMAND_TIMEOUT`, and `DEVICE_OFFLINE`, streamed live via `alert:new` and manageable on `/alerts` (`all`, `unresolved`, `unacked` + acknowledge).
  - Dashboard also shows a `Stale (>60s)` badge when `isStale()` triggers.
- **Gaps & Limitations Documented (Future Enhancements):**
  - **Threshold Color Bands:** `TelemetryCharts` does not yet overlay `AutomationRule` `onThreshold`/`offThreshold` reference lines or severity color bands.
  - **Pump Activity Timeline:** `actuator_commands` stores `issuedAt`, `ackedAt`, `action`, and `status`, so a pump timeline is derivable from existing data, but no dedicated timeline chart is implemented in the UI yet.
  - **Water-Usage Reporting:** No physical flow-rate sensor (`L/min`) exists; therefore actual water consumption is **not** measured and is not reported (any future runtime-based figure must be labeled an uncalibrated estimate unless a flow sensor is added).
  - **Temperature/Humidity Correlation Chart:** Separate trend charts exist, but no scatter/dual-axis correlation chart is implemented yet.
- **Application Tests (Hardware-Independent):**
  - `npm run test:frontend` -> **PASS** (`3` test files, `10/10` tests, exit code `0`).
  - `npm run test:backend` -> **PASS** (`6` test suites, `21/21` tests, exit code `0`).

### Phase 6 — Automation Rules Alignment (`2026-12-18`)
- **Decision:** Preserved the existing NestJS `AutomationModule` (`apps/backend/src/automation/automation.service.ts`) and excluded Node-RED to avoid duplicating automation logic or bypassing safety interlocks.
- **Files Changed:** `docs/04-learning-and-models.md`, `docs/06-validation-and-changelog.md`.
- **Documentation Updated:** Recorded implemented deterministic hysteresis/schedule rules (`AutomationRule`) and documented combined sensor conditions and Weather API rain-skip integration as future NestJS enhancements subject to existing safety interlocks.

### Phase 6 — Step 7: Historical Analytics & Predictive Irrigation (`2026-12-18`)
- **Files Reviewed:** `docs/04-learning-and-models.md`, `docs/05-dataset.md`, `docs/06-validation-and-changelog.md`, `apps/backend/prisma/schema.prisma`, `apps/backend/src/telemetry/telemetry.controller.ts`, `apps/backend/src/telemetry/telemetry.service.ts`, `apps/backend/src/automation/automation.service.ts`, `apps/frontend/src/app/analytics/page.tsx`.
- **Files Changed:** `docs/04-learning-and-models.md`, `docs/06-validation-and-changelog.md`.
- **Historical Storage & Analytics Verified:**
  - `SensorReading` (`sensor_readings`, indexed on `(deviceId, recordedAt DESC)`) persists `soilMoisture` (`%`), `temperature` (`°C`), `humidity` (`%`), and `lightIntensity` (`lux`).
  - `GET /devices/:id/telemetry` supports `from`/`to` date filtering and pagination (`page`, `limit`).
  - `apps/frontend/src/app/analytics/page.tsx` provides range selection (`1h`, `6h`, `24h`, `7d`, `all` — fetching `limit=200`), computes `Min`, `Avg`, and `Max` via `computeStats()`, renders 4 trend charts via `TelemetryCharts`, and handles missing data (`stats` omitted when empty; `TelemetryCharts` renders empty-state message).
- **Predictive Irrigation Readiness Assessment:**
  - **Implemented:** Deterministic hysteresis rules (`AutomationRule`: `onThreshold`, `offThreshold`, `maxRuntimeSec`, `cooldownSec`, `minHoldSec`, `staleTimeoutSec`) and historical `SensorReading` + `ActuatorCommand` tables.
  - **Not Implemented (Proposed Only):** No trained ML/predictive model, no soil-moisture decline-rate (`dM/dt`) estimator, and no weather API integration exist in the codebase.
  - **Gaps & Uncertainty:** `analytics/page.tsx` queries `limit=200` client-side (no backend downsampling/aggregation endpoint yet), physical soil-type/evapotranspiration calibration data has not been collected (`AGRISENSE_HARDWARE_CONFIRMED = 0`), and any future predictive feature must remain subordinate to existing safety interlocks.
- **Application Tests (Hardware-Independent):**
  - `npm run test:frontend` -> **PASS** (`3` test files, `10/10` tests, exit code `0`).
  - `npm run test:backend` -> **PASS** (`6` test suites, `21/21` tests, exit code `0`).

### Phase 6 — Step 6: Dashboard & MQTT Data Flow Verification (`2026-12-18`)
- **Files Reviewed:** `apps/frontend/src/app/dashboard/page.tsx`, `apps/frontend/src/components/ActuatorControlsPanel.tsx`, `apps/frontend/src/components/TelemetryCharts.tsx`, `apps/frontend/src/hooks/useRealtime.ts`, `docs/01-architecture.md`, `docs/06-validation-and-changelog.md`, `docs/11-esp32-installation-guide.md`.
- **Dashboard & Sensor Display Verified:**
  - `apps/frontend/src/app/dashboard/page.tsx` renders 4 live sensor cards (`Soil Moisture` in `%`, `Temperature` in `°C`, `Air Humidity` in `%`, `Light Intensity` in `lux`) and 4 Recharts line charts in `TelemetryCharts` (rolling 30-point window).
  - Missing readings display `--` with `Awaiting first reading...` and an empty-chart placeholder (`No telemetry readings available yet for charting.`); readings older than 60 seconds (`isStale()` > `60_000` ms) display a `Stale (>60s)` badge.
- **Realtime & Actuator State Separation Verified:**
  - `useRealtime` connects to Socket.IO `/realtime`, emits `subscribe:device` for owned devices, and handles `telemetry:update`, `device:status`, `actuator:update`, `command:status`, `automation:decision`, and `alert:new`.
  - `ActuatorControlsPanel` separates `Reported: {reported}` (updated only on `actuator:update` after MQTT `acks`) from `Desired: {st?.desiredState ?? 'OFF'}` and `Last Command: {latestCmd.status}`, disables buttons while `PENDING`/`SENT` or when `deviceStatus === 'OFFLINE'`, and shows active `manualOverrideUntil`.
- **Application Tests (Hardware-Independent):**
  - `npm run test:frontend` -> **PASS** (`3` test files, `10/10` tests, exit code `0`).
  - `npm run test:backend` -> **PASS** (`6` test suites, `21/21` tests, exit code `0`).
- **Outstanding Hardware Dependencies:** `AGRISENSE_HARDWARE_CONFIRMED = 0` remains disabled, `pio run -e esp32dev` remains blocked on PlatformIO CDN `toolchain-riscv32-esp`, and physical ESP32-to-dashboard telemetry/ACK verification has **not** been performed.

### Phase 6 — Step 5: ESP32 Sensor Data Acquisition & MQTT Publishing (`2026-12-18`)
- **Files Reviewed:** `docs/08`, `docs/11`, `docs/12`, `docs/14`, `firmware/esp32/include/config.example.h`, `firmware/esp32/src/esp32_hal.cpp`, `firmware/esp32/src/main.cpp`.
- **Sensor Acquisition & Calibration Verified:**
  - Capacitive soil ADC (`GPIO 34`, 12-bit `analogReadResolution(12)`, 8-sample average) -> `convertAdcToMoisturePct` (`SOIL_DRY_ADC = 3200`, `SOIL_WET_ADC = 1400`, rail fault detection `0` / `>= 4095`).
  - `SHT31` (`0x44`) and `BH1750` (`0x23`, `ADDR -> GND`) on shared I2C (`GPIO 21 SDA`, `GPIO 22 SCL`).
  - Invalid readings (`!i2cOk_`, `!soil.valid`, `NaN` temp/humidity, `lux < 0`) set `reading.valid = false`, trigger `SafetyFsm::onSensorReading` (`sensorFault_ = true`, force all actuators `OFF`), and skip telemetry publishing.
- **MQTT Telemetry Compatibility Verified:**
  - Topic `agrisense/devices/{deviceId}/telemetry`, **QoS 1**, `retain = 0`, `TELEMETRY_INTERVAL_MS = 10000UL` (`10s`), NTP UTC guard (`isTimeSynced()`).
  - Payload (`schemaVersion: 1`, `deviceId`, `messageId`, `recordedAt`, `sensors: { soilMoisture, temperature, humidity, lightIntensity }`) matches NestJS `TelemetryService::validatePayload()` 1:1.
- **Validation & Hardware Status:** `./firmware/esp32/run_native_tests.sh` -> **PASS** (`17/17`); `pio run -e esp32dev` remains CDN-blocked on `toolchain-riscv32-esp`, and physical sensor calibration/TLS testing has **not** been performed.

### Phase 6 — Step 4: Wiring, Safety & Hardware Commissioning Documentation (`2026-12-18`)
- **Deliverables Verified & Refined:**
  - [14-wiring-safety-and-commissioning.md](./14-wiring-safety-and-commissioning.md): 8-step beginner wiring & commissioning sequence, non-isolated common-ground vs. verified galvanic isolation, relay `COM`/`NO`/`NC`, MOSFET low-side switching, `RELAY_ACTIVE_LOW` pull directions & boot-safe OFF, datasheet-dependent protection & sizing, pre-power checklist, and commissioning record template.
  - Updated [docs/README.md](./README.md) documentation index.
- **Preservation:** Firmware logic, `config.example.h`, `AGRISENSE_HARDWARE_CONFIRMED = 0`, M1–M4 code, `.env`, database data, and Docker volumes remain untouched; `12V` load connection remains gated on datasheet verification, and no physical hardware testing is claimed.

### Phase 6 — Step 3 Preparation: Component-Specific Procurement Specification (`2026-12-18`)
- **Deliverables Created:**
  - [13-component-specific-procurement-specification.md](./13-component-specific-procurement-specification.md): 12-group component procurement specification, seller-listing & datasheet checks, electrical compatibility verification matrix, 2-batch beginner BOM, incompatible alternatives to avoid, and no-mains-AC warning.
  - Updated [docs/README.md](./README.md) index.

### Phase 6 — Step 2.1 Engineering Audit (`2026-12-18`)
- Audited [12-hardware-design-and-circuit-planning.md](./12-hardware-design-and-circuit-planning.md) against `config.example.h`, `hal_interfaces.hpp`, `esp32_hal.cpp`, and `docs/07–11`.
- Applied 4 focused fixes: separated relay `COM`/`NO` from N-MOSFET low-side wiring in the diagram, added explicit Grounding & Isolation Rules, added explicit `5V` GPIO/direct-drive prohibitions, and clarified DC inductive relay ratings & PSU startup headroom.
- No firmware logic, `AGRISENSE_HARDWARE_CONFIRMED = 0`, or M1–M4 code modified; no physical hardware testing claimed.

### Phase 6 — Step 2: Hardware Design & Circuit Planning (`2026-12-18`)
- **Deliverables Created:**
  - [12-hardware-design-and-circuit-planning.md](./12-hardware-design-and-circuit-planning.md): Reference BOM, `ESP32 DevKit v1 (WROOM-32)` GPIO table matching `config.example.h`, Mermaid power/wiring diagram, `3.3V` logic & `RELAY_ACTIVE_LOW` pull-resistor rules, datasheet-dependent sizing rules, and 4-step commissioning checklist.
  - Updated [docs/README.md](./README.md) documentation index.
- **Preservation & Constraints:** Firmware logic, `AGRISENSE_HARDWARE_CONFIRMED = 0`, M1–M4 code, `.env`, PostgreSQL data, and Docker volumes remain untouched; no physical hardware validation is claimed.

### Phase 6 — Final Electrical Safety Corrections (`2026-12-18`)
- **Documentation Fixes Applied ([11-esp32-installation-guide.md](./11-esp32-installation-guide.md)):**
  1. **BH1750 `ADDR` Pin:** Required `ADDR` wired to `GND` for address `0x23` (noting `0x5C` when `ADDR` is `3V3`) and removed any recommendation to leave `ADDR` floating.
  2. **Relay Boot-Safe State:** Explicitly mapped `RELAY_ACTIVE_LOW == 1` to `10kΩ` pull-up to `3V3` and `RELAY_ACTIVE_LOW == 0` to `10kΩ` pull-down to `GND` so GPIOs stay inactive during boot/reset, and preserved the warning that optocouplers do not guarantee galvanic isolation without PCB trace/domain verification.
  3. **Pre-Power Checklist:** Confirmed `<= 3.3V` sensor output limits, no `12V` load power through ESP32 GPIOs, datasheet-based fuse/wire/suppression sizing, and no mains AC.
- **Cross-Document Consistency:** Verified `docs/07-hardware-requirements.md`, `docs/09-hardware-procurement-checklist.md`, `docs/11-esp32-installation-guide.md`, and `firmware/esp32/include/config.example.h` agree on all pins, polarity flags, and safety gates.
- **Validation:** No firmware code was modified; prior `17/17` native tests, `10/10` frontend tests, and `21/21` backend tests remain valid. `pio run -e esp32dev` remains blocked on PlatformIO CDN `toolchain-riscv32-esp @ 15.2.0+20251204`, and physical hardware testing has not been performed.

### Phase 6 — Final M5 ESP32 Target Build Verification (`2026-12-18`)
- **Firmware Integration Review:** Confirmed [platformio.ini](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/platformio.ini), [main.cpp](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/src/main.cpp), [mqtt_queue.hpp](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/include/mqtt_queue.hpp)/[mqtt_queue.cpp](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/src/mqtt_queue.cpp), and [safety_fsm.hpp](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/include/safety_fsm.hpp)/[safety_fsm.cpp](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/firmware/esp32/src/safety_fsm.cpp) preserve all 4 reliability fixes, backend MQTT/QoS 1 contracts, `AGRISENSE_HARDWARE_CONFIRMED != 1` compile guard, clean-session reboot behavior, and `SafetyFsm` protections.
- **Final Regression Results (Executed `2026-12-18`):**
  - `pio test -e native` (PlatformIO Core 6.2.0, official Unity) -> **PASS** (exit `0`, **17 passed, 0 failed, 0 skipped** in `9.151s`).
  - `./firmware/esp32/run_native_tests.sh` (`clang++ -std=c++17 -Wall -Wextra -Werror`) -> **PASS** (exit `0`, **17 Tests, 0 Failures, 0 Ignored**).
  - `npm run test:frontend` (Vitest) -> **PASS** (exit `0`, **3 suites, 10 tests passed**).
  - `npm run test:backend` (Jest) -> **PASS** (exit `0`, **6 suites, 21 tests passed**).
  - `pio run -e esp32dev` (clean-room re-run): **BLOCKED** by external PlatformIO CDN throttling on `platformio/toolchain-riscv32-esp @ 15.2.0+20251204` (not cached in `~/.platformio/packages`; download stalled at `6%` with `01:44:00` remaining).
- **Compile vs. Physical Hardware Boundary:** Physical ESP32 flashing, Wi-Fi/TLS `8883` handshake, sensor calibration, and 12V load testing have **NOT** been performed (no physical hardware connected).

### Phase 6 — M5 Source-Level Reliability Audit (`2026-12-17`)
- **Findings & Fixes Applied:**
  1. *Duplicate Commands Across Restarts:* Explicitly set `mqttCfg.session.disable_clean_session = false;` in `main.cpp` so Mosquitto does not redeliver stale QoS 1 commands across ESP32 reboots; verified `safetyInit()` resets all actuators `OFF`.
  2. *MQTT Message Fragmentation (Defect Fixed):* `MQTT_EVENT_DATA` previously dropped continuation chunks (`topic_len <= 0`) and rejected multi-chunk frames. Added `MqttFragmentReassembler` (`mqtt_queue.hpp`/`.cpp`, bounded `<= 1024` bytes, aborts on bad offset/oversized/disconnected) and increased `mqttCfg.buffer.size = 2048;` in `main.cpp`.
  3. *QoS 1 Outbox:* Added `droppedTrackingCount_` to `Qos1OutboxTracker` so diagnostic table saturation is never silent; `esp-mqtt` internal outbox handles actual QoS 1 retransmission until `PUBACK` (`MQTT_EVENT_PUBLISHED`).
  4. *Queue Overflow & ACK Semantics:* Verified dropped commands on `gCmdQueue` overflow never execute `SafetyFsm` and never send fake `success: true` ACKs; backend `ActuatorsService` transitions unacked `SENT` commands to `TIMED_OUT`.
- **Validation Results (Executed `2026-12-17` after final edits):**
  - `pio test -e native` (PlatformIO Core 6.2.0, official Unity) -> **PASS** (exit `0`, **17 passed, 0 failed, 0 skipped** in `0.191s`).
  - `./firmware/esp32/run_native_tests.sh` (`clang++ -std=c++17 -Wall -Wextra -Werror`) -> **PASS** (exit `0`, `17 Tests 0 Failures 0 Ignored`).
  - `npm run test:frontend` -> **PASS** (exit `0`, **3 suites, 10 tests passed**).
  - `npm run test:backend` -> **PASS** (exit `0`, **6 suites, 21 tests passed**).
  - `pio run -e esp32dev` (post-fix re-run): **BLOCKED** by external PlatformIO CDN throttling on `toolchain-riscv32-esp` (`0%` after `3m22s`); prior `esp-mqtt` `esp32dev` build passed (`RAM: 17.7%`, `Flash: 67.6%`), and `MqttFragmentReassembler` compiled cleanly with `-Wall -Wextra -Werror` in `native`.

### Phase 6 — M5 `esp-mqtt` Migration & QoS 1 Reliability (`2026-12-17`)
- **What was completed:**
  - Migrated `firmware/esp32/src/main.cpp` from `PubSubClient 2.8.0` (QoS 0 publish only) to built-in Espressif `esp-mqtt` (`<mqtt_client.h>`, `framework-arduinoespressif32 4.0.0`), removing `PubSubClient` from `platformio.ini`.
  - Enabled **QoS 1** publishing for `telemetry`, `status` (retained online + retained LWT offline), and `acks`, plus **QoS 1** subscription for `commands` with TLS CA verification (`AGRISENSE_CA_CERT`).
  - Added `mqtt_queue.hpp`/`.cpp` (`BoundedCommandQueue` + `Qos1OutboxTracker`) and a FreeRTOS `QueueHandle_t` (`depth = 8`) so `mqttEventHandler` never blocks or touches `SafetyFsm`/GPIOs directly, and queue overflow/oversized payloads fail safely with diagnostic counters.
  - Upgraded `SafetyFsm` duplicate `commandId` protection to a 8-entry ring across **all** actuators (`WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`, `ON`/`OFF`) so duplicate QoS 1 deliveries never re-trigger relays or extend pump runtime.
- **Validation Results (Executed `2026-12-17`):**
  - `pio test -e native` (PlatformIO Core 6.2.0, official Unity) -> **PASS** (exit `0`, **15 passed, 0 failed, 0 skipped** in `0.863s`).
  - `./firmware/esp32/run_native_tests.sh` (`clang++ -std=c++17 -Wall -Wextra -Werror`) -> **PASS** (exit `0`, `15 Tests 0 Failures 0 Ignored`).
  - `pio run -e esp32dev` (compile-only placeholder `secrets.h` & `ca_cert.h`) -> **PASS** (exit `0`, `RAM: 17.7%` (`57,876 / 327,680` bytes), `Flash: 67.6%` (`1,329,158 / 1,966,080` bytes); `Espressif 32 9.0.0`, `framework-arduinoespressif32 4.0.0`, `Adafruit SHT31 2.2.2`, `BH1750 1.3.0`).
  - `npm run test:frontend` -> **PASS** (exit `0`, **3 suites, 10 tests passed**).
  - `npm run test:backend` -> **PASS** (exit `0`, **6 suites, 21 tests passed**).
- **Physical Hardware Status:** Still **NOT EXECUTED** (no physical ESP32 connected).

### Phase 6 — M5 Hardware-Ready Integration Audit (`2026-12-17`)
- **Bugs Discovered & Fixed via Real `pio run -e esp32dev`:**
  1. `firmware/esp32/src/main.cpp`: `espressif32@9.0.0` (`framework-arduinoespressif32 @ 4.0.0`, ESP-IDF 5.x) changed `esp_task_wdt_init` to take `const esp_task_wdt_config_t*`. Added `#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)` support + `esp_task_wdt_reconfigure` fallback.
  2. `firmware/esp32/src/main.cpp`: Replaced 50ms blocking `getLocalTime` with non-blocking `time(nullptr) >= 1700000000L` check and skipped publishing `1970-01-01` telemetry before NTP sync.
  3. `firmware/esp32/platformio.ini`: Default `1.25MB` (`1310720` bytes) partition overflowed (`1311118` bytes). Set `board_build.partitions = min_spiffs.csv` (`1966080` bytes app slot).
- **Build & Test Results (Executed `2026-12-17`, PlatformIO Core 6.2.0):**
  - `pio run -e esp32dev` (compile-only placeholder `secrets.h` & `ca_cert.h`) -> **PASS** (exit `0`, `RAM: 17.6%`, `Flash: 66.7%` of `1966080` bytes; `Espressif 32 9.0.0`, `framework-arduinoespressif32 4.0.0`, `PubSubClient 2.8.0`, `Adafruit SHT31 2.2.2`, `BH1750 1.3.0`).
  - `pio test -e native` -> **PASS** (exit `0`, **12 passed, 0 failed, 0 skipped**).
  - **Physical Hardware Status:** **BLOCKED / NOT EXECUTED** (no physical ESP32, sensors, relays, or 12V loads connected).

### Phase 6 — M5 Hardware-Ready Firmware & Installation Guide (`2026-12-17`)
- **What was completed:**
  - Added `[env:esp32dev]` (`board = esp32dev`, `PubSubClient`, `Adafruit SHT31`, `BH1750`) to `firmware/esp32/platformio.ini` alongside `[env:native]`.
  - Added hardware-abstraction interfaces (`hal_interfaces.hpp`), ESP32 Arduino HAL (`esp32_hal.hpp`/`.cpp`), non-blocking TLS/MQTT + `esp_task_wdt` + `SafetyFsm` runtime (`main.cpp`), compile-time safety guard (`AGRISENSE_HARDWARE_CONFIRMED == 1` in `config.example.h`), and `ca_cert.example.h`.
  - Created student-friendly [11-esp32-installation-guide.md](./11-esp32-installation-guide.md) (BOM, reference wiring table, power/grounding diagram, PlatformIO setup, LAN IP SAN & CA cert setup, calibration, safe bench-testing, and troubleshooting).
- **Validation Results (Executed `2026-12-17`):**
  - `./firmware/esp32/run_native_tests.sh` -> **PASS** (exit `0`, `12 Tests 0 Failures 0 Ignored`).
  - **Physical Hardware Status:** Physical ESP32 hardware and `[env:esp32dev]` flashing/bench tests have **NOT** been executed (no physical hardware connected).

### Phase 6 — M5 Hardware-Independent C++ Modules & Native Tests (`2026-12-17`)
- **What was completed:**
  - Created `firmware/esp32/platformio.ini` (`[env:native]`, `test_framework = unity`, no `esp32` board target or GPIO assumptions).
  - Implemented pure C++17 modules: `calibration` (`calibration.hpp`/`.cpp`), `protocol` (`protocol.hpp`/`.cpp`), and `safety_fsm` (`safety_fsm.hpp`/`.cpp`) with injected `nowMs` clock and mocked `ActuatorOutputInterface`.
  - Created Unity test suite `firmware/esp32/test/test_native/test_main.cpp`, compatible `test/unity_shim/unity.h`, and `firmware/esp32/run_native_tests.sh`.
- **Validation Results (Executed `2026-12-17`):**
  - `./firmware/esp32/run_native_tests.sh` (`clang++ -std=c++17 -Wall -Wextra -Werror`, local `unity.h` shim) -> **PASS** (exit `0`, `12 Tests 0 Failures 0 Ignored`).
  - **Official PlatformIO Core 6.2.0 (`pio test -e native` in isolated `/tmp/pio-venv` + `PLATFORMIO_CORE_DIR=/tmp/pio-core`, official PlatformIO Unity):**
    - *Initial failure:* Linker error (`ld: symbol(s) not found for architecture arm64`) because PlatformIO skips `src/` during `pio test` unless `test_build_src = yes` is configured.
    - *Fix:* Added `test_build_src = yes` to `firmware/esp32/platformio.ini`.
    - *Re-run:* `pio test -e native` -> **PASSED** (exit `0`, **12 passed, 0 failed, 0 skipped** in `00:00:00.827`), covering:
      - Calibration (`dryAdc > wetAdc`, `dryAdc < wetAdc`, zero-span & rail faults)
      - Protocol (v1 command validation, oversized JSON, ACK serialization & escaping, zero/negative/excessive pump durations, unknown actuators, invalid states)
      - Safety FSM (boot safe-OFF before network connect, hard runtime cap + 32-bit `millis()` rollover, `15s` disconnect cutoff + no auto-resume on reconnect, `NaN`/stale telemetry blocking pump `ON`, duplicate `commandId` non-extension, and post-timeout pump cooldown).
- **Hardware vs. Native Verification Boundary:** All passing M5 tests above are **hardware-independent native software tests** using injected `nowMs` clocks and mocked actuator outputs. **Physical ESP32 hardware verification has NOT been performed**; the Hardware Dependency Gate remains **BLOCKED** pending confirmation of the physical ESP32 board, sensors, relay module, and 12V DC load ratings.

### Phase 5 — M4 Runtime & Browser-Readiness Audit (`2026-12-16`)
- **Startup Bugs Discovered & Fixed During Live Stack Boot:**
  1. `apps/backend/package.json`: `"start"` script pointed to `node dist/main`, whereas `nest build` outputs `dist/src/main.js`. Fixed to `"start": "node dist/src/main"`.
  2. `apps/backend/src/mqtt/mqtt-client.service.ts` & `apps/simulator/src/index.ts`: Relative `MQTT_CA_CERT_PATH=../../infra/mosquitto/certs/ca.crt` failed when launched from repo root. Added multi-candidate path resolution (`cwd`, `cwd/infra/...`, `__dirname/../../../infra/...`).
- **Live Stack Verification (Executed `2026-12-16`):**
  - `docker compose -f docker-compose.infra.yml ps`: `agrisense-mosquitto` (`8883`) & `agrisense-postgres` (`5436->5432`) `Up (healthy)`.
  - Backend (`node apps/backend/dist/src/main.js` on `:3001`): Connected to `mqtts://localhost:8883` and subscribed to `telemetry`, `status`, `acks`.
  - Simulator (`node apps/simulator/dist/index.js --device-id esp32-greenhouse-01 --moisture 28 --interval 3000`): Connected over TLS `8883` and published live readings (`moisture=27.95% temp=25.75C light=39061lux`).
  - Frontend (`next start -p 3000`): Returned `HTTP 200` on `/login`, `/register`, `/dashboard`, `/devices`, `/devices/esp32-greenhouse-01`, `/automation`, `/alerts`, `/analytics`.
  - CORS check (`Origin: http://localhost:3000` -> `http://localhost:3001/api/docs`): `Access-Control-Allow-Origin: http://localhost:3000`, `Access-Control-Allow-Credentials: true`.
- **Browser Automation Status:**
  - Chrome DevTools MCP could not connect (`Could not find DevToolsActivePort for chrome at /Users/chaitanya/Library/Application Support/Google/Chrome/DevToolsActivePort`). Interactive browser UI clicks and mobile viewport rendering were **not** executed in live Chrome; instead, Vitest + Testing Library component tests (`10/10`) and live HTTP/CORS + E2E (`5/5`) verified the stack, and manual browser verification steps are provided in the M4 audit report.
- **Security Scan:** `grep` confirmed zero `JWT_SECRET`, `POSTGRES_PASSWORD`, or `MQTT_*_PASSWORD` in `apps/frontend/src/` or frontend `.env*`.
- **Final Regression Suite (Executed `2026-12-16`):**
  - `npm run build` -> exit `0` (`@agrisense/backend`, `@agrisense/simulator`, `@agrisense/frontend` 11/11 routes).
  - `npm run test:frontend` -> exit `0` (`3 passed, 10 tests passed`).
  - `npm run test:backend` -> exit `0` (`6 passed, 21 tests passed`).
  - `npm run test:e2e` -> exit `0` (`2 passed, 5 tests passed` against live PostgreSQL `5436`, Mosquitto TLS `8883`, and Socket.IO `/realtime`).

### Phase 5 — M4: Frontend Dashboard & Analytics (`2026-12-16`)
- **What was completed:**
  - Enabled CORS in `apps/backend/src/main.ts` (`CORS_ORIGIN`, default `http://localhost:3000`).
  - Scaffolded `apps/frontend` (Next.js 15 App Router, TypeScript, Tailwind CSS v4, Recharts, Lucide Icons, Socket.IO client, Vitest + Testing Library).
  - Implemented `/login`, `/register`, protected `AppShell` (desktop sidebar + mobile drawer + WebSocket status badge), `/dashboard`, `/devices`, `/devices/[id]`, `/automation`, `/alerts`, and `/analytics`.
  - Added `"browserslist": ["defaults"]` to `apps/frontend/package.json` to prevent `cssnano-simple`/`browserslist` from walking above the workspace root during sandboxed `next build`.
- **Validation Results (Executed `2026-12-16`):**
  - `npm run test:frontend` -> **PASS** (exit `0`, `3 passed, 10 tests passed`: `auth.test.tsx`, `dashboard-and-ws.test.tsx`, `controls-rules-alerts-analytics.test.tsx`).
  - `npm run build` -> **PASS** (exit `0`, `@agrisense/backend`, `@agrisense/simulator`, and `@agrisense/frontend` all built; 11/11 Next.js routes compiled).
  - `npm run test:backend` -> **PASS** (exit `0`, `6 passed, 21 tests passed`).
  - `npm run test:e2e` -> **PASS** (exit `0`, `2 passed, 5 tests passed` against live PostgreSQL `5436`, Mosquitto TLS `8883`, and Socket.IO `/realtime`).

### Phase 4 — M3 Verification Audit (`2026-12-16`)
- **Migration Failure Root Cause & Resolution:**
  - *Original failure (exit code 1):* `prisma migrate dev --name m3_automation_actuators_alerts` and `--create-only` failed because enum value renames (`ActuatorType`, `CommandStatus`) trigger an interactive confirmation prompt that Prisma rejects in non-interactive shells.
  - *Resolution:* Generated `20261216133500_m3_automation_actuators_alerts/migration.sql` via `prisma migrate diff` and applied it via `prisma migrate deploy` without resetting the DB or touching Docker volumes.
  - *Audit result:* `prisma migrate status` -> `2 migrations found`, `Database schema is up to date!`; `prisma migrate diff --exit-code` -> `No difference detected` (exit code `0`); `_prisma_migrations` confirms both `20261216132354_init_m2_schema` and `20261216133500_m3_automation_actuators_alerts` applied (`applied_steps_count = 1`); all 9 tables intact.
- **E2E Failure Root Cause & Resolution:**
  - *Original failure (exit code 1):* `npm run test:e2e -- --runInBand` did not forward `--runInBand` to Jest (`npm warn Unknown cli config "--runInBand"`), causing `app.e2e-spec.ts` and `m3.e2e-spec.ts` to run in parallel and race on `esp32-greenhouse-01`.
  - *Resolution:* Added `--runInBand` directly to `apps/backend/package.json` `"test:e2e"`. Zero tests were skipped, disabled, or weakened.
- **Final Audit Commands & Actual Exit Codes:**
  - `docker compose -f docker-compose.infra.yml ps` -> exit `0` (`agrisense-mosquitto` & `agrisense-postgres` `Up (healthy)`).
  - `npm run build` -> exit `0` (`@agrisense/backend` + `@agrisense/simulator`).
  - `npm run test:backend` -> exit `0` (`6 passed, 21 tests passed`).
  - `npm run test:e2e` -> exit `0` (`2 passed, 5 tests passed` against live PostgreSQL `5436` + Mosquitto TLS `8883` + Socket.IO).
- **Remaining Limitations:** Physical ESP32 hardware watchdog (`millis()` relay cutoff) is not yet implemented/verified (planned for M5; all M3 safety tests used the virtual simulator). Workspace is not yet initialized as a Git repository.

### Phase 4 — M3: Automation, Actuators, Alerts & WebSockets (`2026-12-16`)
- **What was completed:**
  - Applied Prisma migration `20261216133500_m3_automation_actuators_alerts` (updated `ActuatorType` to `WATER_PUMP`/`EXHAUST_FAN`/`GROW_LIGHT`, `CommandStatus` to `PENDING`/`SENT`/`ACKNOWLEDGED`/`TIMED_OUT`/`FAILED`/`CANCELLED`, added `CommandSource`, `idempotencyKey`, `manualOverrideUntil`, `cropType`, `minHoldSec`, `staleTimeoutSec`, `resolved`/`resolvedAt`).
  - Implemented `AutomationModule`, `ActuatorsModule`, `AlertsModule`, `RealtimeModule` (`/realtime` Socket.IO gateway), and `MqttClientModule`.
  - Extended `apps/simulator` to subscribe to `commands`, actuate simulated pump/fan/light, model physical effects, publish `acks`, and support `ack-timeout` / `actuator-failure` fault modes.
- **Initial E2E Failure & Fix:**
  - Running `npm run test:e2e` initially ran `app.e2e-spec.ts` and `m3.e2e-spec.ts` in parallel against the same `esp32-greenhouse-01` test device, causing race conditions. Added `--runInBand` to `apps/backend/package.json` `test:e2e` script.
- **Validation Results (Executed `2026-12-16`):**
  - `npm run build` -> **PASS** (`@agrisense/backend` + `@agrisense/simulator`).
  - `npm run test:backend` (Unit tests) -> **PASS** (`6 passed, 21 tests passed` across `auth`, `devices`, `telemetry`, `automation`, `actuators`, `alerts`).
  - `npm run test:e2e` (Real PostgreSQL `5436` + Real Mosquitto TLS `8883` + Real Socket.IO WebSockets) -> **PASS** (`2 passed, 5 tests passed`: M2 E2E + M3 closed-loop Pump/Fan/Light automation, MQTT command/ack, WebSocket room isolation, alerts & ack, manual control & cross-user 403).

### Phase 3 — M2: Backend Foundation + Virtual IoT Simulator (`2026-12-16`)
- **What was completed:**
  - Scaffolded npm workspaces monorepo (`package.json`, `apps/backend`, `apps/simulator`, `firmware/esp32/README.md`).
  - Created Prisma schema (`User`, `Device`, `SensorReading`, `ActuatorState`, `ActuatorCommand`, `AutomationRule`, `Alert`, `AuditLog`) and applied migration `20261216132354_init_m2_schema` to PostgreSQL on `localhost:5436`.
  - Implemented NestJS `PrismaModule`, `AuthModule` (`bcryptjs`, JWT, RBAC, `@nestjs/throttler`), `DevicesModule` (ownership enforcement), `MqttModule` (TLS `8883` + reconnect), `TelemetryModule` (strict v1 validation, QoS 1 deduplication via `P2002`, latest & paginated history), and Swagger at `/api/docs`.
  - Implemented `apps/simulator` with diurnal light/temp/humidity/soil-moisture physics, TLS `8883` QoS 1 publishing, LWT, graceful shutdown, and fault injection (`invalid-sensor`, `stuck-sensor`, `network-drop`, `delayed`).
- **Validation Results (Executed `2026-12-16`):**
  - `npx --workspace=apps/backend prisma migrate dev --name init_m2_schema` -> **PASS** (`20261216132354_init_m2_schema` applied to `agrisense` at `localhost:5436`).
  - `npm run build` -> **PASS** (`@agrisense/backend` + `@agrisense/simulator` compiled cleanly).
  - `npm run test:backend` (Unit tests, mocked Prisma/JWT) -> **PASS** (`3 passed, 11 tests passed` across `auth.service.spec.ts`, `devices.service.spec.ts`, `telemetry.service.spec.ts`).
  - `npm run test:e2e` (Real PostgreSQL `5436` + Real Mosquitto TLS `8883` + Real NestJS app) -> **PASS** (`1 passed, 3 tests passed`: register/login/401 unauthenticated, device registration + 403 ownership isolation, MQTT TLS publish -> ingest -> QoS 1 dedupe -> invalid `-999` rejection -> latest & history APIs).
  - `npm --workspace=apps/simulator run start -- --once` -> **PASS** (Connected over TLS `8883` as `esp32-greenhouse-01`, published `moisture=45.04% temp=26.25C humidity=62.76% light=38885lux`, graceful shutdown).

### Phase 2 — M1 Runtime Verification (`2026-12-16`, Docker Desktop Running)
- **Initial Failure Encountered:**
  - `docker compose -f docker-compose.infra.yml up -d --wait` failed on `agrisense-postgres`: `Bind for 0.0.0.0:5432 failed: port is already allocated` (port `5432` in use by host `postgres` PID 781 and `project2-db-1`).
- **Fix Applied:**
  - Updated `POSTGRES_PORT` and `DATABASE_URL` port in `.env` from `5432` to `5436` (preserving all existing credentials and volumes).
- **Commands Executed & Actual Results:**
  1. `docker info --format '{{.ServerVersion}}' && docker compose version` -> `29.10.1` / `Docker Compose version v5.8.1` (**PASS**)
  2. `./infra/mosquitto/scripts/init-auth.sh` -> `Mosquitto pwfile initialized` (**PASS**)
  3. `docker compose -f docker-compose.infra.yml up -d --wait` -> `agrisense-postgres` (`Up (healthy)` on `5436->5432`) and `agrisense-mosquitto` (`Up (healthy)` on `8883->8883`) (**PASS**)
  4. `./infra/scripts/verify-infra.sh` (**ALL 13 CHECKS PASSED**):
     - Check 0: `COMPOSE_CONFIG_OK`
     - Checks 1–2: `agrisense-postgres` running & `healthy`
     - Check 3: `pg_isready` accepting connections & `PostgreSQL 16.16 on aarch64-unknown-linux-musl` query succeeded
     - Check 4: `agrisense-mosquitto` running & `healthy`
     - Checks 5–6: Backend published over TLS `8883` with valid credentials
     - Check 7: Invalid credentials rejected
     - Check 8: Anonymous access rejected
     - Checks 9–12: Device A (`esp32-greenhouse-01`) authorized telemetry received (`agrisense/devices/esp32-greenhouse-01/telemetry {"soilMoisturePct":45.0,"auth":"ok"}`); Device A blocked from publishing to Device B (`esp32-greenhouse-02`) telemetry and blocked from publishing to `commands`
     - Check 13: PostgreSQL table/row persisted across `docker compose -f docker-compose.infra.yml restart postgres` (**PASS**)

### Phase 2 — M1 Remediation & Final Validation (`2026-12-16`)
- **Docker Availability Check (`docker info --format '{{.ServerVersion}}' && docker compose version`):**
  - **BLOCKED:** `Cannot connect to the Docker daemon at unix:///Users/chaitanya/.docker/run/docker.sock. Is the docker daemon running?`
- **Configuration Review & Fixes Applied:**
  1. [docker-compose.infra.yml](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/docker-compose.infra.yml): Replaced `$SYS/broker/uptime` `mosquitto_sub` healthcheck (which can flake if `$SYS` interval hasn't fired within 3s) with deterministic `mosquitto_pub` TLS healthcheck.
  2. [.env.example](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/.env.example) & [init-auth.sh](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/infra/mosquitto/scripts/init-auth.sh): Added separate `MQTT_DEVICE_02_ID` and `MQTT_DEVICE_02_PASSWORD` so each device has unique credentials.
  3. [verify-infra.sh](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/infra/scripts/verify-infra.sh): Expanded to verify all 13 runtime checks individually (including subscriber-verified ACL isolation and PostgreSQL restart persistence).
- **Re-validation After Fixes:**
  - `docker compose -f docker-compose.infra.yml --env-file .env.example config -q` -> **PASSED** (`COMPOSE_CONFIG_OK`).
  - **Checks 1–13 (Runtime container startup, PostgreSQL health/auth/persistence, Mosquitto TLS 8883/auth/ACL):** **BLOCKED** — awaiting Docker Desktop startup on host.

### Phase 2 — M1: Infrastructure & MQTT Broker (`2026-12-16`)
- **What was completed:**
  - Created `.gitignore`, `.env.example`, `README.md`, `docker-compose.infra.yml` (PostgreSQL 16 + Mosquitto 2.0), `infra/postgres/init/01-init.sql`.
  - Configured Mosquitto TLS listener on port `8883`, disabled anonymous access, added `acl.conf` for per-device topic isolation (`agrisense/devices/%u/...`) and backend access (`agrisense/devices/#`).
  - Created `infra/mosquitto/scripts/generate-certs.sh`, `infra/mosquitto/scripts/init-auth.sh`, and `infra/scripts/verify-infra.sh`.
  - Aligned `docs/02-data-flow.md` topic hierarchy to `agrisense/devices/{deviceId}/...`.
- **Validation Results (Executed `2026-12-16`):**
  - **Check 1 — Docker Compose configuration validation:** **PASSED** (`docker compose -f docker-compose.infra.yml --env-file .env.example config -q` -> `COMPOSE_CONFIG_OK`).
  - **TLS Certificate Generation & Verification:** **PASSED** (`./infra/mosquitto/scripts/generate-certs.sh` -> `/Users/chaitanya/Desktop/IIP/IOT/Project 1/infra/mosquitto/certs/server.crt: OK`).
  - **Checks 2–12 (Container startup, PostgreSQL health/connection/persistence, Mosquitto TLS 8883 auth/pub-sub/ACL):** **BLOCKED / NOT EXECUTED** — Docker daemon is not running on the host (`Cannot connect to the Docker daemon at unix:///Users/chaitanya/.docker/run/docker.sock. Is the docker daemon running?`).
- **Action Required to Complete M1 Runtime Verification:**
  1. Start Docker Desktop on the host.
  2. Run `cp .env.example .env` (and set local passwords), `./infra/mosquitto/scripts/init-auth.sh`, `docker compose -f docker-compose.infra.yml up -d`, and `./infra/scripts/verify-infra.sh`.

### Phase 1 — Repository Inspection & Technical Planning (`2026-12-16`)
- **What was completed:**
  - Inspected workspace `/Users/chaitanya/Desktop/IIP/IOT/Project 1` (confirmed empty of application code) and verified local toolchain (`Node v26.14.0`, `npm 11.21.3`, `Python 3.9.6`, `Docker 29.10.1`).
  - Documented full technical assessment, architecture, MQTT/data-flow contracts, database schema, module plans, safety state machine, simulator strategy, testing strategy, and roadmap inside `docs/`.
- **How to validate Phase 1:**
  - Verify no application source files were created or modified outside `docs/`: `find . -maxdepth 3`
  - Verify all documentation files are non-empty and properly structured: `ls -lh docs/`
- **Observed Result:** Passed (`docs/` contains 7 markdown files; no application files modified).

### Step 4 — Wiring, Safety & Hardware Commissioning (2026-12-18)

- Revised [14-wiring-safety-and-commissioning.md](./14-wiring-safety-and-commissioning.md) against the reference GPIO mapping and sensor handling.
- Clarified common-ground and verified isolated switching, input polarity, protection and component-specific verification.
- Removed instructions to enable hardware confirmation during initial wiring. Added a staged commissioning record and pending-test guidance.
- Documentation review only. Physical wiring, load tests and firmware execution remain unverified. No firmware or GPIO changes.

### Step 4 — Wiring documentation review

Updated the existing wiring guide and README link to preserve the GPIO map, clarify module-dependent isolation and startup behavior, and record commissioning checks. Documentation review only. Physical hardware testing remains pending.
