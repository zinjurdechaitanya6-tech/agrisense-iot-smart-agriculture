#pragma once

#include <string>

namespace agrisense {

enum class ActuatorId { WATER_PUMP, EXHAUST_FAN, GROW_LIGHT, UNKNOWN };
enum class LogicalState { OFF, ON, UNKNOWN };

struct ParsedCommand {
  bool valid = false;
  int schemaVersion = 0;
  std::string commandId;
  std::string deviceId;
  ActuatorId actuator = ActuatorId::UNKNOWN;
  LogicalState desiredState = LogicalState::UNKNOWN;
  int maxDurationSec = 0;
  bool hasMaxDuration = false;
  std::string error;
};

struct AckPayload {
  int schemaVersion = 1;
  std::string commandId;
  std::string deviceId;
  ActuatorId actuator = ActuatorId::UNKNOWN;
  LogicalState reportedState = LogicalState::OFF;
  std::string acknowledgedAt;
  bool success = false;
  std::string error;
};

const char* actuatorToString(ActuatorId id);
ActuatorId stringToActuator(const std::string& s);
const char* logicalStateToString(LogicalState st);
LogicalState stringToLogicalState(const std::string& s);

ParsedCommand parseAndValidateCommand(
    const std::string& json,
    const std::string& expectedDeviceId,
    int maxAllowedPumpDurationSec = 600);

std::string serializeAckJson(const AckPayload& ack);

}  // namespace agrisense
