#include "calibration.hpp"
#include <algorithm>

namespace agrisense {

CalibrationResult convertAdcToMoisturePct(uint16_t rawAdc, const CalibrationConfig& cfg) {
  if (cfg.dryAdc == cfg.wetAdc) {
    return {false, 0.0f, true, "Invalid calibration: dryAdc equals wetAdc"};
  }

  if (rawAdc < cfg.adcMinValid || rawAdc > cfg.adcMaxValid) {
    return {false, 0.0f, true, "ADC reading out of electrical bounds (open/short fault)"};
  }

  float pct = 0.0f;
  if (cfg.dryAdc > cfg.wetAdc) {
    // Standard capacitive sensor: higher ADC = drier, lower ADC = wetter
    pct = (static_cast<float>(cfg.dryAdc - static_cast<int32_t>(rawAdc)) /
           static_cast<float>(cfg.dryAdc - cfg.wetAdc)) *
          100.0f;
  } else {
    // Inverted sensor: lower ADC = drier, higher ADC = wetter
    pct = (static_cast<float>(static_cast<int32_t>(rawAdc) - cfg.dryAdc) /
           static_cast<float>(cfg.wetAdc - cfg.dryAdc)) *
          100.0f;
  }

  pct = std::clamp(pct, 0.0f, 100.0f);
  return {true, pct, false, nullptr};
}

}  // namespace agrisense
