#include "mqtt_queue.hpp"

namespace agrisense {

void MqttFragmentReassembler::reset() {
  active_ = false;
  expectedTotal_ = 0;
  buffer_.clear();
}

FragmentStatus MqttFragmentReassembler::feed(
    const std::string& expectedTopic,
    const std::string& chunkTopic,
    size_t offset,
    size_t totalLen,
    const char* data,
    size_t dataLen,
    std::string& outCompletePayload) {
  if (totalLen == 0 || totalLen > MAX_PAYLOAD_BYTES) {
    reset();
    return FragmentStatus::REJECTED_OVERSIZED;
  }

  if (offset == 0) {
    reset();
    if (chunkTopic != expectedTopic) {
      return FragmentStatus::IGNORED_TOPIC;
    }
    if (dataLen > totalLen || data == nullptr) {
      return FragmentStatus::ABORTED;
    }
    active_ = true;
    expectedTotal_ = totalLen;
    buffer_.reserve(totalLen);
    buffer_.append(data, dataLen);
  } else {
    if (!active_ || totalLen != expectedTotal_ || offset != buffer_.size() ||
        offset + dataLen > expectedTotal_ || data == nullptr) {
      reset();
      return FragmentStatus::ABORTED;
    }
    buffer_.append(data, dataLen);
  }

  if (buffer_.size() == expectedTotal_) {
    outCompletePayload = buffer_;
    reset();
    return FragmentStatus::COMPLETE;
  }

  return FragmentStatus::IN_PROGRESS;
}

bool Qos1OutboxTracker::onPublished(int msgId) {
  if (msgId < 0) {
    publishFailureCount_++;
    return false;
  }
  if (pendingCount_ < MAX_PENDING) {
    pendingIds_[pendingCount_++] = msgId;
  } else {
    droppedTrackingCount_++;
  }
  return true;
}

bool Qos1OutboxTracker::onPubAck(int msgId) {
  for (size_t i = 0; i < pendingCount_; i++) {
    if (pendingIds_[i] == msgId) {
      pendingIds_[i] = pendingIds_[pendingCount_ - 1];
      pendingCount_--;
      pubAckCount_++;
      return true;
    }
  }
  return false;
}

void Qos1OutboxTracker::onDisconnected() {
  // Pending count remains visible for diagnostics; esp-mqtt internal outbox retries on reconnect.
}

}  // namespace agrisense
