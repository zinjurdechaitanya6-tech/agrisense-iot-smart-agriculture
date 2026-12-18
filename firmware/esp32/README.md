# AgriSense ESP32 Firmware (`firmware/esp32`)

Hardware-ready PlatformIO C++17 firmware for AgriSense, supporting:
- **`[env:native]`**: Hardware-independent unit tests (`calibration`, `protocol`, `safety_fsm`, `mqtt_queue`) verified with `15/15` passing tests.
- **`[env:esp32dev]`**: Reference ESP32 DevKit v1 (`WROOM-32`) hardware runtime (Espressif `esp-mqtt` TLS `8883` with **QoS 1** publish/subscribe + LWT, bounded FreeRTOS command queue, `SHT31`, `BH1750`, capacitive soil ADC, `esp_task_wdt`, and local `SafetyFsm`).

> **Note:** Physical ESP32 hardware has **not** been tested yet. Follow [docs/11-esp32-installation-guide.md](../../docs/11-esp32-installation-guide.md) before wiring or flashing.
