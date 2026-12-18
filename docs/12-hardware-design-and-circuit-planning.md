# Step 2 — Hardware Design & Circuit Planning (Reference Design)

> [!IMPORTANT]
> **Verification Status:** This document defines the **reference hardware design** for `ESP32 DevKit v1 (WROOM-32)` matching [config.example.h](../../firmware/esp32/include/config.example.h). Physical assembly and electrical testing have **not** been performed. Keep `AGRISENSE_HARDWARE_CONFIRMED = 0` until you verify every purchased component against this plan.

---

## 1. Reference Bill of Materials (BOM) & Minimum Requirements

| # | Component | Reference Model | Minimum Electrical / Interface Requirements | Qty |
| :-: | :--- | :--- | :--- | :-: |
| 1 | **Microcontroller** | ESP32 DevKit v1 (`ESP-WROOM-32`) | `3.3V` GPIO logic, `ADC1` available during Wi-Fi, hardware `esp_task_wdt`, >= `4 MB` Flash | 1 |
| 2 | **Soil Moisture Sensor** | Capacitive Soil Moisture v1.2 / v2.0 | `3.3V` supply compatible; analog output `AOUT <= 3.3V` across dry & wet states | 1 |
| 3 | **Temp & Humidity Sensor** | `SHT31` I2C Breakout | `3.3V` VCC & I2C logic (addr `0x44`), no `5V` pull-ups | 1 |
| 4 | **Light Intensity Sensor** | `BH1750` I2C Breakout | `3.3V` VCC & I2C logic, `ADDR` wired to `GND` for `0x23` (`3V3` = `0x5C`) | 1 |
| 5 | **Switching Stage** | 4-Ch Optocoupled Relay (3.3V-trigger rated) **or** 3x N-MOSFET Modules | Clean `OFF` at `3.3V` / `0V` GPIO; contact/FET rating >= `12V DC` & motor stall current | 1 |
| 6 | **Water Pump** | `12V DC` Submersible Mini Pump | `12V DC` only; record steady-state & stall current from datasheet | 1 |
| 7 | **Cooling Fan** | `12V DC` Brushless Fan | `12V DC` only; record steady-state & startup current from datasheet | 1 |
| 8 | **Grow Light** | `12V DC` LED Grow Strip/Panel | `12V DC` only; record steady-state & inrush current from datasheet | 1 |
| 9 | **Logic Power Supply** | `5V` USB Adapter + Data Cable | Regulated `5V` for ESP32 USB `VIN` (and external `5V` coil rail if `JD-VCC` separated) | 1 |
| 10 | **Load Power Supply** | `12V DC` Regulated Adapter | Continuous current rating > combined steady-state + motor startup currents | 1 |
| 11 | **Safety & Passives** | `10kΩ` resistors (x3), inline fuses + holders, external motor suppression diodes/TVS, appropriately gauged wire | **All protection/wire ratings sized strictly from confirmed load datasheets** | Set |

---

## 2. ESP32 WROOM-32 GPIO Mapping Table

Matches `firmware/esp32/include/config.example.h`:

| Firmware Macro | ESP32 GPIO | Connected Signal | Direction / Bus | Electrical & Boot Notes |
| :--- | :---: | :--- | :--- | :--- |
| `PIN_SOIL_ADC` | `GPIO 34` | Soil Moisture `AOUT` | Input (`ADC1_CH6`) | Input-only; `ADC1` avoids `ADC2` Wi-Fi conflict; `<= 3.3V` max |
| `PIN_I2C_SDA` | `GPIO 21` | `SHT31` + `BH1750` `SDA` | Bidirectional I2C | `3.3V` bus; verify combined breakout pull-ups (`~2.2kΩ–10kΩ`) |
| `PIN_I2C_SCL` | `GPIO 22` | `SHT31` + `BH1750` `SCL` | I2C Clock | `3.3V` bus |
| `PIN_RELAY_PUMP` | `GPIO 25` | `WATER_PUMP` Relay `IN1` | Digital Output | Non-strapping; requires `10kΩ` pull to inactive state |
| `PIN_RELAY_FAN` | `GPIO 26` | `EXHAUST_FAN` Relay `IN2` | Digital Output | Non-strapping; requires `10kΩ` pull to inactive state |
| `PIN_RELAY_LIGHT` | `GPIO 27` | `GROW_LIGHT` Relay `IN3` | Digital Output | Non-strapping; requires `10kΩ` pull to inactive state |

*(On `BH1750`, tie `ADDR` directly to `GND` for `0x23`; do not leave `ADDR` floating.)*

---

## 3. Wiring & Power Distribution Diagram

```mermaid
flowchart LR
    subgraph Logic["5V / 3.3V Logic Domain"]
        USB["5V USB Supply"] --> ESP["ESP32 DevKit v1 (WROOM-32)"]
        ESP -- "3V3 + GND" --> SENS["Soil Sensor + SHT31 (0x44) + BH1750 (0x23, ADDR=GND)"]
        ESP -- "GPIO 34 (<=3.3V)" --> SENS
        ESP -- "GPIO 21/22 (I2C)" --> SENS
        ESP -- "GPIO 25,26,27 + 10kΩ Inactive Pulls" --> SW["Relay / MOSFET Control Inputs"]
    end

    subgraph Coil["Relay Coil Supply (Conditional Isolation)"]
        COIL5["Separate 5V Coil PSU (if JD-VCC jumper removed)"] -. "Verify PCB traces & separate GND" .-> SW
    end

    subgraph Load["12V DC Load Domain (Never Connected to ESP32 GPIOs)"]
        PSU12["12V DC PSU (+)"] --> FUSE["Datasheet-Sized Inline Fuses"]
        FUSE --> COM["Relay COM Terminals"]
        NO["Relay NO Terminals"] --> LOADS["12V Pump / Fan / LED Light (+ External Motor Suppression)"]
        LOADS --> PSU12N["12V DC PSU (-)"]
    end
```

### Grounding & Isolation Rules (Beginner Summary)
- **Sensor Ground:** `SHT31`, `BH1750`, and the capacitive soil sensor `GND` pins connect to ESP32 `GND`.
- **Relay Control Ground:** If your relay board uses a **shared** `VCC`/`JD-VCC` jumper (not isolated), or if you use **N-MOSFET** modules, ESP32 `GND` **must** connect to the relay/MOSFET module `GND` (never connect `12V (+)` to ESP32).
- **Conditional `JD-VCC` Isolation:** Only leave ESP32 `GND` disconnected from the relay coil `GND` if you have inspected the PCB traces, removed the `VCC`–`JD-VCC` jumper, and wired an independent `5V` coil PSU to `JD-VCC`/`GND` (with ESP32 `3V3` driving only the optocoupler anode).
- *(If using **N-MOSFET** low-side modules instead of relays, connect `+12V` (fused) to `Load (+)`, `Load (-)` to MOSFET `Drain`, and MOSFET `Source` to `12V PSU (-)` + ESP32 `GND`.)*

---

## 4. 3.3V Logic Compatibility, Voltage Limits & Relay Polarity

- **Strict 3.3V GPIO/ADC Limit:** ESP32 GPIO and ADC pins are **not 5V tolerant** — never apply `5V` to any ESP32 GPIO/ADC pin, and never power or drive `12V` pumps, fans, or grow lights directly from ESP32 GPIO pins.
- **Active-LOW (`RELAY_ACTIVE_LOW = 1`):** Relay energizes when GPIO is `LOW` (`0V`) and turns `OFF` when `HIGH` (`3.3V`).
  - **Boot/Reset Safe Pull:** Connect a `10kΩ` pull-**up** resistor from `IN1/IN2/IN3` to **`3V3`**.
  - **Pitfall:** Many 5V active-LOW optocoupled boards fail to turn `OFF` at `3.3V` (`5V - 3.3V = 1.7V` forward bias). Confirm clean `OFF` on the bench or add an NPN/N-MOSFET driver stage.
- **Active-HIGH (`RELAY_ACTIVE_LOW = 0`):** Relay energizes when GPIO is `HIGH` (`3.3V`) and turns `OFF` when `LOW` (`0V`).
  - **Boot/Reset Safe Pull:** Connect a `10kΩ` pull-**down** resistor from `IN1/IN2/IN3` to **`GND`**.
- **Optocoupler Warning:** Do **not** assume galvanic isolation unless you inspect the physical relay PCB schematic/traces, remove the `VCC`–`JD-VCC` jumper, and keep the ESP32 and 5V coil grounds separate.

---

## 5. Datasheet-Dependent Electrical Specifications

Do **not** guess these values; obtain them from the labels/datasheets of your purchased parts before final assembly:
1. **Relay / MOSFET DC Inductive Ratings:** Verify the relay's **DC** switching rating (many relays marked `10A 250V AC` have much lower ratings for inductive `DC` loads) and coil trigger current/voltage.
2. **Motor & Load Currents:** Steady-state current and **startup/stall (inrush) current** for the `12V` pump, fan, and LED strip (the `12V` PSU must handle startup current without voltage collapse).
3. **Inline Fuses:** Current rating and time-current curve (time-delay/slow-blow for motor inrush vs. fast-acting for LEDs) matched to motor stall current, steady-state current, wire ampacity, and PSU limits.
4. **Wire Gauge:** Selected from confirmed `12V` load currents and cable length.
5. **External Motor Suppression:** Schottky/ultrafast flyback diode, TVS diode, or snubber across the `12V` pump/fan terminals (distinct from onboard relay-coil diodes), sized from motor voltage, stall current, and internal fan electronics.

---

## 6. Safe Power-Up & Commissioning Checklist

1. **Pre-Power Inspection:** Verify no mains AC, `12V` loads never touch ESP32 GPIOs, `AOUT <= 3.3V` on soil sensor, `BH1750 ADDR` tied to `GND`, and `10kΩ` pulls match `RELAY_ACTIVE_LOW`.
2. **Logic-Only Boot (No 12V PSU):** Power ESP32 via USB only; confirm `SHT31`/`BH1750` readings, soil calibration (`SOIL_DRY_ADC` / `SOIL_WET_ADC`), and MQTT TLS `8883` connection.
3. **Dry Switching Check:** Trigger `WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT` from `/dashboard` and press ESP32 `EN` (reset) to confirm relays stay `OFF` throughout reset.
4. **12V Bench Test:** With power off, connect fused `12V` loads + suppression, power on, and verify manual ON/OFF plus local `HARD_LOCAL_PUMP_CAP_MS` cutoff.
