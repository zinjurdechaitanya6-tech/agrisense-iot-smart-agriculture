# Step 3 — Component-Specific Procurement Specification

> [!IMPORTANT]
> **Procurement & Verification Rule:** Do **not** purchase parts from generic product titles alone. Verify every electrical rating against the **actual seller listing and component datasheet** before ordering. **No mains AC (110V/230V) components or wiring are permitted in this demonstration project.**

---

## 1. Detailed Component Specifications (All 12 Groups)

### 1.1 Microcontroller — ESP32 DevKit v1 (`ESP-WROOM-32`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `ESP32 DevKit v1` (`ESP-WROOM-32`, 30-pin or 38-pin)
- **Minimum Electrical / Interface Specs:** `3.3V` GPIO logic, `>= 4 MB` Flash, Wi-Fi `802.11 b/g/n`, `ADC1` (`GPIO 34`), I2C (`GPIO 21/22`), `GPIO 25/26/27` exposed.
- **Pin Arrangement:** Standard `2.54mm` dual-row header (`3V3`, `GND`, `GPIO 21, 22, 25, 26, 27, 34` clearly labeled).
- **Check on Seller Listing & Datasheet:** Exact chip (`ESP-WROOM-32`), USB-UART chip (`CP2102` or `CH340`), and `4 MB+` Flash.
- **Incompatible Variants to Avoid:** `ESP32-S3`, `ESP32-C3`, `ESP32-C6`, or `ESP8266` (different pinouts/ADC/flash pins; would require `secrets.h` + `platformio.ini` changes).

### 1.2 Capacitive Soil Moisture Sensor
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `Capacitive Soil Moisture Sensor v1.2` or `v2.0` (with onboard `3.3V` regulator)
- **Minimum Electrical / Interface Specs:** `3.3V` supply compatible; analog output `AOUT` **strictly `<= 3.3V`** across air and water.
- **Pin Arrangement:** 3-pin JST/header (`VCC`, `GND`, `AOUT`).
- **Check on Seller Listing & Datasheet:** Confirm `3.3V` operation and presence of `3.3V` LDO (e.g., `662K` / `XC6206`); **verify `V_out <= 3.3V` with a multimeter before connecting `GPIO 34`**.
- **Incompatible Variants to Avoid:** Bare resistive fork sensors (corrode rapidly) and `5V`-only sensors whose `AOUT` exceeds `3.3V`.

### 1.3 Temperature & Air Humidity Sensor (`SHT31`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `SHT31-D` I2C Breakout Board (`3.3V` logic)
- **Minimum Electrical / Interface Specs:** `3.3V` VCC, `3.3V` I2C (`SDA`/`SCL`), default address `0x44`.
- **Pin Arrangement:** `VIN`/`VCC`, `GND`, `SCL`, `SDA` (plus optional `ADR` pin; default `0x44` when `ADR` is LOW).
- **Check on Seller Listing & Datasheet:** Confirm `3.3V` compatibility, address `0x44`, and `3.3V` I2C pull-ups.
- **Incompatible Variants to Avoid:** `DHT11` / `DHT22` (not supported by `esp32_hal.cpp`), `SHT31` modules with `5V`-only pull-ups, or SPI-only variants.

### 1.4 Light Intensity Sensor (`BH1750`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `BH1750FVI` (`GY-30` / `GY-302`) I2C Breakout
- **Minimum Electrical / Interface Specs:** `3.3V` VCC & I2C logic, `1–65535 lux`, address `0x23`.
- **Pin Arrangement:** `VCC`, `GND`, `SCL`, `SDA`, `ADDR` (**must wire `ADDR` directly to `GND` for `0x23`**; `3V3` selects `0x5C`).
- **Check on Seller Listing & Datasheet:** Confirm `3.3V` supply/logic and accessible `ADDR` pin.
- **Incompatible Variants to Avoid:** Analog LDR/photocell modules or `5V`-only I2C boards without `3.3V` regulator/level safety.

### 1.5–1.7 Actuator Switching Modules (`WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`)
- **Status:** Mandatory (Qty: 1x 4-channel relay board **or** 3x single-channel logic-level N-MOSFET/relay modules)
- **Reference Options:**
  - **Option A (Relay):** Optocoupled Relay Module **explicitly rated for `3.3V` trigger logic** (`COM`/`NO` contacts rated for `>= 12V DC` inductive load).
  - **Option B (MOSFET):** Logic-level N-channel MOSFET module (`V_GS(th) <= 2.0V` so `3.3V` GPIO fully saturates `R_DS(on)` with minimal heat dissipation at load current).
- **Check on Seller Listing & Datasheet:**
  - Trigger voltage (`3.3V` compatible) and polarity (`active-LOW` vs `active-HIGH` -> sets `RELAY_ACTIVE_LOW`).
  - **DC inductive load rating** (never rely solely on `10A 250V AC` markings).
  - For MOSFETs: `V_DS >= 30V`, `R_DS(on)` at `V_GS = 3.3V`, continuous `I_D`, and heatsink/thermal rating.
  - For `JD-VCC` relays: inspect actual PCB traces before assuming galvanic isolation.
- **Incompatible Variants to Avoid:** `5V`-only active-LOW relay boards that fail to turn `OFF` at `3.3V`, non-logic-level MOSFETs (`V_GS(th) >= 3V` like standard `IRF540` without driver), or solid-state AC-only relays (`SSR-xxDA`, which do **not** switch DC!).

### 1.8 Water Pump (`12V DC`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `12V DC` Submersible Mini Water Pump (+ food-grade silicone tubing)
- **Check on Seller Listing & Datasheet:** Rated voltage (`12V DC`), steady-state current (`A`), **startup/stall current (`A`)**, and flow rate (used to size `HARD_LOCAL_PUMP_CAP_MS`, fuses, and suppression).
- **Incompatible Variants to Avoid:** `110V/230V AC` pumps, `24V` pumps, or unrated motors without current specs.

### 1.9 Cooling Fan (`12V DC`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `12V DC` 2-wire Brushless Cooling Fan
- **Check on Seller Listing & Datasheet:** Rated voltage (`12V DC`), steady-state & startup current (`A`), and polarity (brushless fans have internal commutation electronics — never reverse-wire).
- **Incompatible Variants to Avoid:** `110V/230V AC` fans or `5V` fans if wired to the `12V` rail.

### 1.10 Grow Light (`12V DC`)
- **Status:** Mandatory (Qty: 1)
- **Reference Model:** `12V DC` LED Grow Light Strip or Small Panel
- **Check on Seller Listing & Datasheet:** Rated voltage (`12V DC`), continuous current (`A`), and whether a constant-current driver is integrated.
- **Incompatible Variants to Avoid:** Mains AC grow bulbs/ballasts (`110V/230V AC`).

### 1.11 Power Supplies (`5V` Logic + `12V` Load)
- **Status:** Mandatory (Qty: 1 each)
- **Specs to Verify:**
  - **5V Logic PSU:** Regulated `5V` USB power adapter (`>= 2A` recommended) + data-capable USB cable for ESP32 (plus separate `5V` coil supply if `JD-VCC` isolation is used).
  - **12V Load PSU:** Regulated `12V DC` adapter whose continuous current rating exceeds **combined steady-state + pump/fan startup current** without voltage droop.

### 1.12 Fuses, Holders, Wiring, Connectors & Protection
- **Status:** Mandatory (Qty: Set)
- **Items:**
  - `10kΩ` resistors (x3, `1/4W`) for boot safe-OFF pulls (`3V3` pull-up if `RELAY_ACTIVE_LOW=1`, `GND` pull-down if `0`).
  - Inline fuse holders + fuses (time-current curve & rating selected **only** from confirmed motor stall/steady current and wire ampacity).
  - External motor transient suppression (Schottky/ultrafast flyback diode or TVS sized from confirmed `12V` pump/fan ratings — **not** assumed `1N4007`).
  - Breadboard / terminal blocks, Dupont jumpers, and load wire gauge sized from confirmed `12V` current.

---

## 2. Electrical Compatibility Verification Matrix

| Check | Requirement Verified Before Purchase / Wiring |
| :--- | :--- |
| **ESP32 `3.3V` GPIO** | Zero `5V` signals on any ESP32 pin; `SHT31`, `BH1750`, and soil `AOUT` strictly `<= 3.3V`. |
| **MOSFET / Relay Trigger** | Relay turns cleanly `OFF` at `3.3V`/`0V`; MOSFET fully enhanced at `V_GS = 3.3V` with thermal margin. |
| **Relay DC Inductive Rating** | Confirm DC inductive rating on datasheet (do not rely on AC contact ratings). |
| **Startup / Stall Current** | Obtain pump & fan stall/inrush current from seller/datasheet to size `12V` PSU, fuses, and suppression. |
| **Fuse & Wire Sizing** | Determined strictly from confirmed load currents, cable length, and wire ampacity. |
| **Grounding & Isolation** | Logic `GND` shared with sensors; `JD-VCC` isolation never assumed without inspecting PCB traces & separate coil PSU. |

---

## 3. Beginner-Friendly Consolidated BOM & Purchase Order

### Batch 1 — Safe to Order After Confirming Pinout & `3.3V` Compatibility
1. `1x` ESP32 DevKit v1 (`ESP-WROOM-32`) + USB data cable
2. `1x` Capacitive Soil Moisture Sensor (`3.3V` compatible)
3. `1x` `SHT31` I2C Breakout (`3.3V`, `0x44`)
4. `1x` `BH1750` I2C Breakout (`3.3V`, `ADDR` pin present)
5. `1x` Breadboard + Dupont jumper wire pack + `3x` `10kΩ` resistors + `1x` `5V 2A` USB PSU
6. `1x` Digital Multimeter (if not already owned)

### Batch 2 — Verify Datasheets & Ratings Together Before Ordering
7. `1x` `12V DC` Submersible Mini Pump (+ silicone tubing) — **record steady & stall current**
8. `1x` `12V DC` 2-Wire Brushless Fan — **record steady & startup current**
9. `1x` `12V DC` LED Grow Light — **record steady current**
10. `1x` `3.3V`-Compatible 4-Ch Relay Module (or `3x` logic-level N-MOSFET modules) — **verify DC rating & polarity**
11. `1x` Regulated `12V DC` PSU — **sized above combined peak + startup current**
12. `Set` Inline fuse holders, datasheet-sized fuses, external motor suppression diodes/TVS, and appropriately gauged `12V` wire

> [!CAUTION]
> **No Mains AC:** Never purchase or connect `110V/230V AC` pumps, fans, lights, or AC-only SSRs (`SSR-xxDA`).
