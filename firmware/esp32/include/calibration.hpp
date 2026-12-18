#pragma once

#include <cstdint>

namespace agrisense {

struct CalibrationConfig {
  uint16_t dryAdc;
  uint16_t wetAdc;
  uint16_t adcMinValid = 1;
  uint16_t adcMaxValid = 4094;
};

struct CalibrationResult {
  bool valid;
  float moisturePct;
  bool sensorFault;
  const char* error;
};

CalibrationResult convertAdcToMoisturePct(uint16_t rawAdc, const CalibrationConfig& cfg);

}  // namespace agrisense
