#ifdef ARDUINO

#include "esp32_hal.hpp"
#include <Arduino.h>
#include <Wire.h>
#include <cmath>

namespace agrisense {

Esp32ActuatorOutput::Esp32ActuatorOutput(
    uint8_t pumpPin, uint8_t fanPin, uint8_t lightPin, bool activeLow)
    : pumpPin_(pumpPin), fanPin_(fanPin), lightPin_(lightPin), activeLow_(activeLow) {}

void Esp32ActuatorOutput::initSafeOff() {
  // Write safe OFF level BEFORE setting OUTPUT mode to minimize boot glitch
  writePin(pumpPin_, LogicalState::OFF);
  writePin(fanPin_, LogicalState::OFF);
  writePin(lightPin_, LogicalState::OFF);
  pinMode(pumpPin_, OUTPUT);
  pinMode(fanPin_, OUTPUT);
  pinMode(lightPin_, OUTPUT);
}

void Esp32ActuatorOutput::setLogicalState(ActuatorId actuator, LogicalState state) {
  uint8_t pin = pinFor(actuator);
  if (pin == 255) return;
  writePin(pin, state);
}

uint8_t Esp32ActuatorOutput::pinFor(ActuatorId actuator) const {
  switch (actuator) {
    case ActuatorId::WATER_PUMP:
      return pumpPin_;
    case ActuatorId::EXHAUST_FAN:
      return fanPin_;
    case ActuatorId::GROW_LIGHT:
      return lightPin_;
    default:
      return 255;
  }
}

void Esp32ActuatorOutput::writePin(uint8_t pin, LogicalState state) {
  const bool turnOn = (state == LogicalState::ON);
  const uint8_t level = activeLow_ ? (turnOn ? LOW : HIGH) : (turnOn ? HIGH : LOW);
  digitalWrite(pin, level);
}

Esp32SensorReader::Esp32SensorReader(
    uint8_t soilAdcPin, uint8_t sdaPin, uint8_t sclPin, const CalibrationConfig& calCfg)
    : soilAdcPin_(soilAdcPin), sdaPin_(sdaPin), sclPin_(sclPin), calCfg_(calCfg) {}

bool Esp32SensorReader::begin() {
  analogReadResolution(12);
  Wire.begin(sdaPin_, sclPin_);
  bool shtOk = sht31_.begin(0x44);
  bool luxOk = lightMeter_.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  i2cOk_ = shtOk && luxOk;
  return i2cOk_;
}

uint16_t Esp32SensorReader::readAveragedAdc(uint8_t samples) {
  uint32_t sum = 0;
  for (uint8_t i = 0; i < samples; i++) {
    sum += static_cast<uint16_t>(analogRead(soilAdcPin_));
    delay(5);
  }
  return static_cast<uint16_t>(sum / samples);
}

SensorReadingInput Esp32SensorReader::readSensors() {
  SensorReadingInput out{};
  if (!i2cOk_) {
    out.valid = false;
    return out;
  }

  uint16_t rawAdc = readAveragedAdc(8);
  CalibrationResult soil = convertAdcToMoisturePct(rawAdc, calCfg_);
  float temp = sht31_.readTemperature();
  float hum = sht31_.readHumidity();
  float lux = lightMeter_.readLightLevel();

  if (!soil.valid || std::isnan(temp) || std::isnan(hum) || lux < 0.0f) {
    out.valid = false;
    return out;
  }

  out.valid = true;
  out.soilMoisture = soil.moisturePct;
  out.temperature = temp;
  out.humidity = hum;
  out.lightIntensity = lux;
  return out;
}

}  // namespace agrisense

#endif  // ARDUINO
