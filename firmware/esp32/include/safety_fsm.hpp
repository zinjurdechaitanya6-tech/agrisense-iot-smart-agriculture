#pragma once

#include "protocol.hpp"
#include <array>
#include <cstdint>
#include <string>

namespace agrisense {

class ActuatorOutputInterface {
 public:
  virtual ~ActuatorOutputInterface() = default;
  virtual void setLogicalState(ActuatorId actuator, LogicalState state) = 0;
};

struct SafetyConfig {
  uint32_t hardLocalPumpCapMs = 120000;
  uint32_t offlinePumpGraceMs = 15000;
  uint32_t sensorStaleTimeoutMs = 60000;
  uint32_t pumpCooldownAfterTimeoutMs = 300000;
};

struct SensorReadingInput {
  bool valid = false;
  float soilMoisture = 0.0f;
  float temperature = 0.0f;
  float humidity = 0.0f;
  float lightIntensity = 0.0f;
};

struct CommandApplyResult {
  bool accepted = false;
  LogicalState resultingState = LogicalState::OFF;
  std::string reason;
};

class SafetyFsm {
 public:
  SafetyFsm(ActuatorOutputInterface& output, const SafetyConfig& cfg);

  void safetyInit(uint32_t nowMs);
  bool allowNetworkConnect() const;

  void onNetworkConnected(uint32_t nowMs);
  void onNetworkDisconnected(uint32_t nowMs);

  void onSensorReading(const SensorReadingInput& reading, uint32_t nowMs);
  CommandApplyResult applyCommand(const ParsedCommand& cmd, uint32_t nowMs);
  void tick(uint32_t nowMs);

  LogicalState getState(ActuatorId actuator) const;
  bool hasSensorFault() const;
  bool isSensorStale() const;
  bool isNetworkConnected() const;

 private:
  void forceAllOff();
  void setActuator(ActuatorId actuator, LogicalState state);
  bool isDuplicateCommandId(const std::string& commandId) const;
  void recordCommandId(const std::string& commandId);

  ActuatorOutputInterface& output_;
  SafetyConfig cfg_;

  bool initialized_ = false;
  bool networkConnected_ = false;
  uint32_t disconnectedAtMs_ = 0;

  bool hasReceivedSensor_ = false;
  bool sensorFault_ = false;
  bool sensorStale_ = false;
  uint32_t lastValidSensorMs_ = 0;

  LogicalState pumpState_ = LogicalState::OFF;
  LogicalState fanState_ = LogicalState::OFF;
  LogicalState lightState_ = LogicalState::OFF;

  uint32_t pumpOnStartedAtMs_ = 0;
  uint32_t activePumpLimitMs_ = 0;
  std::array<std::string, 8> recentCommandIds_{};
  size_t recentCmdIdx_ = 0;
  bool inPumpTimeoutCooldown_ = false;
  uint32_t pumpCooldownStartedAtMs_ = 0;
};

}  // namespace agrisense
