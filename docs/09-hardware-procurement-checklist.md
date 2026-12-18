# M5 Hardware Procurement Checklist (Safe 12V DC Demo)

> **Status:** Hardware Dependency Gate **ACTIVE** — No firmware implementation or wiring until exact selected parts are confirmed. No prices, store availability, or unverified electrical ratings are assumed.

---

## 1. Essential Components (Low-Voltage 12V DC Demonstration)

1. **ESP32 Development Board** (1x)
   - *Beginner-friendly choice:* Classic ESP32 DevKit v1 (WROOM-32, USB-C or Micro-USB) **or** ESP32-S3 DevKit.
   - *Why:* Built-in Wi-Fi, 3.3V logic, hardware watchdog, and wide Arduino/PlatformIO support.
2. **Capacitive Soil Moisture Sensor** (1x)
   - *Note:* Choose **capacitive** (corrosion-resistant) rather than bare resistive forks.
3. **Temperature & Air Humidity Sensor** (1x)
   - *Recommended:* `SHT31` or `BME280` (3.3V I2C breakout) — more reliable than `DHT22`.
4. **Light Intensity Sensor** (1x)
   - *Recommended:* `BH1750` (3.3V I2C breakout) — outputs lux directly.
5. **12V DC Submersible Mini Water Pump** (1x) + **Silicone Tubing** (1–2m)
   - *Safety:* Low-voltage `12V DC` only (never mains AC).
6. **12V DC Brushless Cooling Fan** (1x)
   - *Safety:* Standard `12V DC` 2-wire computer/enclosure fan.
7. **12V DC LED Grow Light Strip or Small Panel** (1x)
   - *Safety:* `12V DC` only (no mains AC ballast/plug).
8. **4-Channel Relay Module (or 3x Low-Side N-MOSFET Modules)** (1x)
   - *Note:* Must support `3.3V` logic triggering cleanly.
9. **Power Supplies:**
   - **5V USB Power Supply / Adapter + USB Data Cable** (1x) — powers & flashes the ESP32 (and 5V relay coils if separate).
   - **12V DC Power Adapter** (1x) — powers the pump, fan, and grow light.
10. **Prototyping & Wiring Basics:**
    - Breadboard (1x) + Male-to-Female / Male-to-Male Dupont jumper wires (1 pack)
    - `10kΩ` resistors (for safe-OFF relay pull-up/pull-down)
    - `4.7kΩ` resistors (in case I2C pull-ups are needed)
    - Small potted plant / soil cup + water reservoir container (for safe bench testing)

---

## 2. Optional Components (Later Expansion)
- **Basic Digital Multimeter** (strongly recommended if you don't own one — verifies `V_out <= 3.3V` and polarity before connecting to ESP32).
- **Screw-terminal breakout board for ESP32** (more reliable than loose breadboard jumpers for final demo).
- **0.96" OLED I2C Display (`SSD1306`, 3.3V)** (optional local status readout).
- **Water-level float switch** (optional hardware dry-run protection for the reservoir).
- **Weatherproof / splash-proof plastic enclosure** (keeps water away from ESP32 and 12V wiring).

---

## 3. Specifications You MUST Check Before Purchasing
- **ESP32 Board:** Exact chip variant (`WROOM-32` vs `S3` vs `C3`) and USB-to-UART chip (`CP2102` / `CH340` / native USB) so drivers and pinout are known.
- **Soil Sensor:** Confirm whether it has an onboard `3.3V` regulator and outputs `<= 3.3V` (not `5V`!) on the analog pin.
- **I2C Sensors (`SHT31`/`BME280`, `BH1750`):** Confirm `3.3V` supply & logic compatibility (avoid modules with `5V`-only pull-ups).
- **Relay Module:** Confirm trigger voltage (`3.3V` compatible), trigger polarity (`active-LOW` vs `active-HIGH`), coil voltage (`5V` vs `3.3V`), and whether `JD-VCC` is genuinely isolated on the PCB.
- **12V Pump, Fan & LED Light:** Record **rated voltage (`12V DC`)**, **steady-state current (A)**, and **startup/stall current (A)** from the seller's datasheet/label.
- **12V Power Adapter:** Confirm its continuous current rating exceeds the **combined** steady-state + motor startup current of pump + fan + grow light.

---

## 4. Components That Cannot Be Selected Until Board & Motor Ratings Are Confirmed
1. **Final GPIO Pin Assignments** — depends on exact ESP32 variant (`WROOM-32` vs `S3` vs `C3`).
2. **External Motor Suppression Diodes / TVS (`1N5822`, `UF5404`, `SMBJ18A`, etc.)** — depends on confirmed pump & fan voltage, steady-state current, and stall current.
3. **Inline Fuses & Fuse Holders** — depends on confirmed motor startup/stall current, time-current curve (slow-blow vs fast-acting), and wire gauge ampacity.
4. **Wire Gauge** — depends on confirmed `12V` load currents.
5. **Logic-Level Buffer / Transistor Stage (if needed)** — depends on whether the purchased relay module turns `OFF` reliably with `3.3V` GPIO logic.
6. **`10kΩ` Pull-Up vs. Pull-Down Wiring** — depends on confirmed relay polarity (`active-LOW` vs `active-HIGH`).
