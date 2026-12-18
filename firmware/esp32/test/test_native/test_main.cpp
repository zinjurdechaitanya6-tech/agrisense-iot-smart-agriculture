#include <unity.h>
#include <cmath>
#include <limits>
#include <string>
#include <utility>
#include <vector>

#include "calibration.hpp"
#include "mqtt_queue.hpp"
#include "protocol.hpp"
#include "safety_fsm.hpp"

using namespace agrisense;

class MockActuatorOutput : public ActuatorOutputInterface {
 public:
  std::vector<std::pair<ActuatorId, LogicalState>> history;
  void setLogicalState(ActuatorId actuator, LogicalState state) override {
    history.emplace_back(actuator, state);
  }
  void clear() { history.clear(); }
};

// 1. Calibration tests (both ADC directions + faults)
void test_calibration_standard_direction_dry_gt_wet() {
  CalibrationConfig cfg{3200, 1400};
  auto dry = convertAdcToMoisturePct(3200, cfg);
  auto wet = convertAdcToMoisturePct(1400, cfg);
  auto mid = convertAdcToMoisturePct(2300, cfg);
  auto clamped = convertAdcToMoisturePct(3500, cfg);

  TEST_ASSERT_TRUE(dry.valid && !dry.sensorFault);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, dry.moisturePct);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 100.0f, wet.moisturePct);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 50.0f, mid.moisturePct);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, clamped.moisturePct);
}

void test_calibration_inverted_direction_dry_lt_wet() {
  CalibrationConfig cfg{800, 2800};
  auto dry = convertAdcToMoisturePct(800, cfg);
  auto wet = convertAdcToMoisturePct(2800, cfg);
  auto mid = convertAdcToMoisturePct(1800, cfg);

  TEST_ASSERT_TRUE(dry.valid && wet.valid && mid.valid);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 0.0f, dry.moisturePct);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 100.0f, wet.moisturePct);
  TEST_ASSERT_FLOAT_WITHIN(0.01f, 50.0f, mid.moisturePct);
}

void test_calibration_faults_zero_span_and_rail_saturation() {
  CalibrationConfig badCfg{2000, 2000};
  auto divZero = convertAdcToMoisturePct(2000, badCfg);
  TEST_ASSERT_FALSE(divZero.valid);
  TEST_ASSERT_TRUE(divZero.sensorFault);

  CalibrationConfig cfg{3200, 1400};
  auto shortGnd = convertAdcToMoisturePct(0, cfg);
  auto shortVcc = convertAdcToMoisturePct(4095, cfg);
  TEST_ASSERT_FALSE(shortGnd.valid);
  TEST_ASSERT_TRUE(shortGnd.sensorFault);
  TEST_ASSERT_FALSE(shortVcc.valid);
  TEST_ASSERT_TRUE(shortVcc.sensorFault);
}

// 2. Protocol command validation & ACK serialization
void test_protocol_valid_command_and_ack_serialization() {
  const std::string json =
      R"({"schemaVersion":1,"commandId":"cmd-1","deviceId":"esp32-greenhouse-01","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":90})";
  auto cmd = parseAndValidateCommand(json, "esp32-greenhouse-01");
  TEST_ASSERT_TRUE(cmd.valid);
  TEST_ASSERT_EQUAL_INT(1, cmd.schemaVersion);
  TEST_ASSERT_EQUAL_STRING("cmd-1", cmd.commandId.c_str());
  TEST_ASSERT_TRUE(cmd.actuator == ActuatorId::WATER_PUMP);
  TEST_ASSERT_TRUE(cmd.desiredState == LogicalState::ON);
  TEST_ASSERT_EQUAL_INT(90, cmd.maxDurationSec);

  AckPayload okAck{1, "cmd-1", "esp32-greenhouse-01", ActuatorId::WATER_PUMP,
                   LogicalState::ON, "2026-12-17T10:00:00.000Z", true, ""};
  auto okJson = serializeAckJson(okAck);
  TEST_ASSERT_TRUE(okJson.find("\"success\":true") != std::string::npos);
  TEST_ASSERT_TRUE(okJson.find("\"error\":null") != std::string::npos);

  AckPayload failAck{1, "cmd-1", "esp32-greenhouse-01", ActuatorId::WATER_PUMP,
                     LogicalState::OFF, "2026-12-17T10:00:00.000Z", false, "Relay fault"};
  auto failJson = serializeAckJson(failAck);
  TEST_ASSERT_TRUE(failJson.find("\"success\":false") != std::string::npos);
  TEST_ASSERT_TRUE(failJson.find("\"error\":\"Relay fault\"") != std::string::npos);
}

void test_protocol_rejects_invalid_durations_actuators_and_states() {
  const std::string zeroDur =
      R"({"schemaVersion":1,"commandId":"c1","deviceId":"esp32-01","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":0})";
  const std::string negDur =
      R"({"schemaVersion":1,"commandId":"c2","deviceId":"esp32-01","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":-10})";
  const std::string excessDur =
      R"({"schemaVersion":1,"commandId":"c3","deviceId":"esp32-01","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":999})";
  const std::string badAct =
      R"({"schemaVersion":1,"commandId":"c4","deviceId":"esp32-01","actuator":"HEATER","desiredState":"ON"})";
  const std::string badState =
      R"({"schemaVersion":1,"commandId":"c5","deviceId":"esp32-01","actuator":"EXHAUST_FAN","desiredState":"HALF"})";

  TEST_ASSERT_FALSE(parseAndValidateCommand(zeroDur, "esp32-01").valid);
  TEST_ASSERT_FALSE(parseAndValidateCommand(negDur, "esp32-01").valid);
  TEST_ASSERT_FALSE(parseAndValidateCommand(excessDur, "esp32-01", 600).valid);
  TEST_ASSERT_FALSE(parseAndValidateCommand(badAct, "esp32-01").valid);
  TEST_ASSERT_FALSE(parseAndValidateCommand(badState, "esp32-01").valid);
}

// 3. Startup & reset safe-state + mocks
void test_safety_init_sets_all_off_before_network() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{});

  TEST_ASSERT_FALSE(fsm.allowNetworkConnect());
  fsm.safetyInit(100);
  TEST_ASSERT_TRUE(fsm.allowNetworkConnect());
  TEST_ASSERT_EQUAL_INT(3, static_cast<int>(mock.history.size()));
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::EXHAUST_FAN) == LogicalState::OFF);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::GROW_LIGHT) == LogicalState::OFF);
}

// 4. Hard-runtime cap & millis() rollover-safe elapsed time
void test_pump_hard_runtime_cap_and_millis_rollover() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{120000, 15000, 60000});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(10);

  // Start near 32-bit uint32_t rollover: 0xFFFFD8F0 (~10s before wrap)
  const uint32_t startMs = 0xFFFFD8F0u;
  auto cmd = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"c-roll","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":300})",
      "d1");
  auto res = fsm.applyCommand(cmd, startMs);
  TEST_ASSERT_TRUE(res.accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);

  // 60s later (wrapped past 0): still ON (< 120s hard cap)
  fsm.tick(startMs + 60000u);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);

  // 120s later (wrapped past 0): capped at 120s even though cmd requested 300s!
  fsm.tick(startMs + 120000u);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
}

// 5. Disconnect safety & no auto-resume on reconnect
void test_disconnect_cutoff_and_no_auto_resume_on_reconnect() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{120000, 15000, 60000});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);

  auto cmd = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"c-disc","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":60})",
      "d1");
  TEST_ASSERT_TRUE(fsm.applyCommand(cmd, 1000).accepted);

  fsm.onNetworkDisconnected(2000);
  fsm.tick(16999);  // 14.999s -> still within 15s grace
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);

  fsm.tick(17000);  // 15.000s -> forced OFF
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);

  // Reconnect must NEVER auto-resume pump
  fsm.onNetworkConnected(20000);
  fsm.tick(21000);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
}

// 6. Invalid sensor & stale reading override pending pump ON requests
void test_invalid_sensor_and_stale_reading_block_pump_on() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{120000, 15000, 60000});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);

  // NaN sensor reading -> fault + blocks pump ON
  SensorReadingInput bad{true, std::numeric_limits<float>::quiet_NaN(), 25.0f, 60.0f, 5000.0f};
  fsm.onSensorReading(bad, 1000);
  TEST_ASSERT_TRUE(fsm.hasSensorFault());

  auto pumpOn = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"c-nan","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON"})",
      "d1");
  auto blocked = fsm.applyCommand(pumpOn, 1500);
  TEST_ASSERT_FALSE(blocked.accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);

  // Recover with valid sensor, then go stale (> 60s)
  SensorReadingInput good{true, 30.0f, 25.0f, 60.0f, 5000.0f};
  fsm.onSensorReading(good, 2000);
  TEST_ASSERT_FALSE(fsm.hasSensorFault());

  fsm.tick(62001);
  TEST_ASSERT_TRUE(fsm.isSensorStale());
  auto blockedStale = fsm.applyCommand(pumpOn, 62002);
  TEST_ASSERT_FALSE(blockedStale.accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
}

void test_protocol_oversized_json_and_ack_escaping() {
  std::string huge(1200, 'a');
  std::string oversized =
      R"({"schemaVersion":1,"commandId":")" + huge +
      R"(","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON"})";
  auto res = parseAndValidateCommand(oversized, "d1");
  TEST_ASSERT_FALSE(res.valid);

  AckPayload escapedAck{1, "cmd-esc", "d1", ActuatorId::WATER_PUMP,
                        LogicalState::OFF, "2026-12-17T10:00:00.000Z", false,
                        "Line1\n\"quoted\"\t\\slash"};
  auto json = serializeAckJson(escapedAck);
  TEST_ASSERT_TRUE(json.find("\\n") != std::string::npos);
  TEST_ASSERT_TRUE(json.find("\\\"quoted\\\"") != std::string::npos);
  TEST_ASSERT_TRUE(json.find("\\t") != std::string::npos);
  TEST_ASSERT_TRUE(json.find("\\\\slash") != std::string::npos);
}

void test_duplicate_command_id_does_not_extend_pump_runtime() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{120000, 15000, 60000});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);

  auto cmd = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"cmd-dup","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":120})",
      "d1");
  TEST_ASSERT_TRUE(fsm.applyCommand(cmd, 1000).accepted);

  // Duplicate QoS 1 delivery at t = 110s must NOT reset pumpOnStartedAtMs_
  fsm.applyCommand(cmd, 110000);
  fsm.tick(121000);  // 120s from original start (1000 + 120000) -> forced OFF
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
}

void test_pump_off_then_new_on_works_and_timeout_blocks_immediate_on() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{10000, 15000, 60000, 30000});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);

  // Normal ON -> OFF -> legitimate new ON
  auto on1 = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"cmd-1","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":10})",
      "d1");
  auto off1 = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"cmd-2","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"OFF"})",
      "d1");
  auto on2 = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"cmd-3","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":10})",
      "d1");

  TEST_ASSERT_TRUE(fsm.applyCommand(on1, 1000).accepted);
  TEST_ASSERT_TRUE(fsm.applyCommand(off1, 3000).accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
  TEST_ASSERT_TRUE(fsm.applyCommand(on2, 4000).accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);

  // Hit hard-runtime timeout at t = 14000 (4000 + 10000)
  fsm.tick(14000);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);

  // Immediate new ON command at t = 15000 must be BLOCKED by 30s cooldown
  auto onBypass = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"cmd-4","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON","maxDurationSec":10})",
      "d1");
  auto blocked = fsm.applyCommand(onBypass, 15000);
  TEST_ASSERT_FALSE(blocked.accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);

  // After cooldown expires (14000 + 30000 = 44000), legitimate new ON succeeds
  auto allowed = fsm.applyCommand(onBypass, 44000);
  TEST_ASSERT_TRUE(allowed.accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);
}

void test_bounded_queue_overflow_and_oversized_rejection() {
  BoundedCommandQueue<2> q;
  TEST_ASSERT_TRUE(q.push("{\"id\":1}") == QueuePushResult::OK);
  TEST_ASSERT_TRUE(q.push("{\"id\":2}") == QueuePushResult::OK);
  TEST_ASSERT_TRUE(q.push("{\"id\":3}") == QueuePushResult::QUEUE_FULL);
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(q.overflowCount()));

  std::string huge(1100, 'x');
  TEST_ASSERT_TRUE(q.push(huge) == QueuePushResult::OVERSIZED);
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(q.rejectedOversizedCount()));

  std::string out;
  TEST_ASSERT_TRUE(q.pop(out));
  TEST_ASSERT_EQUAL_STRING("{\"id\":1}", out.c_str());
  TEST_ASSERT_TRUE(q.pop(out));
  TEST_ASSERT_EQUAL_STRING("{\"id\":2}", out.c_str());
  TEST_ASSERT_FALSE(q.pop(out));
}

void test_qos1_outbox_puback_publish_failure_and_pending_disconnect() {
  Qos1OutboxTracker outbox;
  TEST_ASSERT_FALSE(outbox.onPublished(-1));
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(outbox.publishFailureCount()));
  TEST_ASSERT_EQUAL_INT(0, static_cast<int>(outbox.pendingCount()));

  TEST_ASSERT_TRUE(outbox.onPublished(101));
  TEST_ASSERT_TRUE(outbox.onPublished(102));
  TEST_ASSERT_EQUAL_INT(2, static_cast<int>(outbox.pendingCount()));

  TEST_ASSERT_TRUE(outbox.onPubAck(101));
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(outbox.pendingCount()));
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(outbox.pubAckCount()));

  // Disconnect preserves pending unacked message count for diagnostics/outbox retry
  outbox.onDisconnected();
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(outbox.pendingCount()));
  TEST_ASSERT_TRUE(outbox.onPubAck(102));
  TEST_ASSERT_EQUAL_INT(0, static_cast<int>(outbox.pendingCount()));
}

void test_duplicate_fan_command_does_not_reexecute_actuator() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);
  mock.clear();

  auto fanOn = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"fan-dup-1","deviceId":"d1","actuator":"EXHAUST_FAN","desiredState":"ON"})",
      "d1");
  TEST_ASSERT_TRUE(fsm.applyCommand(fanOn, 500).accepted);
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(mock.history.size()));

  // Duplicate QoS 1 delivery must NOT invoke setLogicalState again
  auto dupRes = fsm.applyCommand(fanOn, 600);
  TEST_ASSERT_TRUE(dupRes.accepted);
  TEST_ASSERT_EQUAL_INT(1, static_cast<int>(mock.history.size()));
}

void test_fragment_reassembler_multi_chunk_and_safety_rejections() {
  MqttFragmentReassembler reasm;
  const std::string topic = "agrisense/devices/d1/commands";
  const std::string full =
      R"({"schemaVersion":1,"commandId":"frag-1","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON"})";
  std::string out;

  // 2-fragment valid assembly (second chunk has empty topic, just like esp-mqtt)
  size_t split = 40;
  TEST_ASSERT_TRUE(
      reasm.feed(topic, topic, 0, full.size(), full.data(), split, out) ==
      FragmentStatus::IN_PROGRESS);
  TEST_ASSERT_TRUE(reasm.isAssembling());
  TEST_ASSERT_TRUE(
      reasm.feed(topic, "", split, full.size(), full.data() + split, full.size() - split, out) ==
      FragmentStatus::COMPLETE);
  TEST_ASSERT_FALSE(reasm.isAssembling());
  TEST_ASSERT_EQUAL_STRING(full.c_str(), out.c_str());

  // Oversized (> 1024) rejected cleanly
  std::string huge(1025, 'a');
  TEST_ASSERT_TRUE(
      reasm.feed(topic, topic, 0, huge.size(), huge.data(), huge.size(), out) ==
      FragmentStatus::REJECTED_OVERSIZED);

  // Bad offset aborts incomplete assembly
  TEST_ASSERT_TRUE(
      reasm.feed(topic, topic, 0, full.size(), full.data(), 10, out) ==
      FragmentStatus::IN_PROGRESS);
  TEST_ASSERT_TRUE(
      reasm.feed(topic, "", 99, full.size(), full.data(), 10, out) ==
      FragmentStatus::ABORTED);
  TEST_ASSERT_FALSE(reasm.isAssembling());
}

void test_reboot_safety_init_resets_all_actuators_to_off() {
  MockActuatorOutput mock;
  SafetyFsm fsm(mock, SafetyConfig{});
  fsm.safetyInit(0);
  fsm.onNetworkConnected(100);

  auto pumpOn = parseAndValidateCommand(
      R"({"schemaVersion":1,"commandId":"pre-boot-1","deviceId":"d1","actuator":"WATER_PUMP","desiredState":"ON"})",
      "d1");
  TEST_ASSERT_TRUE(fsm.applyCommand(pumpOn, 200).accepted);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::ON);

  // Simulated reboot calls safetyInit(0) -> forces OFF and clears state
  fsm.safetyInit(0);
  TEST_ASSERT_TRUE(fsm.getState(ActuatorId::WATER_PUMP) == LogicalState::OFF);
  TEST_ASSERT_FALSE(fsm.isNetworkConnected());
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_calibration_standard_direction_dry_gt_wet);
  RUN_TEST(test_calibration_inverted_direction_dry_lt_wet);
  RUN_TEST(test_calibration_faults_zero_span_and_rail_saturation);
  RUN_TEST(test_protocol_valid_command_and_ack_serialization);
  RUN_TEST(test_protocol_rejects_invalid_durations_actuators_and_states);
  RUN_TEST(test_safety_init_sets_all_off_before_network);
  RUN_TEST(test_pump_hard_runtime_cap_and_millis_rollover);
  RUN_TEST(test_disconnect_cutoff_and_no_auto_resume_on_reconnect);
  RUN_TEST(test_invalid_sensor_and_stale_reading_block_pump_on);
  RUN_TEST(test_protocol_oversized_json_and_ack_escaping);
  RUN_TEST(test_duplicate_command_id_does_not_extend_pump_runtime);
  RUN_TEST(test_pump_off_then_new_on_works_and_timeout_blocks_immediate_on);
  RUN_TEST(test_bounded_queue_overflow_and_oversized_rejection);
  RUN_TEST(test_qos1_outbox_puback_publish_failure_and_pending_disconnect);
  RUN_TEST(test_duplicate_fan_command_does_not_reexecute_actuator);
  RUN_TEST(test_fragment_reassembler_multi_chunk_and_safety_rejections);
  RUN_TEST(test_reboot_safety_init_resets_all_actuators_to_off);
  return UNITY_END();
}
