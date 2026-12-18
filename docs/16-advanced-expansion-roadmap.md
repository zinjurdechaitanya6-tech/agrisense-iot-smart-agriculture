# Advanced Expansion Roadmap (Step 10)

> **Status:** Research & Future Planning Document Only (`AGRISENSE_HARDWARE_CONFIRMED = 0`). None of the extensions below are implemented, trained, or hardware-integrated. Automated fertilizer dosing is **not** authorized.

---

## 1. Implemented Baseline vs. Proposed Extensions

| Capability | Current Status | Notes |
| :--- | :--- | :--- |
| **Core Sensors & Actuators** | **Implemented (M1–M5)** | Capacitive soil moisture (`GPIO34`), SHT31 (`0x44`), BH1750 (`0x23`), `12V` pump/fan/grow light (`GPIO25`/`26`/`27`) over MQTT TLS (`8883`) + NestJS + PostgreSQL + Next.js. |
| **Safety & Deterministic Rules** | **Implemented (M3, M5)** | Hysteresis rules, `maxRuntimeSec`, `cooldownSec`, `minHoldSec`, `staleTimeoutSec`, sensor-fault cutoff, and edge `SafetyFsm`. |
| **Tank Level Monitoring** | **Proposed (Not Implemented)** | Near-term hardware/safety extension for pump dry-run protection. |
| **Remote Farm Connectivity (LoRa / ESP-NOW)** | **Proposed (Not Implemented)** | Research extension for multi-node or off-grid fields beyond Wi-Fi range. |
| **pH & EC Monitoring** | **Proposed (Not Implemented)** | Research extension for advisory nutrient/fertigation monitoring only. |
| **TinyML Crop Health Classification** | **Proposed (Not Implemented)** | Long-term research prototype; no dataset, model, or camera is integrated. |

---

## 2. Evaluation of Future Extensions

### 2.1 pH and EC Monitoring (Nutrient & Hydroponic Advisory)
- **Agricultural Applications:** Tracks root-zone or reservoir acidity (`pH`) and dissolved-salt concentration (`EC` in `mS/cm`) to detect nutrient lockout, over-fertilization, or salinity buildup in hydroponics and fertigated greenhouses.
- **Calibration & Maintenance Needs:**
  - `pH` glass electrodes drift continuously and require periodic **2-point or 3-point buffer calibration** (`pH 4.01`, `7.00`, `10.01`), wet storage solution (`KCl`), and cleaning.
  - `EC` probes require standard conductivity solution calibration, temperature compensation (using `SHT31` or dedicated solution temperature), and biofouling removal.
- **Sensor Compatibility & Limitations:**
  - Submerged `pH` and `EC` probes in the same conductive water tank create **ground-loop / ionic cross-talk** unless optically/galvanically isolated signal conditioners are used.
  - Analog front-ends must output `<= 3.3V` for ESP32 ADC or use `3.3V`-compatible I2C/UART isolator boards.
- **Advisory Nutrient Insights:** Initial integration must be **read-only / advisory** (alerts when `pH` or `EC` leaves crop-specific ranges).
- **Prerequisites Before Automated Fertilizer Dosing:**
  - Automated dosing is **NOT authorized**. Before considering closed-loop dosing in a future production phase, the system would require redundant/isolated probes, calibration-expiry interlocks, peristaltic dosing-rate verification, hardware over-dose lockouts, and fail-safe dilution/cutoff controls.

### 2.2 Tank Level Monitoring (Dry-Run Prevention)
- **Sensing Methods:**
  - **Waterproof Ultrasonic Sensor (e.g., sealed ultrasonic transducer):** Non-contact distance measurement from tank lid to water surface; subject to **blind zone** (`~20–25 cm` minimum distance), condensation droplets on the transducer face, and tank-wall echoes.
  - **Alternative Methods:** Mechanical/reed **float switches** (simple, low-cost binary `LOW_WATER` interlock) or **submersible hydrostatic pressure / non-contact capacitive level sensors** (higher cost or tank-wall thickness dependent).
- **Mounting & Environmental Considerations:**
  - Ultrasonic transducers require perpendicular mounting away from fill inlets, foam, and tank walls, with a drip-proof top gland.
  - Float switches require protection against debris/algae jamming.
- **Low-Water Alerts & Pump Dry-Run Prevention:**
  - A verified `LOW_WATER` state should raise a `CRITICAL` alert in NestJS and feed `SafetyFsm` on the ESP32 to **inhibit `WATER_PUMP` `ON`** and force an immediate `OFF` transition, while preserving existing `maxRuntimeSec` and `cooldownSec` limits.
- **Calibration & Uncertainty:** Empty-tank (`0%`) and full-tank (`100%`) distances must be calibrated per physical tank geometry; ultrasonic readings require median filtering to reject splash spikes.

### 2.3 Remote Farm Connectivity (Wi-Fi vs. LoRa vs. ESP-NOW)
- **Conceptual Comparison:**

| Metric | Wi-Fi (`802.11 b/g/n`) — *Current* | LoRa / LoRaWAN (`Sub-GHz`) | ESP-NOW (`2.4 GHz` Peer-to-Peer) |
| :--- | :--- | :--- | :--- |
| **Typical Range** | Short (`~30–100 m` line-of-sight) | Long (`km`-scale rural line-of-sight) | Short-to-Medium (`~100–200 m` open air) |
| **Power Consumption** | High (TLS + Wi-Fi TX peaks) | Low (sleep-friendly, low duty cycle) | Moderate-to-Low (fast wake/send) |
| **Payload / Security** | High throughput; native MQTT + TLS | Very small payloads (`~11–242 bytes`); no direct TLS/TCP | `<= 250 bytes`/frame; requires gateway for IP/MQTT |
| **Gateway Needed?** | Standard Wi-Fi AP/router | **Yes** (LoRa gateway -> MQTT/backend) | **Yes** (ESP32 bridge node -> Wi-Fi/MQTT TLS) |

- **Impact on Telemetry & Offline Operation:**
  - Moving off direct Wi-Fi breaks end-to-end device-to-Mosquitto TLS unless a local gateway terminates LoRa/ESP-NOW and forwards authenticated `agrisense/devices/{deviceId}/telemetry` messages.
  - Low-bandwidth links cannot sustain `10s` JSON payloads with full metadata; they require compact binary framing and local **store-and-forward** buffering during gateway outages, while local `SafetyFsm` continues enforcing pump cutoffs autonomously.

### 2.4 TinyML Crop Health Classification
- **Potential Use Cases:** On-device leaf-stress/discoloration anomaly screening or multi-sensor environmental anomaly detection.
- **Dataset & Labeling Requirements:** Requires a large, balanced, domain-verified dataset of target crops across growth stages, lighting conditions, camera angles, and confirmed disease/healthy labels (synthetic simulator telemetry cannot train visual crop-health models).
- **Training & Evaluation Methodology:** Stratified train/validation/test splits across **distinct plants/days** (to prevent data leakage), evaluated via precision, recall, F1-score, and confusion matrices before deployment.
- **Edge Resource Constraints:**
  - Classic **ESP32 WROOM-32** has limited SRAM (`~520 KB` total, shared with Wi-Fi + `esp-mqtt` TLS buffers) and uses `min_spiffs.csv` (`1.9 MB` app partition), leaving tight headroom for TFLite Micro models and no camera interface on the baseline DevKit without switching to an ESP32-S3/CAM variant.
- **Model Uncertainty & Optional Edge Impulse Evaluation:**
  - Predictions must include confidence thresholds and be treated strictly as **advisory** (human-reviewed alerts), never triggering automated chemical/irrigation actions directly.
  - **Edge Impulse** can be evaluated as an optional research workflow for quantization (`int8`) and latency/RAM profiling once labeled field data exists.

---

## 3. Prioritization Matrix

| Extension | Agricultural Value | Cost & Complexity | Hardware Requirements | Data Availability | Safety & Maintenance | Priority |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Tank Level Monitoring** | **High** (prevents pump dry-run damage) | **Low–Medium** | Float switch or waterproof ultrasonic + `3.3V` level compatibility | **None** needed (threshold-based) | **High safety gain**; low maintenance | **1 (Highest)** |
| **Remote Connectivity (Gateway)** | **High** for large/off-grid plots | **Medium–High** | LoRa module/gateway or ESP-NOW bridge + solar budget | Existing telemetry contract (compact) | Requires gateway watchdog & local `SafetyFsm` | **2** |
| **pH & EC Monitoring (Advisory)** | **Medium–High** (hydroponics/fertigation) | **High** | Isolated `pH`/`EC` probes + `3.3V` interfaces | Calibration buffers required | **High maintenance** (frequent calibration/cleaning) | **3** |
| **TinyML Crop Health** | **Medium** (research/screening) | **Very High** | Camera / ESP32-S3 + lighting control | **Unavailable** (needs labeled field images) | Advisory only; high false-positive risk | **4 (Longest-term)** |

---

## 4. Phased Roadmap

### Phase A — Near-Term Improvements (Post-Baseline Commissioning)
1. **Tank Level Dry-Run Interlock:** Add a binary float switch or calibrated waterproof ultrasonic level check wired to a free verified GPIO, raising `LOW_WATER` alerts and blocking `WATER_PUMP` activation in `SafetyFsm`.
2. **Backend Analytics Aggregation & Threshold Overlays:** Add time-bucket downsampling for multi-week `/analytics` queries and `AutomationRule` threshold reference lines on `TelemetryCharts` (software-only, no new hardware).

### Phase B — Research Prototypes
1. **ESP-NOW / LoRa Field-Node Prototype:** Evaluate a battery/solar remote sensor node forwarding compact readings through a local gateway to Mosquitto TLS.
2. **Advisory pH & EC Monitoring:** Bench-test galvanically isolated `pH`/`EC` probes in a test reservoir with manual 2-point calibration and read-only dashboard alerts.
3. **Optional Edge Impulse TinyML Prototype:** Collect labeled crop-leaf imagery on an ESP32-S3/CAM testbed and benchmark `int8` inference accuracy and uncertainty.

### Phase C — Future Production Capabilities (Gated)
1. **Multi-Zone Telemetry & Gateway Fleet Management:** Production LoRaWAN/Wi-Fi hybrid deployments with store-and-forward buffering.
2. **Closed-Loop Nutrient Dosing (Strictly Gated):** Only after isolated dual-probe redundancy, calibration-expiry interlocks, and hardware over-dose lockouts are independently verified.

---

## 5. Dependencies & Acceptance Criteria

| Extension | Key Dependencies | Acceptance Criteria |
| :--- | :--- | :--- |
| **Tank Level Monitoring** | Confirmed baseline hardware (`AGRISENSE_HARDWARE_CONFIRMED = 1`), free GPIO check, tank dimensions. | `LOW_WATER` reliably blocks `WATER_PUMP` `ON` in `SafetyFsm`, emits `CRITICAL` alert, and passes bench wet/dry verification without bypassing `maxRuntimeSec`. |
| **Remote Connectivity** | Verified solar/power budget ([15-hardware-enclosure-and-field-deployment.md](./15-hardware-enclosure-and-field-deployment.md)), gateway hardware, compact payload spec. | Gateway forwards authenticated QoS 1 MQTT TLS telemetry; node buffers outages and maintains local `SafetyFsm` cutoffs when disconnected. |
| **pH & EC Monitoring** | Galvanically isolated signal conditioners, `pH 4.01/7.00` & `EC` calibration standards, `3.3V` interface check. | Readings stay stable when both probes are submerged together; drift/calibration reminders work; dashboard displays advisory-only alerts with **no** automated dosing. |
| **TinyML Crop Health** | Labeled field dataset, target board with sufficient SRAM/flash (e.g., ESP32-S3), confidence threshold policy. | Documented held-out test F1/confusion matrix, verified RAM/flash budget alongside TLS/MQTT, and advisory-only alert integration. |
