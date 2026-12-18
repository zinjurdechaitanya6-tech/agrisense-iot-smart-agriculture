# M5 Hardware-Independent Software Test Plan

> **Status:** Planning Only (Hardware Dependency Gate remains **BLOCKED**).  
> **Scope:** Pure C++ logic tests runnable on the host via PlatformIO `native` environment (`Unity` test framework) without any ESP32 board, GPIO drivers, or relay polarity assumptions.

---

## 1. PlatformIO `native` Test Environment
- **Target:** `[env:native]` with `platform = native` and `test_framework = unity` in `firmware/esp32/platformio.ini` (no `esp32` board target required for host tests).
- **Hardware Abstraction:** Pure logic modules (`calibration`, `protocol`, `safety_fsm`) accept injected clock (`uint32_t nowMs`), synthetic sensor values, and a mock actuator sink (`ActuatorOutputInterface`) so zero Arduino/ESP-IDF GPIO headers (`Arduino.h`, `driver/gpio.h`) are linked in `native` tests.
- **Execution Command (when approved):** `pio test -e native`

---

## 2. Soil Moisture Calibration & Percentage Conversion Tests (Synthetic ADC)
- **Linear Mapping & Clamping:**
  - Given synthetic `dryAdc` (e.g., `3200`) and `wetAdc` (e.g., `1400`), verify `rawAdc = 3200 -> 0.0%`, `rawAdc = 1400 -> 100.0%`, and midpoint `2300 -> 50.0%`.
  - Values outside `[wetAdc, dryAdc]` clamp cleanly to `[0.0%, 100.0%]` when within plausible electrical bounds.
- **Invalid Calibration / Electrical Fault Detection:**
  - `dryAdc == wetAdc` (division by zero) returns calibration error without crashing.
  - Saturated rail readings (`rawAdc == 0` or `rawAdc >= 4095` on 12-bit synthetic input) flag `SENSOR_FAULT_OPEN_OR_SHORT` rather than reporting fake moisture.

---

## 3. MQTT Command JSON Validation & ACK Serialization Tests
- **Command Validation (v1 Contract):**
  - Accept valid `schemaVersion: 1`, matching `deviceId`, valid `actuator` (`WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`), and `desiredState` (`ON` / `OFF`).
  - Reject: wrong `schemaVersion`, mismatched `deviceId`, unknown `actuator`, invalid `desiredState`, missing `commandId`, or malformed JSON.
- **ACK Serialization (v1 Contract):**
  - Verify serialized ACK JSON contains exact fields: `schemaVersion`, `commandId`, `deviceId`, `actuator`, `reportedState`, `acknowledgedAt`, `success`, `error`.
  - Verify failed command execution serializes `success: false`, non-empty `error`, and retains prior `reportedState`.

---

## 4. Pump Hard-Runtime State-Machine Tests
- **Bounded Runtime:**
  - When `WATER_PUMP` turns `ON` with `cmd.maxDurationSec = 60` and `HARD_LOCAL_PUMP_CAP_SEC = 120`, verify cutoff triggers at `60s` (`60,000 ms`).
  - When `cmd.maxDurationSec = 300` exceeds `HARD_LOCAL_PUMP_CAP_SEC = 120`, verify local cap overrides and forces `WATER_PUMP` `OFF` at `120s`.
- **Millis Rollover Safety:**
  - Verify unsigned subtraction `(uint32_t)(nowMs - pumpOnStartedAtMs) >= maxDurationMs` remains accurate across 32-bit `millis()` wraparound (`0xFFFFFFFF -> 0x00000000`).

---

## 5. Wi-Fi / MQTT Disconnect Safety-State Tests
- **Grace Period & Cutoff:**
  - Simulate `WATER_PUMP = ON` followed by `onNetworkDisconnected(nowMs)`.
  - Before `OFFLINE_PUMP_GRACE_SEC` (e.g., `10s < 15s`), pump remains `ON`.
  - At/after `OFFLINE_PUMP_GRACE_SEC` (`15s`), state machine forces `WATER_PUMP` `OFF` and blocks new `ON` transitions until reconnection.
- **Reconnect Behavior:**
  - Verify reconnection does **not** automatically turn `WATER_PUMP` back `ON` without a fresh valid command.

---

## 6. Invalid Sensor & Stale-Reading Safety Tests
- **Invalid Sensor Values:**
  - Inject `NaN`, `-999.0f`, or out-of-bounds readings (`soilMoisture > 100` or `< 0`, `temperature < -20` or `> 80`); verify sensor fault flag is raised, telemetry payload is marked/rejected, and dependent actuators are forced `OFF`.
- **Stale Reading Detection:**
  - If `nowMs - lastValidSensorReadMs > SENSOR_STALE_TIMEOUT_MS`, verify safety FSM transitions to `FAULT_SAFE_OFF` and forces `WATER_PUMP` `OFF`.

---

## 7. Reset & Startup Safe-State Logic Tests (Using Mocks)
- **Boot Initialization Order:**
  - Using a mock `ActuatorOutputInterface` that records call sequence, verify `safetyInit()` commands all 3 logical actuators (`WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`) to `LOGICAL_OFF` **before** `networkConnect()` is permitted.
- **Post-Reset / Brownout Recovery:**
  - Simulate fresh state-machine instantiation after reset: all desired/reported states start `LOGICAL_OFF`, no persisted "ON" state is auto-resumed, and `pumpOnStartedAtMs` is cleared.
