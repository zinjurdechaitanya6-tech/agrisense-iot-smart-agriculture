# Step 4 — Wiring, Safety & Hardware Commissioning

> [!IMPORTANT]
> Reference wiring only. No purchased hardware has been physically verified or tested. Keep `AGRISENSE_HARDWARE_CONFIRMED` disabled. Do not connect 12 V loads until the actual components, protection and wiring have been verified. Use only low-voltage DC loads. Mains wiring is outside this project.

## Reference connections

The classic ESP32 DevKit v1 (WROOM-32) uses the mapping in [config.example.h](../firmware/esp32/include/config.example.h). The [HAL](../firmware/esp32/src/esp32_hal.cpp) initializes the shared I2C bus and SHT31/BH1750 sensors. Keep the existing assignments.

| Component | Connection | Notes |
| --- | --- | --- |
| Capacitive soil sensor | VCC → 3V3, GND → GND, AO → GPIO34 | Verify 3.3 V operation and output within the ESP32 ADC input range. GPIO34 is input-only. |
| SHT31 | VCC → 3V3, GND → GND, SDA → GPIO21, SCL → GPIO22 | Address 0x44. Confirm breakout address configuration. |
| BH1750 | VCC → 3V3, GND → GND, SDA → GPIO21, SCL → GPIO22, ADDR → GND | Address 0x23. Verify the breakout's address strap before connecting. |
| Pump switching input | GPIO25 | Driver input only |
| Fan switching input | GPIO26 | Driver input only |
| Grow-light switching input | GPIO27 | Driver input only |

The SHT31 measures temperature and humidity and the BH1750 measures illuminance in lux. Both share SDA and SCL because their addresses differ. Check that bus pull-ups go to 3.3 V and that their combined resistance suits the bus. The project does not use DHT22 or LDR sensors.

## Power and switching

Use USB 5 V for the ESP32 and a separate regulated 12 V DC supply for loads. Never apply 5 V or 12 V to ESP32 GPIOs. Never power a load from a GPIO. Verify soil AO with a multimeter before connecting it to GPIO34, using a separately powered sensor with the ADC lead disconnected. Check dry and wet conditions and the sensor's maximum specified output.

### Relay contacts

COM is the common contact. NO is open with the coil de-energized. NC is closed with the coil de-energized. For a verified DC-rated relay, the reference load path is 12 V positive → appropriately sized fuse → COM, then NO → load positive, and load negative → supply negative. Leave NC disconnected. Verify terminal labels and DC inductive or inrush ratings for each load. NO alone does not guarantee the load stays off during controller startup.

### Non-isolated switching

A non-isolated relay driver generally needs a shared control ground with the ESP32. Follow the module datasheet for its supply voltage and ground terminals. A non-isolated N-channel MOSFET low-side stage connects fused 12 V positive to load positive, load negative to drain, and source to supply negative and ESP32 GND. Connect the GPIO only to a verified 3.3 V compatible driver input or suitable gate circuit. Verify on-resistance at 3.3 V gate drive, thermal limits and transient ratings. Threshold voltage alone does not establish suitability.

### Verified galvanic isolation

An optocoupler or removable JD-VCC jumper does not establish isolation by itself. Obtain the exact board schematic and verify the separation of input and coil supplies and grounds. Follow the manufacturer's isolated wiring instructions with an independent coil supply where required. Do not bridge isolated grounds. If the topology cannot be verified, do not wire it as isolated.

### Input polarity and startup

Active-LOW inputs energize on LOW and deactivate on HIGH. Active-HIGH inputs energize on HIGH and deactivate on LOW. Match the existing `RELAY_ACTIVE_LOW` setting to the verified module. Check that 3.3 V reliably turns the input both on and off and that the module cannot feed 5 V back into a GPIO.

For a compatible input, an external pull to the inactive level can hold the input off while the GPIO is high impedance. An active-LOW input typically uses a pull-up to 3V3 and an active-HIGH input a pull-down to GND. A 10 kΩ resistor is a reference starting point only. Verify the input circuit, pull strength and power sequencing with the actual module. Confirm OFF during power-up, reset and loss of logic power with loads disconnected.

### Protection and sizing

Obtain rated running and startup/stall currents for motors, and inrush for the light. Size the supply for simultaneous demand and startup behavior. Select DC-rated fuses and holders using wire ampacity, load current, time-current curves and supply fault capability. Size wire and connectors for current, length and voltage drop. Verify suppression for each inductive load with its manufacturer. A suitable diode across a compatible DC motor is normally reverse biased in operation, with cathode toward positive. Brushless fans may require a different suppression arrangement. Verify diode or TVS ratings and placement from the actual datasheets. Relay coil suppression does not protect the switched load.

## Wiring and commissioning sequence

1. Disconnect USB and all load supplies. Keep loads disconnected.
2. Identify each board's labeled pins and confirm its datasheet. Connect the reference sensors with power off.
3. Inspect polarity, continuity and absence of shorts. Measure sensor supply and AO with the ADC disconnected during initial sensor checks. Power off before attaching AO.
4. Verify switching module supply, input levels, polarity and isolation topology. Leave unknown terminals unconnected until documentation is available.
5. Inspect power domains and required ground connections. Install verified inactive-state pulls if appropriate.
6. With loads disconnected, power logic and any verified driver supply as required. Check each channel's ON/OFF behavior and OFF during reset and power sequencing. Keep the hardware confirmation flag disabled. If the existing firmware prevents switching in this state, use a separately approved bench method or defer the functional test.
7. Record results. Stop if any input, output or startup behavior is uncertain.
8. Only after component ratings, protection and wiring are verified, power everything off and have the load circuit reviewed before connection. Commission one load at a time under supervision. Confirm OFF behavior and pump time limiting using the project's approved test procedure. Stop on unexpected motion, heating, voltage drop or noise.

## Pre-power checklist

- [ ] Only low-voltage DC loads; supplies disconnected during wiring.
- [ ] Exact module pinouts and polarity verified.
- [ ] Sensor voltage and I2C pull-ups compatible with 3.3 V logic.
- [ ] Soil AO maximum verified before GPIO connection.
- [ ] SHT31 address 0x44 and BH1750 address 0x23 verified.
- [ ] Driver input levels, polarity and inactive state verified.
- [ ] Grounding or isolation verified against the actual module schematic.
- [ ] DC switching ratings, supply capacity, fuses, wire and suppression verified.
- [ ] No shorts; terminals secure; electronics protected from water.
- [ ] Load connection withheld until all applicable checks pass.

## Commissioning record

| Field | Result |
| --- | --- |
| Date / builder | |
| Board and sensor models / datasheets | |
| Soil AO dry / wet and maximum specified | |
| SHT31 / BH1750 addresses | |
| Driver model / input polarity | |
| Grounding / isolation evidence | |
| Load running and startup currents | |
| Supply, fuse, wire and suppression selections | |
| Unloaded switching / reset OFF result | |
| Load verification approval and test result | |
| Pump time-limit test result | |
| Outstanding issues | |

Record unperformed checks as pending. This document does not authorize connection of unverified loads.
