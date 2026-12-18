#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <string>

namespace agrisense {

enum class QueuePushResult { OK, QUEUE_FULL, OVERSIZED };

template <size_t Capacity = 8>
class BoundedCommandQueue {
 public:
  QueuePushResult push(const std::string& rawJson) {
    if (rawJson.size() > 1024) {
      rejectedOversizedCount_++;
      return QueuePushResult::OVERSIZED;
    }
    if (count_ >= Capacity) {
      overflowCount_++;
      return QueuePushResult::QUEUE_FULL;
    }
    buffer_[tail_] = rawJson;
    tail_ = (tail_ + 1) % Capacity;
    count_++;
    return QueuePushResult::OK;
  }

  bool pop(std::string& outJson) {
    if (count_ == 0) return false;
    outJson = buffer_[head_];
    buffer_[head_].clear();
    head_ = (head_ + 1) % Capacity;
    count_--;
    return true;
  }

  size_t size() const { return count_; }
  bool empty() const { return count_ == 0; }
  uint32_t overflowCount() const { return overflowCount_; }
  uint32_t rejectedOversizedCount() const { return rejectedOversizedCount_; }

 private:
  std::array<std::string, Capacity> buffer_{};
  size_t head_ = 0;
  size_t tail_ = 0;
  size_t count_ = 0;
  uint32_t overflowCount_ = 0;
  uint32_t rejectedOversizedCount_ = 0;
};

enum class FragmentStatus { IN_PROGRESS, COMPLETE, IGNORED_TOPIC, REJECTED_OVERSIZED, ABORTED };

class MqttFragmentReassembler {
 public:
  static constexpr size_t MAX_PAYLOAD_BYTES = 1024;

  FragmentStatus feed(
      const std::string& expectedTopic,
      const std::string& chunkTopic,
      size_t offset,
      size_t totalLen,
      const char* data,
      size_t dataLen,
      std::string& outCompletePayload);

  void reset();
  bool isAssembling() const { return active_; }

 private:
  bool active_ = false;
  size_t expectedTotal_ = 0;
  std::string buffer_;
};

class Qos1OutboxTracker {
 public:
  static constexpr size_t MAX_PENDING = 16;

  bool onPublished(int msgId);
  bool onPubAck(int msgId);
  void onDisconnected();

  size_t pendingCount() const { return pendingCount_; }
  uint32_t publishFailureCount() const { return publishFailureCount_; }
  uint32_t pubAckCount() const { return pubAckCount_; }
  uint32_t droppedTrackingCount() const { return droppedTrackingCount_; }

 private:
  std::array<int, MAX_PENDING> pendingIds_{};
  size_t pendingCount_ = 0;
  uint32_t publishFailureCount_ = 0;
  uint32_t pubAckCount_ = 0;
  uint32_t droppedTrackingCount_ = 0;
};

}  // namespace agrisense
