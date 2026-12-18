#include "safety_fsm.hpp"
#include <algorithm>
#include <cmath>

namespace agrisense {

SafetyFsm::SafetyFsm(ActuatorOutputInterface& output, const SafetyConfig& cfg)
    : output_(output), cfg_(cfg) {}

void SafetyFsm::safetyInit(uint32_t nowMs) {
  forceAllOff();
  initialized_ = true;
  networkConnected_ = false;
  disconnectedAtMs_ = nowMs;
  hasReceivedSensor_ = false;
  sensorFault_ = false;
  sensorStale_ = false;
  lastValidSensorMs_ = nowMs;
  pumpOnStartedAtMs_ = 0;
  activePumpLimitMs_ = cfg_.hardLocalPumpCapMs;
  for (auto& id : recentCommandIds_) id.clear();
  recentCmdIdx_ = 0;
  inPumpTimeoutCooldown_ = false;
  pumpCooldownStartedAtMs_ = 0;
}

bool SafetyFsm::allowNetworkConnect() const {
  return initialized_;
}

void SafetyFsm::onNetworkConnected(uint32_t nowMs) {
  (void)nowMs;
  // Reconnecting must NEVER automatically turn ON the pump.
  networkConnected_ = true;
}

void SafetyFsm::onNetworkDisconnected(uint32_t nowMs) {
  if (networkConnected_) {
    networkConnected_ = false;
    disconnectedAtMs_ = nowMs;
  }
}

void SafetyFsm::onSensorReading(const SensorReadingInput& reading, uint32_t nowMs) {
  const bool finite = std::isfinite(reading.soilMoisture) &&
                      std::isfinite(reading.temperature) &&
                      std::isfinite(reading.humidity) &&
                      std::isfinite(reading.lightIntensity);
  const bool inBounds = reading.soilMoisture >= 0.0f && reading.soilMoisture <= 100.0f &&
                        reading.temperature >= -20.0f && reading.temperature <= 80.0f &&
                        reading.humidity >= 0.0f && reading.humidity <= 100.0f &&
                        reading.lightIntensity >= 0.0f && reading.lightIntensity <= 150000.0f;

  if (!reading.valid || !finite || !inBounds) {
    sensorFault_ = true;
    forceAllOff();
    return;
  }

  hasReceivedSensor_ = true;
  sensorFault_ = false;
  sensorStale_ = false;
  lastValidSensorMs_ = nowMs;
}

CommandApplyResult SafetyFsm::applyCommand(const ParsedCommand& cmd, uint32_t nowMs) {
  if (!initialized_) {
    return {false, getState(cmd.actuator), "SafetyFsm not initialized"};
  }
  if (!cmd.valid || cmd.actuator == ActuatorId::UNKNOWN ||
      cmd.desiredState == LogicalState::UNKNOWN) {
    return {false, getState(cmd.actuator), "Invalid command"};
  }

  // Run tick first so expired runtime / stale / disconnect state is current
  tick(nowMs);

  // Duplicate QoS 1 commandId protection across ALL actuators (no double-execution, no timer reset)
  if (isDuplicateCommandId(cmd.commandId)) {
    return {true, getState(cmd.actuator), "Duplicate commandId ignored"};
  }

  if (cmd.desiredState == LogicalState::OFF) {
    recordCommandId(cmd.commandId);
    setActuator(cmd.actuator, LogicalState::OFF);
    return {true, LogicalState::OFF, ""};
  }

  // Turning ON: enforce safety interlocks
  if (sensorFault_ || sensorStale_) {
    return {false, getState(cmd.actuator), "Blocked: sensor fault or stale telemetry"};
  }

  if (cmd.actuator == ActuatorId::WATER_PUMP) {
    if (!networkConnected_ &&
        static_cast<uint32_t>(nowMs - disconnectedAtMs_) >= cfg_.offlinePumpGraceMs) {
      return {false, pumpState_, "Blocked: network disconnect grace exceeded"};
    }

    if (inPumpTimeoutCooldown_) {
      if (static_cast<uint32_t>(nowMs - pumpCooldownStartedAtMs_) <
          cfg_.pumpCooldownAfterTimeoutMs) {
        return {false, pumpState_, "Blocked: pump cooldown active after hard-runtime timeout"};
      }
      inPumpTimeoutCooldown_ = false;
    }

    uint32_t requestedMs = cfg_.hardLocalPumpCapMs;
    if (cmd.hasMaxDuration) {
      if (cmd.maxDurationSec <= 0) {
        return {false, pumpState_, "Rejected: non-positive maxDurationSec"};
      }
      requestedMs = static_cast<uint32_t>(cmd.maxDurationSec) * 1000u;
    }

    recordCommandId(cmd.commandId);
    activePumpLimitMs_ = std::min(requestedMs, cfg_.hardLocalPumpCapMs);
    pumpOnStartedAtMs_ = nowMs;
    setActuator(ActuatorId::WATER_PUMP, LogicalState::ON);
    return {true, LogicalState::ON, ""};
  }

  recordCommandId(cmd.commandId);
  setActuator(cmd.actuator, LogicalState::ON);
  return {true, LogicalState::ON, ""};
}

void SafetyFsm::tick(uint32_t nowMs) {
  if (!initialized_) return;

  if (hasReceivedSensor_ &&
      static_cast<uint32_t>(nowMs - lastValidSensorMs_) > cfg_.sensorStaleTimeoutMs) {
    sensorStale_ = true;
    if (pumpState_ == LogicalState::ON) {
      setActuator(ActuatorId::WATER_PUMP, LogicalState::OFF);
    }
  }

  if (!networkConnected_ && pumpState_ == LogicalState::ON &&
      static_cast<uint32_t>(nowMs - disconnectedAtMs_) >= cfg_.offlinePumpGraceMs) {
    setActuator(ActuatorId::WATER_PUMP, LogicalState::OFF);
  }

  if (pumpState_ == LogicalState::ON &&
      static_cast<uint32_t>(nowMs - pumpOnStartedAtMs_) >= activePumpLimitMs_) {
    setActuator(ActuatorId::WATER_PUMP, LogicalState::OFF);
    inPumpTimeoutCooldown_ = true;
    pumpCooldownStartedAtMs_ = nowMs;
  }
}

LogicalState SafetyFsm::getState(ActuatorId actuator) const {
  switch (actuator) {
    case ActuatorId::WATER_PUMP:
      return pumpState_;
    case ActuatorId::EXHAUST_FAN:
      return fanState_;
    case ActuatorId::GROW_LIGHT:
      return lightState_;
    default:
      return LogicalState::OFF;
  }
}

bool SafetyFsm::hasSensorFault() const {
  return sensorFault_;
}

bool SafetyFsm::isSensorStale() const {
  return sensorStale_;
}

bool SafetyFsm::isNetworkConnected() const {
  return networkConnected_;
}

void SafetyFsm::forceAllOff() {
  setActuator(ActuatorId::WATER_PUMP, LogicalState::OFF);
  setActuator(ActuatorId::EXHAUST_FAN, LogicalState::OFF);
  setActuator(ActuatorId::GROW_LIGHT, LogicalState::OFF);
}

void SafetyFsm::setActuator(ActuatorId actuator, LogicalState state) {
  switch (actuator) {
    case ActuatorId::WATER_PUMP:
      pumpState_ = state;
      break;
    case ActuatorId::EXHAUST_FAN:
      fanState_ = state;
      break;
    case ActuatorId::GROW_LIGHT:
      lightState_ = state;
      break;
    default:
      return;
  }
  output_.setLogicalState(actuator, state);
}

bool SafetyFsm::isDuplicateCommandId(const std::string& commandId) const {
  if (commandId.empty()) return false;
  for (const auto& id : recentCommandIds_) {
    if (id == commandId) return true;
  }
  return false;
}

void SafetyFsm::recordCommandId(const std::string& commandId) {
  if (commandId.empty()) return;
  recentCommandIds_[recentCmdIdx_] = commandId;
  recentCmdIdx_ = (recentCmdIdx_ + 1) % recentCommandIds_.size();
}

}  // namespace agrisense
