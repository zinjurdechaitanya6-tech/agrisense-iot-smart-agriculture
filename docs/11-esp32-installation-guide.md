# AgriSense ESP32 Hardware Installation & Student Wiring Guide

> [!IMPORTANT]
> **Verification Status:** This document describes a **recommended reference configuration**, **not** a physically verified circuit. Physical ESP32 hardware and wiring have **not** been tested on a real board yet, and `pio run -e esp32dev` currently requires downloading `platformio/toolchain-riscv32-esp @ 15.2.0+20251204` from PlatformIO's CDN. Follow every multimeter check below before connecting 12V loads. Never use mains AC (110V/230V) with this setup.

## Beginner Commissioning Sequence
`Purchase` → `Inspect Components` → `Wire Safely` → `Configure Credentials & CA Cert` → `Compile` → `Flash` → `Calibrate` → `Bench Test` → `Connect to Dashboard`

---

## 1. Reference Bill of Materials (BOM)

### Required Components (Reference Configuration)
| Item | Recommended Model | Purpose | Physical Verification Needed |
| :--- | :--- | :--- | :--- |
| **MCU** | ESP32 DevKit v1 (`ESP-WROOM-32`, 30-pin or 38-pin) | Wi-Fi + TLS controller (`3.3V` logic) | Confirm `esp32dev` pin labels on silkscreen |
| **Soil Moisture** | Capacitive Soil Moisture Sensor v1.2 / v2.0 | Root-zone moisture (`ADC1`) | Measure `V_out <= 3.3V` in air and water |
| **Temp & Humidity** | `SHT31` I2C Breakout (`3.3V`, addr `0x44`) | Air temp & relative humidity | Confirm `3.3V` VCC & pull-ups (no 5V pull-up) |
| **Light Intensity** | `BH1750` I2C Breakout (`3.3V`, addr `0x23`) | Ambient & grow-light lux | Confirm `3.3V` VCC |
| **Relay / Driver** | 4-Ch Optocoupled Relay Module (`3.3V`-compatible trigger) | Switches `12V DC` loads | Confirm active-LOW vs active-HIGH & `3.3V` OFF cutoff |
| **Loads (`12V DC`)** | 12V Submersible Mini Pump, 12V Brushless Fan, 12V LED Grow Light | Irrigation, cooling, lighting | Record steady-state & stall current from datasheets |
| **Power Supplies** | 5V USB cable/adapter (ESP32) + 12V DC adapter (Loads) | Separate logic and load rails | Confirm 12V PSU current > combined peak loads |
| **Passive / Safety** | Breadboard, Dupont wires, `10kΩ` resistors (x3), silicone tubing, water cup | Boot safe-OFF pulls & plumbing | Size fuses & load suppression diodes from motor datasheet |

### Optional Components
- Digital multimeter (strongly recommended for pre-power checks)
- ESP32 screw-terminal breakout board
- Splash-proof enclosure

### Supported Board Variants
- **Default Reference:** Classic `ESP32 DevKit v1 (WROOM-32)` (`board = esp32dev`).
- **Alternative Boards (ESP32-S3 / ESP32-C3):** Supported via `firmware/esp32/include/secrets.h` pin overrides (`PIN_SOIL_ADC`, `PIN_I2C_SDA`, `PIN_I2C_SCL`, `PIN_RELAY_*`) using the variant-safe pins in [07-hardware-requirements.md](./07-hardware-requirements.md) and updating `board = ...` in `platformio.ini`.

---

## 2. Exact Wiring Table (Reference `ESP32 DevKit v1`)

| Component Pin | ESP32 Pin | Rail / Notes |
| :--- | :--- | :--- |
| Soil Sensor `VCC` | `3V3` | **Do not use 5V unless `V_out <= 3.3V` is verified** |
| Soil Sensor `GND` | `GND` | Common sensor ground |
| Soil Sensor `AOUT` | `GPIO 34` | `ADC1_CH6` (input-only, safe with Wi-Fi) |
| `SHT31` + `BH1750` `VCC` | `3V3` | `3.3V` I2C bus only |
| `SHT31` + `BH1750` `GND` | `GND` | Common sensor ground |
| `SHT31` + `BH1750` `SDA` | `GPIO 21` | Shared I2C `SDA` |
| `SHT31` + `BH1750` `SCL` | `GPIO 22` | Shared I2C `SCL` |
| `BH1750` `ADDR` | `GND` | **Required for address `0x23`** (connecting `ADDR` to `3V3` selects `0x5C`; do **not** leave floating) |
| Relay `IN1` (`WATER_PUMP`) | `GPIO 25` | `RELAY_ACTIVE_LOW=1` -> `10kΩ` pull-**up** to `3V3`; `RELAY_ACTIVE_LOW=0` -> `10kΩ` pull-**down** to `GND` |
| Relay `IN2` (`EXHAUST_FAN`) | `GPIO 26` | Same `10kΩ` inactive-state pull resistor (keeps relay OFF during boot/reset) |
| Relay `IN3` (`GROW_LIGHT`) | `GPIO 27` | Same `10kΩ` inactive-state pull resistor (keeps relay OFF during boot/reset) |

---

## 3. Power Supply & Grounding Diagram

```mermaid
flowchart LR
    USB["5V USB Adapter"] --> ESP["ESP32 DevKit v1 (3.3V Logic)"]
    ESP -- "3V3 + GND" --> SENS["SHT31 + BH1750 + Soil Sensor"]
    ESP -- "GPIO 25, 26, 27 + 10kΩ Safe-OFF Pulls" --> RELAY["Relay / MOSFET Driver Stage"]
    PSU5["External 5V Relay Coil PSU (if JD-VCC jumper removed)"] -. "Verify PCB traces first" .-> RELAY
    PSU12["12V DC Power Supply (+) -> Inline Fuse"] --> COM["Relay COM Terminals"]
    NO["Relay NO Terminals"] --> LOADS["12V Pump / Fan / LED Light (+ Load Suppression)"]
    LOADS --> PSU12GND["12V DC Power Supply (-)"]
```

> [!WARNING]
> **Power & Protection Rules:**
> - **Do not** assume an optocoupler board provides galvanic isolation unless you inspect the PCB traces and remove the `VCC`–`JD-VCC` jumper with separate power/ground domains.
> - **Do not** use universal fuse multipliers or `1N4007` blindly: size inline fuses (time-current curve + wire ampacity) and external motor suppression diodes/TVS directly from your purchased 12V pump and fan datasheets.

---

## 4. PlatformIO & Firmware Setup

1. **Install PlatformIO Core** (via VS Code PlatformIO extension or `pipx install platformio`).
2. **Navigate to firmware directory:**
   ```bash
   cd "/Users/chaitanya/Desktop/IIP/IOT/Project 1/firmware/esp32"
   ```
3. **Create your gitignored `secrets.h` and `ca_cert.h`:**
   ```bash
   cp include/config.example.h include/secrets.h
   cp include/ca_cert.example.h include/ca_cert.h
   ```

---

## 5. Wi-Fi, MQTT & TLS Certificate Setup

1. **Find your Mac/Server LAN IP** (e.g., `ipconfig getifaddr en0` on macOS -> `192.168.x.x`).
2. **Add your LAN IP to `server.crt` SANs** (ESP32 cannot connect to `localhost` over Wi-Fi):
   - Update `infra/mosquitto/scripts/generate-certs.sh` `[alt_names]` with `IP.2 = <YOUR_LAN_IP>`, re-run `./infra/mosquitto/scripts/generate-certs.sh`, and restart Mosquitto (`docker compose -f docker-compose.infra.yml restart mosquitto`).
3. **Install Public CA Certificate (`ca.crt`) in Firmware:**
   - Open `infra/mosquitto/certs/ca.crt` and paste its `-----BEGIN CERTIFICATE----- ... -----END CERTIFICATE-----` block into `firmware/esp32/include/ca_cert.h`. (**Never** copy `ca.key` or `server.key`!)
4. **Edit `firmware/esp32/include/secrets.h`:**
   - Set `WIFI_SSID`, `WIFI_PASSWORD`, `MQTT_BROKER_HOST` (`<YOUR_LAN_IP>`), `AGRISENSE_DEVICE_ID` (`esp32-greenhouse-01`), `MQTT_DEVICE_PASSWORD` (matching `.env`), and `RELAY_ACTIVE_LOW` (`1` or `0`).
   - Set `#define AGRISENSE_HARDWARE_CONFIRMED 1` **only** after verifying pins, voltage (`<= 3.3V`), and relay polarity.

---

## 6. Build, Flash & Serial Monitor Commands

> **Notes:**
> - `platformio.ini` uses `board_build.partitions = min_spiffs.csv` (`~1.9MB` app slot on 4MB Flash) because Wi-Fi + mbedTLS + `esp-mqtt` + sensors exceed the default `1.25MB` partition.
> - **NTP & QoS Notes:** The ESP32 requires internet/NTP access (`pool.ntp.org`) to sync UTC time before publishing valid `recordedAt` timestamps and validating TLS certificate dates. Using Espressif `esp-mqtt` (`mqtt_client.h`), the firmware subscribes to `commands` at **QoS 1** and publishes `telemetry`, `status` (including LWT), and `acks` at **QoS 1**, with a bounded FreeRTOS command queue (`depth = 8`) and `PUBACK` outbox tracking.

```bash
# 1. Run hardware-independent unit tests first
pio test -e native

# 2. Build ESP32 firmware
pio run -e esp32dev

# 3. Flash to connected ESP32 and open Serial Monitor (115200 baud)
pio run -e esp32dev -t upload -t monitor
```

---

## 7. Sensor Calibration Procedure

1. Leave **12V loads disconnected** during calibration.
2. Flash the ESP32 and open the Serial Monitor (`115200` baud).
3. **Dry Reading:** Hold the capacitive soil sensor dry in air and record the raw ADC value (`SOIL_DRY_ADC`, e.g., `~3200`).
4. **Wet Reading:** Submerge only up to the sensor's printed depth line (never submerge the top electronics!) in water/saturated soil and record `SOIL_WET_ADC` (`~1400`).
5. Update `SOIL_DRY_ADC` and `SOIL_WET_ADC` in `include/secrets.h` and re-flash.

---

## 8. Pre-Power Checklist & Safe Initial Bench Testing

### Pre-Power Checklist (Complete Before Plugging In USB or 12V PSU)
- [ ] **No Mains AC:** Confirmed all pump, fan, and grow-light loads are `12V DC` only (no mains AC in the demonstration setup).
- [ ] **Sensor Voltage Limits:** Measured capacitive soil sensor `AOUT <= 3.3V` (and confirmed `SHT31`/`BH1750` are `3.3V`-only) so no sensor output exceeds ESP32 `3.3V` GPIO/ADC limits.
- [ ] **I2C Pull-Ups & Addresses:** Confirmed `SHT31` (`0x44`) and `BH1750` (`0x23` with **`ADDR` wired to `GND`**; `0x5C` if `ADDR` is `3V3` — never left floating) are powered from `3V3` with no `5V` pull-ups.
- [ ] **Relay Polarity & Boot Safe-OFF Pulls:** Confirmed `RELAY_ACTIVE_LOW` (`1` = active-LOW with `10kΩ` pull-up to `3V3`; `0` = active-HIGH with `10kΩ` pull-down to `GND`) so ESP32 GPIOs cannot energize relays during boot or reset.
- [ ] **Separate 12V Load Power & Isolation:** Confirmed `12V` loads never receive power through ESP32 GPIO pins (switched only via relay `COM`/`NO` or MOSFET load stage), inline fuses/wire gauge/motor suppression are sized from actual load datasheets, and an optocoupler is **not** assumed to provide galvanic isolation without verifying PCB traces and separate power/ground domains.

### Safe 3-Step Bench Testing Procedure

1. **Step A (No 12V Loads):** Power ESP32 via USB only. Verify Serial Monitor shows `[MQTT] Connected.` and telemetry appears in the AgriSense Web Dashboard (`/dashboard`).
2. **Step B (Relay Click / LED Test):** Send manual `ON` / `OFF` commands from `/dashboard` for `WATER_PUMP`, `EXHAUST_FAN`, and `GROW_LIGHT`. Verify relay indicator LEDs toggle cleanly and **stay OFF** during ESP32 reset (`EN` button).
3. **Step C (12V Load Bench Test):** With power off, wire the fused `12V DC` pump, fan, and LED grow light + load suppression. Power on and test short manual `ON` -> `OFF` cycles, then verify `HARD_LOCAL_PUMP_CAP_MS` stops the pump locally even if Wi-Fi is turned off.

---

## 9. Troubleshooting Guide

| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| Compile error: `Hardware config not confirmed!` | `AGRISENSE_HARDWARE_CONFIRMED` is `0` | Verify pins/polarity in `secrets.h` and set to `1` |
| `[MQTT] Connect failed, rc=-2` or `-4` | Broker LAN IP unreachable or `server.crt` lacks LAN IP SAN | Check macOS firewall, LAN IP, and regenerate `server.crt` with `IP.2` SAN |
| `[MQTT] Connect failed, rc=5` | Bad username/password in `secrets.h` | Ensure `AGRISENSE_DEVICE_ID` and `MQTT_DEVICE_PASSWORD` match `pwfile` |
| Relay stays ON when commanded OFF | 5V active-LOW relay driven by 3.3V GPIO | Verify `RELAY_ACTIVE_LOW` or add 3.3V transistor driver stage |
| Soil moisture reads `0%` or fault | ADC pin `GPIO 34` disconnected or shorted | Check `3V3` power, `GND`, and `V_out <= 3.3V` |
