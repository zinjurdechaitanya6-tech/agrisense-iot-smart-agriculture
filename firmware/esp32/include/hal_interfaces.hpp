#pragma once

#include "safety_fsm.hpp"
#include <cstdint>

namespace agrisense {

class SensorReaderInterface {
 public:
  virtual ~SensorReaderInterface() = default;
  virtual bool begin() = 0;
  virtual SensorReadingInput readSensors() = 0;
};

class TimeProviderInterface {
 public:
  virtual ~TimeProviderInterface() = default;
  virtual uint32_t nowMs() const = 0;
};

}  // namespace agrisense
