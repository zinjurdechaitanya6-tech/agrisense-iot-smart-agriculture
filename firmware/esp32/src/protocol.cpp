#include "protocol.hpp"
#include <cctype>
#include <cerrno>
#include <climits>
#include <cstdio>
#include <cstdlib>
#include <sstream>

namespace agrisense {

namespace {

constexpr size_t MAX_COMMAND_JSON_BYTES = 1024;

std::string trim(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) start++;
  size_t end = s.size();
  while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) end--;
  return s.substr(start, end - start);
}

bool extractRawField(const std::string& json, const std::string& key, std::string& outRaw) {
  const std::string needle = "\"" + key + "\"";
  size_t pos = json.find(needle);
  if (pos == std::string::npos) return false;
  pos = json.find(':', pos + needle.size());
  if (pos == std::string::npos) return false;
  pos++;
  while (pos < json.size() && std::isspace(static_cast<unsigned char>(json[pos]))) pos++;
  if (pos >= json.size()) return false;

  if (json[pos] == '"') {
    size_t end = pos + 1;
    while (end < json.size()) {
      if (json[end] == '"' && json[end - 1] != '\\') break;
      end++;
    }
    if (end >= json.size()) return false;
    outRaw = json.substr(pos, end - pos + 1);
    return true;
  }

  size_t end = pos;
  while (end < json.size() && json[end] != ',' && json[end] != '}') end++;
  outRaw = trim(json.substr(pos, end - pos));
  return !outRaw.empty();
}

bool extractString(const std::string& json, const std::string& key, std::string& out) {
  std::string raw;
  if (!extractRawField(json, key, raw)) return false;
  if (raw.size() < 2 || raw.front() != '"' || raw.back() != '"') return false;
  out = raw.substr(1, raw.size() - 2);
  return true;
}

bool extractInt(const std::string& json, const std::string& key, int& out) {
  std::string raw;
  if (!extractRawField(json, key, raw)) return false;
  errno = 0;
  char* endPtr = nullptr;
  long val = std::strtol(raw.c_str(), &endPtr, 10);
  if (errno == ERANGE || endPtr == raw.c_str() || *endPtr != '\0') return false;
  if (val < INT_MIN || val > INT_MAX) return false;
  out = static_cast<int>(val);
  return true;
}

std::string escapeJson(const std::string& s) {
  std::ostringstream oss;
  for (unsigned char c : s) {
    if (c == '"') oss << "\\\"";
    else if (c == '\\') oss << "\\\\";
    else if (c == '\n') oss << "\\n";
    else if (c == '\r') oss << "\\r";
    else if (c == '\t') oss << "\\t";
    else if (c < 0x20) {
      char buf[7];
      std::snprintf(buf, sizeof(buf), "\\u%04x", c);
      oss << buf;
    } else {
      oss << static_cast<char>(c);
    }
  }
  return oss.str();
}

}  // namespace

const char* actuatorToString(ActuatorId id) {
  switch (id) {
    case ActuatorId::WATER_PUMP:
      return "WATER_PUMP";
    case ActuatorId::EXHAUST_FAN:
      return "EXHAUST_FAN";
    case ActuatorId::GROW_LIGHT:
      return "GROW_LIGHT";
    default:
      return "UNKNOWN";
  }
}

ActuatorId stringToActuator(const std::string& s) {
  if (s == "WATER_PUMP") return ActuatorId::WATER_PUMP;
  if (s == "EXHAUST_FAN") return ActuatorId::EXHAUST_FAN;
  if (s == "GROW_LIGHT") return ActuatorId::GROW_LIGHT;
  return ActuatorId::UNKNOWN;
}

const char* logicalStateToString(LogicalState st) {
  switch (st) {
    case LogicalState::ON:
      return "ON";
    case LogicalState::OFF:
      return "OFF";
    default:
      return "UNKNOWN";
  }
}

LogicalState stringToLogicalState(const std::string& s) {
  if (s == "ON") return LogicalState::ON;
  if (s == "OFF") return LogicalState::OFF;
  return LogicalState::UNKNOWN;
}

ParsedCommand parseAndValidateCommand(
    const std::string& json,
    const std::string& expectedDeviceId,
    int maxAllowedPumpDurationSec) {
  ParsedCommand cmd;
  if (json.size() > MAX_COMMAND_JSON_BYTES) {
    cmd.error = "Command JSON exceeds maximum allowed size";
    return cmd;
  }
  std::string trimmed = trim(json);
  if (trimmed.empty() || trimmed.front() != '{' || trimmed.back() != '}') {
    cmd.error = "Malformed JSON object";
    return cmd;
  }

  if (!extractInt(trimmed, "schemaVersion", cmd.schemaVersion) || cmd.schemaVersion != 1) {
    cmd.error = "Unsupported or missing schemaVersion";
    return cmd;
  }

  if (!extractString(trimmed, "commandId", cmd.commandId) || cmd.commandId.empty()) {
    cmd.error = "Missing or empty commandId";
    return cmd;
  }

  if (!extractString(trimmed, "deviceId", cmd.deviceId) || cmd.deviceId != expectedDeviceId) {
    cmd.error = "deviceId mismatch";
    return cmd;
  }

  std::string actStr;
  if (!extractString(trimmed, "actuator", actStr)) {
    cmd.error = "Missing actuator";
    return cmd;
  }
  cmd.actuator = stringToActuator(actStr);
  if (cmd.actuator == ActuatorId::UNKNOWN) {
    cmd.error = "Unknown actuator";
    return cmd;
  }

  std::string stateStr;
  if (!extractString(trimmed, "desiredState", stateStr)) {
    cmd.error = "Missing desiredState";
    return cmd;
  }
  cmd.desiredState = stringToLogicalState(stateStr);
  if (cmd.desiredState == LogicalState::UNKNOWN) {
    cmd.error = "Invalid desiredState";
    return cmd;
  }

  std::string rawDur;
  if (extractRawField(trimmed, "maxDurationSec", rawDur)) {
    int dur = 0;
    if (!extractInt(trimmed, "maxDurationSec", dur)) {
      cmd.error = "Invalid maxDurationSec integer";
      return cmd;
    }
    if (dur <= 0 || dur > maxAllowedPumpDurationSec) {
      cmd.error = "maxDurationSec out of allowed range";
      return cmd;
    }
    cmd.hasMaxDuration = true;
    cmd.maxDurationSec = dur;
  }

  cmd.valid = true;
  return cmd;
}

std::string serializeAckJson(const AckPayload& ack) {
  std::ostringstream oss;
  oss << "{"
      << "\"schemaVersion\":" << ack.schemaVersion << ","
      << "\"commandId\":\"" << escapeJson(ack.commandId) << "\","
      << "\"deviceId\":\"" << escapeJson(ack.deviceId) << "\","
      << "\"actuator\":\"" << actuatorToString(ack.actuator) << "\","
      << "\"reportedState\":\"" << logicalStateToString(ack.reportedState) << "\","
      << "\"acknowledgedAt\":\"" << escapeJson(ack.acknowledgedAt) << "\","
      << "\"success\":" << (ack.success ? "true" : "false") << ",";
  if (ack.success || ack.error.empty()) {
    oss << "\"error\":null";
  } else {
    oss << "\"error\":\"" << escapeJson(ack.error) << "\"";
  }
  oss << "}";
  return oss.str();
}

}  // namespace agrisense
