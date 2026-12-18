#pragma once

// =============================================================================
// AgriSense ESP32 Reference Configuration Template
// 1. Copy this file to include/secrets.h (gitignored).
// 2. Verify your board variant, relay polarity, and calibration values.
// 3. Set AGRISENSE_HARDWARE_CONFIRMED to 1 ONLY after verifying wiring & polarity.
// =============================================================================

#define AGRISENSE_HARDWARE_CONFIRMED 0

// Reference Board: ESP32 DevKit v1 (WROOM-32).
// Override pins below if using ESP32-S3 or ESP32-C3.
#define PIN_SOIL_ADC 34      // ADC1_CH6 (input-only, safe with Wi-Fi)
#define PIN_I2C_SDA 21       // SHT31 + BH1750 SDA
#define PIN_I2C_SCL 22       // SHT31 + BH1750 SCL
#define PIN_RELAY_PUMP 25    // WATER_PUMP
#define PIN_RELAY_FAN 26     // EXHAUST_FAN
#define PIN_RELAY_LIGHT 27   // GROW_LIGHT

// Relay Trigger Polarity:
// Set to 1 for active-LOW relay modules (energized when GPIO is LOW),
// or 0 for active-HIGH relay/MOSFET modules.
#define RELAY_ACTIVE_LOW 1

// Wi-Fi Credentials
#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"

// MQTT Broker (Mosquitto TLS port 8883 on your Mac/Server LAN IP)
#define MQTT_BROKER_HOST "192.168.1.100"
#define MQTT_BROKER_PORT 8883

// Device Identity (must match Mosquitto pwfile & backend registered deviceId)
#define AGRISENSE_DEVICE_ID "esp32-greenhouse-01"
#define MQTT_DEVICE_PASSWORD "YOUR_DEVICE_MQTT_PASSWORD"

// Soil Moisture Calibration (measure in air and in water before deployment)
#define SOIL_DRY_ADC 3200
#define SOIL_WET_ADC 1400

// Safety Timers (milliseconds)
#define TELEMETRY_INTERVAL_MS 10000UL
#define HARD_LOCAL_PUMP_CAP_MS 120000UL
#define OFFLINE_PUMP_GRACE_MS 15000UL
#define SENSOR_STALE_TIMEOUT_MS 60000UL
#define PUMP_TIMEOUT_COOLDOWN_MS 300000UL
