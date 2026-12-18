#ifdef ARDUINO

#include <Arduino.h>
#include <WiFi.h>
#include <esp_idf_version.h>
#include <esp_task_wdt.h>
#include <freertos/FreeRTOS.h>
#include <freertos/queue.h>
#include <mqtt_client.h>
#include <time.h>

#include "ca_cert.h"
#include "esp32_hal.hpp"
#include "mqtt_queue.hpp"
#include "protocol.hpp"
#include "safety_fsm.hpp"
#include "secrets.h"

#if AGRISENSE_HARDWARE_CONFIRMED != 1
#error "Hardware config not confirmed! Copy config.example.h -> secrets.h, verify pins/polarity, and set AGRISENSE_HARDWARE_CONFIRMED to 1."
#endif

using namespace agrisense;

namespace {

constexpr size_t CMD_QUEUE_DEPTH = 8;
constexpr size_t CMD_PAYLOAD_BUF_LEN = 1025;

struct RawCommandMsg {
  char payload[CMD_PAYLOAD_BUF_LEN];
};

Esp32ActuatorOutput gActuators(
    PIN_RELAY_PUMP, PIN_RELAY_FAN, PIN_RELAY_LIGHT, RELAY_ACTIVE_LOW == 1);

SafetyFsm gSafety(
    gActuators,
    SafetyConfig{
        HARD_LOCAL_PUMP_CAP_MS,
        OFFLINE_PUMP_GRACE_MS,
        SENSOR_STALE_TIMEOUT_MS,
        PUMP_TIMEOUT_COOLDOWN_MS,
    });

Esp32SensorReader gSensors(
    PIN_SOIL_ADC, PIN_I2C_SDA, PIN_I2C_SCL, CalibrationConfig{SOIL_DRY_ADC, SOIL_WET_ADC});

esp_mqtt_client_handle_t gMqttClient = nullptr;
QueueHandle_t gCmdQueue = nullptr;
portMUX_TYPE gStatsMux = portMUX_INITIALIZER_UNLOCKED;

volatile bool gMqttConnected = false;
volatile bool gMqttStarted = false;
volatile uint32_t gQueueOverflowCount = 0;
volatile uint32_t gOversizedCmdCount = 0;
Qos1OutboxTracker gOutbox;
MqttFragmentReassembler gReassembler;

String gTelemetryTopic;
String gStatusTopic;
String gCommandsTopic;
String gAcksTopic;
String gLwtPayload;

uint32_t gLastTelemetryMs = 0;
uint32_t gLastWifiAttemptMs = 0;
uint32_t gWifiBackoffMs = 2000;
uint32_t gMsgCounter = 0;
uint32_t gLastReportedOverflows = 0;

bool isTimeSynced() {
  return time(nullptr) >= 1700000000L;
}

String currentIsoUtc() {
  if (!isTimeSynced()) {
    return "1970-01-01T00:00:00.000Z";
  }
  time_t nowEpoch = time(nullptr);
  struct tm timeinfo;
  gmtime_r(&nowEpoch, &timeinfo);
  char buf[32];
  strftime(buf, sizeof(buf), "%Y-%m-%dT%H:%M:%S.000Z", &timeinfo);
  return String(buf);
}

void publishQos1(const String& topic, const char* payload, int retain) {
  if (!gMqttClient || !gMqttConnected) {
    portENTER_CRITICAL(&gStatsMux);
    gOutbox.onPublished(-1);
    portEXIT_CRITICAL(&gStatsMux);
    Serial.printf("[MQTT] Publish skipped (disconnected): topic=%s\n", topic.c_str());
    return;
  }

  int msgId = esp_mqtt_client_publish(gMqttClient, topic.c_str(), payload, 0, 1, retain);
  portENTER_CRITICAL(&gStatsMux);
  bool ok = gOutbox.onPublished(msgId);
  portEXIT_CRITICAL(&gStatsMux);
  if (!ok) {
    Serial.printf("[MQTT] QoS 1 publish failed (msgId=%d) on %s\n", msgId, topic.c_str());
  }
}

// Runs on esp-mqtt FreeRTOS task: MUST NOT block or touch SafetyFsm/GPIOs directly.
void mqttEventHandler(void* /*handlerArgs*/, esp_event_base_t /*base*/, int32_t eventId, void* eventData) {
  auto* event = static_cast<esp_mqtt_event_handle_t>(eventData);

  switch (static_cast<esp_mqtt_event_id_t>(eventId)) {
    case MQTT_EVENT_CONNECTED: {
      gMqttConnected = true;
      esp_mqtt_client_subscribe(gMqttClient, gCommandsTopic.c_str(), 1);
      String onlinePayload = String("{\"deviceId\":\"") + AGRISENSE_DEVICE_ID +
                             "\",\"status\":\"online\",\"timestamp\":\"" +
                             currentIsoUtc() + "\"}";
      int msgId = esp_mqtt_client_publish(
          gMqttClient, gStatusTopic.c_str(), onlinePayload.c_str(), 0, 1, 1);
      portENTER_CRITICAL(&gStatsMux);
      gOutbox.onPublished(msgId);
      portEXIT_CRITICAL(&gStatsMux);
      Serial.println("[MQTT] Connected (TLS) & subscribed to commands (QoS 1).");
      break;
    }

    case MQTT_EVENT_DISCONNECTED: {
      gMqttConnected = false;
      gReassembler.reset();
      portENTER_CRITICAL(&gStatsMux);
      gOutbox.onDisconnected();
      portEXIT_CRITICAL(&gStatsMux);
      Serial.println("[MQTT] Disconnected; esp-mqtt will retry.");
      break;
    }

    case MQTT_EVENT_PUBLISHED: {
      portENTER_CRITICAL(&gStatsMux);
      gOutbox.onPubAck(event->msg_id);
      portEXIT_CRITICAL(&gStatsMux);
      break;
    }

    case MQTT_EVENT_DATA: {
      if (event->data_len <= 0 || event->total_data_len <= 0) break;

      std::string chunkTopic =
          (event->topic != nullptr && event->topic_len > 0)
              ? std::string(event->topic, static_cast<size_t>(event->topic_len))
              : std::string();
      std::string completePayload;
      FragmentStatus st = gReassembler.feed(
          gCommandsTopic.c_str(),
          chunkTopic,
          static_cast<size_t>(event->current_data_offset),
          static_cast<size_t>(event->total_data_len),
          event->data,
          static_cast<size_t>(event->data_len),
          completePayload);

      if (st == FragmentStatus::REJECTED_OVERSIZED || st == FragmentStatus::ABORTED) {
        gOversizedCmdCount++;
        break;
      }
      if (st != FragmentStatus::COMPLETE) {
        break;
      }

      RawCommandMsg msg{};
      memcpy(msg.payload, completePayload.data(), completePayload.size());
      msg.payload[completePayload.size()] = '\0';

      if (xQueueSend(gCmdQueue, &msg, 0) != pdTRUE) {
        gQueueOverflowCount++;
      }
      break;
    }

    case MQTT_EVENT_ERROR: {
      Serial.println("[MQTT] Transport/TLS error event.");
      break;
    }

    default:
      break;
  }
}

void processQueuedCommands(uint32_t now) {
  if (gQueueOverflowCount > gLastReportedOverflows) {
    gLastReportedOverflows = gQueueOverflowCount;
    Serial.printf("[CMD] WARNING: Command queue overflow count=%lu (fail-safe drop)\n",
                  static_cast<unsigned long>(gLastReportedOverflows));
  }

  RawCommandMsg msg{};
  while (xQueueReceive(gCmdQueue, &msg, 0) == pdTRUE) {
    std::string raw(msg.payload);
    ParsedCommand cmd = parseAndValidateCommand(raw, AGRISENSE_DEVICE_ID);
    if (!cmd.valid) {
      Serial.printf("[CMD] Rejected invalid command: %s\n", cmd.error.c_str());
      continue;
    }

    CommandApplyResult res = gSafety.applyCommand(cmd, now);

    AckPayload ack;
    ack.schemaVersion = 1;
    ack.commandId = cmd.commandId;
    ack.deviceId = AGRISENSE_DEVICE_ID;
    ack.actuator = cmd.actuator;
    ack.reportedState = gSafety.getState(cmd.actuator);
    ack.acknowledgedAt = currentIsoUtc().c_str();
    ack.success = res.accepted;
    ack.error = res.accepted ? "" : res.reason;

    std::string ackJson = serializeAckJson(ack);
    publishQos1(gAcksTopic, ackJson.c_str(), 0);
  }
}

void ensureConnectivity(uint32_t now) {
  if (!gSafety.allowNetworkConnect()) return;

  if (WiFi.status() != WL_CONNECTED) {
    gSafety.onNetworkDisconnected(now);
    if (static_cast<uint32_t>(now - gLastWifiAttemptMs) >= gWifiBackoffMs) {
      gLastWifiAttemptMs = now;
      Serial.println("[WiFi] Reconnecting...");
      WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
      gWifiBackoffMs = min(gWifiBackoffMs * 2, 30000UL);
    }
    return;
  }

  gWifiBackoffMs = 2000;

  if (!gMqttStarted && gMqttClient != nullptr) {
    esp_mqtt_client_start(gMqttClient);
    gMqttStarted = true;
  }

  if (gMqttConnected) {
    gSafety.onNetworkConnected(now);
  } else {
    gSafety.onNetworkDisconnected(now);
  }
}

void publishTelemetry(uint32_t now) {
  SensorReadingInput reading = gSensors.readSensors();
  gSafety.onSensorReading(reading, now);

  if (!reading.valid) {
    Serial.println("[SENS] Sensor fault detected; actuators forced OFF, skipping telemetry.");
    return;
  }

  if (!gMqttConnected || !isTimeSynced()) return;

  gMsgCounter++;
  String msgId = String(AGRISENSE_DEVICE_ID) + "-" + String(now) + "-" + String(gMsgCounter);
  String json = "{";
  json += "\"schemaVersion\":1,";
  json += "\"deviceId\":\"" + String(AGRISENSE_DEVICE_ID) + "\",";
  json += "\"messageId\":\"" + msgId + "\",";
  json += "\"recordedAt\":\"" + currentIsoUtc() + "\",";
  json += "\"sensors\":{";
  json += "\"soilMoisture\":" + String(reading.soilMoisture, 2) + ",";
  json += "\"temperature\":" + String(reading.temperature, 2) + ",";
  json += "\"humidity\":" + String(reading.humidity, 2) + ",";
  json += "\"lightIntensity\":" + String(static_cast<long>(reading.lightIntensity));
  json += "}}";

  publishQos1(gTelemetryTopic, json.c_str(), 0);
}

}  // namespace

void setup() {
  Serial.begin(115200);

  // 1. Safe-OFF relays BEFORE networking
  gActuators.initSafeOff();
  gSafety.safetyInit(millis());

  // 2. Bounded FreeRTOS queue for incoming commands
  gCmdQueue = xQueueCreate(CMD_QUEUE_DEPTH, sizeof(RawCommandMsg));

  // 3. Enable 10s hardware watchdog (ESP-IDF 4.x / 5.x)
#if ESP_IDF_VERSION >= ESP_IDF_VERSION_VAL(5, 0, 0)
  esp_task_wdt_config_t wdtCfg = {
      .timeout_ms = 10000,
      .idle_core_mask = 0,
      .trigger_panic = true,
  };
  if (esp_task_wdt_init(&wdtCfg) == ESP_ERR_INVALID_STATE) {
    esp_task_wdt_reconfigure(&wdtCfg);
  }
  esp_task_wdt_add(NULL);
#else
  esp_task_wdt_init(10, true);
  esp_task_wdt_add(NULL);
#endif

  // 4. Build MQTT topics & LWT
  String base = String("agrisense/devices/") + AGRISENSE_DEVICE_ID;
  gTelemetryTopic = base + "/telemetry";
  gStatusTopic = base + "/status";
  gCommandsTopic = base + "/commands";
  gAcksTopic = base + "/acks";
  gLwtPayload = String("{\"deviceId\":\"") + AGRISENSE_DEVICE_ID + "\",\"status\":\"offline\"}";

  if (!gSensors.begin()) {
    Serial.println("[SENS] Warning: I2C sensor initialization failed.");
  }

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  configTime(0, 0, "pool.ntp.org", "time.nist.gov");

  // 5. Configure Espressif esp-mqtt (TLS + QoS 1 + LWT)
  esp_mqtt_client_config_t mqttCfg = {};
  mqttCfg.broker.address.hostname = MQTT_BROKER_HOST;
  mqttCfg.broker.address.port = MQTT_BROKER_PORT;
  mqttCfg.broker.address.transport = MQTT_TRANSPORT_OVER_SSL;
  mqttCfg.broker.verification.certificate = AGRISENSE_CA_CERT;
  mqttCfg.credentials.client_id = AGRISENSE_DEVICE_ID;
  mqttCfg.credentials.username = AGRISENSE_DEVICE_ID;
  mqttCfg.credentials.authentication.password = MQTT_DEVICE_PASSWORD;
  mqttCfg.session.disable_clean_session = false;
  mqttCfg.session.last_will.topic = gStatusTopic.c_str();
  mqttCfg.session.last_will.msg = gLwtPayload.c_str();
  mqttCfg.session.last_will.qos = 1;
  mqttCfg.session.last_will.retain = 1;
  mqttCfg.buffer.size = 2048;
  mqttCfg.network.reconnect_timeout_ms = 5000;
  mqttCfg.task.stack_size = 6144;

  gMqttClient = esp_mqtt_client_init(&mqttCfg);
  esp_mqtt_client_register_event(gMqttClient, MQTT_EVENT_ANY, mqttEventHandler, nullptr);
}

void loop() {
  uint32_t now = millis();
  esp_task_wdt_reset();

  // Single-threaded safety checks and queued command processing
  gSafety.tick(now);
  ensureConnectivity(now);
  processQueuedCommands(now);

  if (static_cast<uint32_t>(now - gLastTelemetryMs) >= TELEMETRY_INTERVAL_MS) {
    gLastTelemetryMs = now;
    publishTelemetry(now);
  }
}

#endif  // ARDUINO
