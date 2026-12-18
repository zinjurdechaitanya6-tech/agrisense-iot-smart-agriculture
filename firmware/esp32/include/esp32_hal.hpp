#pragma once

#ifdef ARDUINO

#include "calibration.hpp"
#include "hal_interfaces.hpp"
#include <Adafruit_SHT31.h>
#include <BH1750.h>

namespace agrisense {

class Esp32ActuatorOutput : public ActuatorOutputInterface {
 public:
  Esp32ActuatorOutput(uint8_t pumpPin, uint8_t fanPin, uint8_t lightPin, bool activeLow);
  void initSafeOff();
  void setLogicalState(ActuatorId actuator, LogicalState state) override;

 private:
  uint8_t pinFor(ActuatorId actuator) const;
  void writePin(uint8_t pin, LogicalState state);

  uint8_t pumpPin_;
  uint8_t fanPin_;
  uint8_t lightPin_;
  bool activeLow_;
};

class Esp32SensorReader : public SensorReaderInterface {
 public:
  Esp32SensorReader(uint8_t soilAdcPin, uint8_t sdaPin, uint8_t sclPin, const CalibrationConfig& calCfg);
  bool begin() override;
  SensorReadingInput readSensors() override;

 private:
  uint16_t readAveragedAdc(uint8_t samples = 8);

  uint8_t soilAdcPin_;
  uint8_t sdaPin_;
  uint8_t sclPin_;
  CalibrationConfig calCfg_;
  Adafruit_SHT31 sht31_;
  BH1750 lightMeter_;
  bool i2cOk_ = false;
};

}  // namespace agrisense

#endif  // ARDUINO
