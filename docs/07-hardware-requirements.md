# M5 Hardware Requirements, Compatibility & Wiring Safety

> **Status:** Phase 6 (M5 Reference Hardware & Firmware Ready). **Physical wiring, flashing, and setting `AGRISENSE_HARDWARE_CONFIRMED = 1` remain BLOCKED** pending confirmation of the actual purchased hardware models and multimeter checks.

---

## Hardware Dependency Gate

> [!IMPORTANT]
> **Mandatory Gate:** No final GPIO pin map, relay polarity configuration, electrical protection sizing, or `firmware/esp32/` implementation may proceed until the project owner confirms the exact models and datasheets for:
> 1. ESP32 development board (exact chip variant & module pinout),
> 2. Soil moisture, temperature/humidity, and light sensors,
> 3. Relay module (trigger voltage, active polarity, and `JD-VCC` PCB topology), and
> 4. Water pump, cooling fan, and grow-light loads (rated voltage, steady-state current, and startup/stall current).

---

## 1. Candidate Component Categories (Unconfirmed — Do Not Purchase Without Verifying Specs)

| Category | Candidate Component | Key Specs to Verify Before Selection | Qty |
| :--- | :--- | :--- | :--- |
| **MCU** | ESP32 DevKit (WROOM-32, S3, or C3) | Exact variant, 3.3V logic, flash/PSRAM pin reservations, hardware WDT | 1 |
| **Soil Moisture** | Capacitive Soil Moisture Sensor | 3.3V supply compatibility, measured `V_out <= 3.3V` across dry/wet | 1 |
| **Temp & Humidity** | SHT31 or BME280 (I2C, 3.3V) | 3.3V supply, onboard I2C pull-ups (confirm no 5V pull-ups) | 1 |
| **Light Intensity** | BH1750 (I2C, 3.3V) | 3.3V supply, I2C address (`0x23`/`0x5C`), lux range | 1 |
| **Relay / Driver** | 4-Ch Optocoupled Relay Module (or MOSFET driver + relay) | Verified 3.3V trigger compatibility, active-LOW vs active-HIGH, `JD-VCC` PCB trace isolation | 1 |
| **Pump Load** | 12V DC Submersible Mini Water Pump | Rated voltage (`12V DC`), steady-state current, **startup/stall current**, flow rate | 1 |
| **Fan Load** | 12V DC Brushless Cooling Fan | Rated voltage (`12V DC`), steady-state & startup current, internal commutation polarity | 1 |
| **Grow Light Load** | 12V DC LED Grow Light | Rated voltage (`12V DC`), steady-state & inrush current | 1 |
| **Power Supplies** | 5V logic/coil PSU + 12V load PSU | Regulated output, current headroom above combined peak/inrush loads | 1 each |
| **Protection** | External load suppression diodes/TVS, inline fuses, `10kΩ` boot pull resistors | Sized strictly from confirmed motor stall current, wire ampacity, and relay polarity | Set |

---

## 2. Provisional GPIO Pin Map (Subject to Official Board Datasheet)

> [!WARNING]
> **All pin assignments below are PROVISIONAL.** Official Espressif chip/module datasheets and the specific dev-board schematic must be checked before finalizing:
> - **Classic ESP32 (WROOM-32):** Avoid `GPIO 6–11` (SPI flash) and strapping pins (`GPIO 0, 2, 12, 15`); `GPIO 34–39` are input-only (`ADC1`).
> - **ESP32-S3:** Avoid `GPIO 26–32` (SPI flash) and `GPIO 33–37` on Octal-PSRAM variants; `ADC1` is `GPIO 1–10`.
> - **ESP32-C3:** Only `GPIO 0–21` exist; `ADC1` is `GPIO 0–4`; `GPIO 8` and `GPIO 9` are **boot strapping pins** (I2C pull-ups to 3.3V keep them HIGH for normal SPI boot, or choose non-strapping GPIOs if available on the chosen board).

| Signal | Provisional Classic ESP32 | Provisional ESP32-S3 | Provisional ESP32-C3 | Constraint |
| :--- | :--- | :--- | :--- | :--- |
| **Soil Moisture (`ADC1`)** | `GPIO 34` | `GPIO 4` | `GPIO 0` | Must use **ADC1** (`ADC2` conflicts with Wi-Fi) |
| **I2C `SDA`** | `GPIO 21` | `GPIO 8` | `GPIO 8` | `3.3V` bus; verify combined pull-up resistance |
| **I2C `SCL`** | `GPIO 22` | `GPIO 9` | `GPIO 9` | `3.3V` bus; on C3 verify strapping state at boot |
| **Relay: `WATER_PUMP`** | `GPIO 25` | `GPIO 10` | `GPIO 5` | Requires external `10kΩ` pull to hardware safe-OFF level |
| **Relay: `EXHAUST_FAN`** | `GPIO 26` | `GPIO 11` | `GPIO 6` | Requires external `10kΩ` pull to hardware safe-OFF level |
| **Relay: `GROW_LIGHT`** | `GPIO 27` | `GPIO 12` | `GPIO 7` | Requires external `10kΩ` pull to hardware safe-OFF level |

---

## 3. Electrical Safety, Isolation, Suppression & Fuse Selection

1. **Relay-Coil Flyback vs. External Motor/Load Suppression:**
   - **Relay-coil flyback protection** (usually onboard the relay PCB across the 5V coil) protects only the relay driver transistor/optocoupler.
   - **External load/motor suppression** (placed across the 12V pump/fan terminals) protects the relay contacts and 12V rail from inductive kickback. Component selection (e.g. Schottky/ultrafast flyback diode, TVS diode, or RC snubber) **must** be determined from confirmed motor voltage, steady-state current, startup/stall current, and whether the load contains internal electronics (e.g. brushless fan controller). Do **not** assume a `1N4007` is sufficient.
2. **Fuse Selection Guidance:**
   - Do **not** apply a universal multiplier rule. Select fuse current rating and **time-current characteristic** (e.g. time-delay/slow-blow for high-inrush DC motors vs. fast-acting for LED loads) using:
     1. Confirmed motor startup/stall current and duration,
     2. Steady-state operating current,
     3. Wire gauge and PCB trace ampacity (the fuse must open before wiring overheats), and
     4. Power supply overcurrent behavior.
3. **Conditional `JD-VCC` Isolation:**
   - Optical isolation on `JD-VCC` relay boards is **conditional on inspecting the actual PCB schematic/traces** and wiring two genuinely separate power/ground domains (`VCC`–`JD-VCC` jumper removed, no shared ground between ESP32 and 5V coil supply). Do not claim isolation until verified on the physical module.
4. **3.3V Logic & Safe-OFF Hardware Pulls:**
   - Verify whether the relay board triggers reliably at `3.3V` and turns cleanly `OFF` (many 5V active-LOW boards fail to turn `OFF` at `3.3V` without a transistor/MOSFET buffer). Add external `10kΩ` pull-up (active-LOW) or pull-down (active-HIGH) resistors on relay GPIOs so relays remain `OFF` during reset, brownout, and flashing.
5. **No Mains Voltage:** Only low-voltage **12V DC** loads are permitted.
