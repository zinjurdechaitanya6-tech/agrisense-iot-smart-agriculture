# Hardware Enclosure & Field Deployment Guide (Step 9)

> **Status:** Planning & Field Deployment Documentation Only (`AGRISENSE_HARDWARE_CONFIRMED = 0`). No physical enclosure assembly, weatherproofing tests, 12V load commissioning, or solar integration have been physically verified.

> [!CAUTION]
> **Hard Safety Boundaries:**
> - **No Mains AC Wiring:** This deployment guide applies strictly to low-voltage (`5V` USB/logic and `12V DC` demonstration loads). Never route mains AC into the demonstration enclosure.
> - **No Unverified 12V Loads:** Do not connect or energize the `12V DC` pump, fan, or grow light until component-specific datasheet ratings, fuses, wire gauges, and suppression are verified per [13-component-specific-procurement-specification.md](./13-component-specific-procurement-specification.md) and [14-wiring-safety-and-commissioning.md](./14-wiring-safety-and-commissioning.md).
> - **IP Rating Disclaimer:** Purchasing an IP65-rated enclosure does **not** guarantee an IP65 rating for the completed assembly. Any drilled hole, sensor opening, vent, or cable gland compromises the factory rating unless installed with compatible gaskets/seals and physically verified.

---

## 1. Preserved Reference Hardware & GPIO Mapping

This guide preserves the exact AgriSense reference hardware and firmware mapping without modification:

| Subsystem | Reference Component | Interface / GPIO | Notes |
| :--- | :--- | :--- | :--- |
| **Controller** | ESP32 DevKit V1 (WROOM-32) | `3.3V` logic | Powered via `5V` USB / regulated `5V` logic rail |
| **Soil Moisture** | Capacitive Soil Moisture Sensor | `GPIO34` (ADC1_CH6) | `<= 3.3V` analog output; probe in root zone |
| **Temp / Humidity** | SHT31 Breakout (`0x44`) | `GPIO21` SDA, `GPIO22` SCL | `3.3V` I2C; requires representative air exposure |
| **Light Intensity** | BH1750 Breakout (`0x23`, `ADDR -> GND`) | `GPIO21` SDA, `GPIO22` SCL | `3.3V` I2C; requires unobstructed optical path |
| **Water Pump** | `12V DC` Pump via Relay / MOSFET | `GPIO25` | Plumbing kept physically separate from enclosure |
| **Exhaust Fan** | `12V DC` Fan via Relay / MOSFET | `GPIO26` | Airflow path outside sealed logic compartment |
| **Grow Light** | `12V DC` Grow Light via Relay / MOSFET | `GPIO27` | External to enclosure |

---

## 2. Field Enclosure Selection & Environmental Protection

### 2.1 Enclosure Selection
- **Target Enclosure Class:** Select an **IP65-rated** (dust-tight, protected against low-pressure water jets) polycarbonate or ABS junction box with a continuous silicone/EPDM lid gasket and captive stainless-steel screws.
- **UV & Temperature Tolerance:** For greenhouse or outdoor use, prefer UV-stabilized polycarbonate over untreated indoor ABS to prevent embrittlement and warping under solar heat.
- **Internal Layout Separation:** Mount the ESP32, `5V` logic distribution, and switching driver board on non-conductive standoffs inside the dry upper zone of the enclosure. Keep all `12V` water plumbing, pump tubing, and reservoirs physically separated and below the enclosure elevation.

### 2.2 Cable Entry, Glands & Strain Relief
- **Bottom-Only Entry:** Drill cable entry holes **only on the bottom face** of the enclosure whenever possible so gravity sheds water away from seals. Avoid top-face penetrations.
- **Cable Glands:** Use IP68/IP65-rated nylon or brass cable glands matched to the exact outer diameter of each round cable, with rubber compression seals and locknuts/O-rings seated flush against a flat enclosure wall.
- **One Cable Per Gland:** Do not pass multiple loose jumper wires through a single standard gland; use properly jacketed multi-conductor cable or individual glands so the compression seal can close watertight.
- **Strain Relief & Drip Loops:** Form a downward **U-shaped drip loop** on every cable (sensor leads, `5V` input, `12V` actuator leads) before it enters the bottom gland so condensation or splash droplets drip off the lowest point rather than tracking along the cable jacket into the gland.

### 2.3 Condensation, Heat & Desiccant Management
- **Why Condensation Happens:** Day/night greenhouse temperature swings cool warm humid air trapped inside a sealed box below its dew point, causing moisture to condense on PCBs and terminals.
- **Pressure-Equalizing Breather Vent:** Install a hydrophobic ePTFE membrane vent plug (rated for enclosure use) on a protected side/bottom face to equalize pressure during thermal cycling without admitting liquid water.
- **Desiccant Maintenance:** Place replaceable silica-gel desiccant packs (preferably color-indicating) inside the enclosure away from heat sources. Inspect and regenerate/replace packs during scheduled maintenance (or immediately if indicator beads change color).
- **Thermal Dissipation:** Monitor internal enclosure temperature. If driver MOSFETs, voltage regulators, or relays generate heat in direct sun, shade the enclosure (white/light-colored housing or shade hood) rather than relying on open vents that admit humidity.

### 2.4 Mounting & Service Access
- Mount the enclosure vertically on a rigid post, wall, or greenhouse frame above splash/flood height using external mounting lugs (avoid drilling unsealed mounting holes through the back wall of the sealed cavity).
- Leave enough slack inside the service loop and hinged/removable lid clearance so the ESP32 USB port, fuse holder, and terminal blocks can be inspected safely after powering down.

---

## 3. Sensor Placement & Protection

| Sensor | Placement & Exposure Requirement | Protection Strategy |
| :--- | :--- | :--- |
| **SHT31 (Temp & Humidity)** | Must sample **representative greenhouse air** away from direct sun, heaters, mist nozzles, and enclosure self-heating. | House outside the main sealed box in a ventilated **Stevenson-style radiation/splash shield** (louvered white cap open at bottom), keeping the I2C cable short and sealed at entry. |
| **BH1750 (Light Intensity)** | Must receive **representative ambient/canopy light** without shading from the enclosure lid or frame. | Mount behind a clean, UV-transparent **optical window** (acrylic/polycarbonate lens sealed with a gasket/silicone bezel) or inside a clear-lidded weatherproof housing; avoid condensation on the window. |
| **Capacitive Soil Probe** | Insert the lower capacitive blade vertically into the **target crop root zone** at representative moisture depth (not against a drip emitter or pot wall). | Protect the **upper PCB electronics, 3-pin connector, and solder joints** with adhesive-lined heat-shrink tubing or neutral-cure electronics-grade conformal/potting sealant, leaving only the lower capacitive sensing surface exposed to soil. |

> [!NOTE]
> **I2C Bus Length Warning:** Both SHT31 (`0x44`) and BH1750 (`0x23`) use `3.3V` I2C (`GPIO21`/`GPIO22`). Keep sensor cables as short as practical (typically `< 0.5 m`–`1 m` for unbuffered standard I2C) and route them away from switched `12V` pump/fan wires to avoid electrical noise and false `I2C` read faults.

---

## 4. Optional Solar Power Readiness Assessment

> [!WARNING]
> **Pending Component-Specific Validation:** Solar and battery power are **NOT** part of the verified baseline demonstration setup and **must not** be wired using generic unverified parts.

### 4.1 Power-Budget Framework (Separate Logic vs. Load)
A field solar design must calculate average and peak daily energy (`Wh/day`) separately for two distinct power domains:
1. **Logic Domain (`5V` / `3.3V`):**
   - **ESP32 Wi-Fi TX Peaks:** Short high-current bursts during Wi-Fi association, TLS handshake, and MQTT QoS 1 transmissions (can reach hundreds of milliamps at `3.3V`, requiring low-ESR decoupling and a regulator that does not brown out).
   - **Continuous Sensors & Drivers:** SHT31, BH1750, capacitive soil sensor, and relay-coil or MOSFET gate-drive standby/active currents.
2. **12V Load Domain (`12V DC` Pump, Fan, Grow Light):**
   - Inductive pump/fan **startup (inrush/stall) current** and continuous draw dominate total energy requirements.
   - Grow lights and continuous fans typically require far more `Wh/day` than a small panel can sustain without a dedicated `12V` deep-cycle/LiFePO4 battery bank and appropriately sized MPPT charge controller.

### 4.2 Why Generic `5V` Solar Panel + `TP4056` + `18650` Is Insufficient
Do **not** deploy a bare `5V` solar panel + `TP4056` + single `18650` cell directly onto AgriSense without a verified power-management design:
- **No Load-Sharing / Power-Path Management:** A basic `TP4056` module cannot properly separate battery charging from continuous ESP32 system load, risking improper charge termination and cell degradation.
- **No MPPT & Poor Solar Behavior:** A `TP4056` is a linear charger for a regulated `5V` USB source, not a solar MPPT controller; panel voltage collapse under clouds causes rapid cycling.
- **Missing Low-Voltage Cutoff & Thermal Protection:** Bare `18650` cells require a verified BMS (over-charge, over-discharge, over-current, short-circuit, and temperature-range cutoff—never charge lithium-ion cells below `0°C` or above datasheet limits).
- **Voltage Mismatch:** A single `3.7V` nominal Li-ion cell (`3.0V–4.2V`) cannot directly power `5V` relay coils or `12V DC` actuators without verified boost conversion and brownout protection.

**Status:** Solar power integration remains **pending component-specific power-budget calculation and verified charge-controller/BMS selection**.

---

## 5. Pre-Deployment Checklist

Complete every item before deploying the enclosure in a greenhouse or field location:

- [ ] **Hardware Confirmation:** `AGRISENSE_HARDWARE_CONFIRMED` and all component datasheets verified per [13-component-specific-procurement-specification.md](./13-component-specific-procurement-specification.md) and [14-wiring-safety-and-commissioning.md](./14-wiring-safety-and-commissioning.md).
- [ ] **No Mains AC:** Confirmed `0` mains AC wiring is present inside or connected to the enclosure.
- [ ] **Enclosure Seals:** Lid gasket seated cleanly without pinches, cracks, or debris; lid screws tightened evenly.
- [ ] **Cable Glands & Drip Loops:** All entries on bottom face; each gland matches cable diameter and seals snugly; U-shaped drip loops formed on every external cable.
- [ ] **Moisture & Condensation Control:** Breather vent (if fitted) unobstructed; fresh silica-gel desiccant pack placed inside away from heat; no standing moisture.
- [ ] **Sensor Placement:**
  - SHT31 in ventilated splash/radiation shield, out of direct sun and spray.
  - BH1750 behind clean, unobstructed optical window (`ADDR -> GND` = `0x23`).
  - Soil probe upper electronics sealed; sensing blade at root depth.
- [ ] **Electrical Protection:** Correct datasheet-verified fuses, wire gauges, flyback/motor suppression, and `10 kΩ` inactive-state relay pull resistors verified.
- [ ] **Power Supply Separation:** `5V` logic supply and `12V DC` load supply verified with multimeter before connecting loads; plumbing physically separated below electronics.
- [ ] **Mounting & Service Access:** Enclosure rigidly mounted above splash zone with clear, safe access for power-off inspection and desiccant replacement.

---

## 6. Field Inspection & Maintenance Record Template

| Field | Entry |
| :--- | :--- |
| **Deployment Site / Plot ID** | |
| **Device ID (`DEVICE_ID`)** | |
| **Inspection Date** | |
| **Inspector Name** | |
| **Enclosure Seal & Gasket Condition** | `[ ] Intact` / `[ ] Needs Replacement` |
| **Cable Glands & Drip Loops** | `[ ] Tight & Dry` / `[ ] Needs Resealing` |
| **Desiccant Indicator Status** | `[ ] Dry` / `[ ] Replaced` |
| **Internal Condensation / Corrosion Check** | `[ ] Clean & Dry` / `[ ] Moisture Found (Power Off Immediately)` |
| **SHT31 Shield & BH1750 Optical Window** | `[ ] Clean & Unobstructed` / `[ ] Cleaned` |
| **Soil Probe Seal & Root-Zone Placement** | `[ ] Intact` / `[ ] Repositioned` |
| **Fuse, Wiring & Terminal Tightness** | `[ ] Verified (Power Off)` / `[ ] Repaired` |
| **Telemetry & Actuator ACK Check (`Dashboard`)** | `[ ] Online & Valid` / `[ ] Fault Logged` |
| **Notes / Follow-Up Actions** | |
