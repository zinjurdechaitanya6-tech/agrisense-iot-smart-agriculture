# Data Flow & MQTT Communication Design

> **Status:** Phase 1 — Planned Specification.

---

## 1. MQTT Topic Hierarchy

Root namespace: `agrisense/devices/{deviceId}/`

| Topic                                    | Direction       | QoS | Retain  | Purpose                                                                                 |
| :--------------------------------------- | :-------------- | :-- | :------ | :-------------------------------------------------------------------------------------- |
| `agrisense/devices/{deviceId}/telemetry` | Device -> Cloud | `1` | `false` | Periodic sensor readings (soil moisture, temp, humidity, light)                         |
| `agrisense/devices/{deviceId}/status`    | Device -> Cloud | `1` | `true`  | Online/offline heartbeat + LWT (`offline` published by broker on ungraceful disconnect) |
| `agrisense/devices/{deviceId}/commands`  | Cloud -> Device | `1` | `false` | Actuator control commands (`pump`, `fan`, `light`) with `commandId` and `ttlMs`         |
| `agrisense/devices/{deviceId}/acks`      | Device -> Cloud | `1` | `false` | Command execution acknowledgment + resulting actuator state                             |

### Security & Broker Access Control (Mosquitto)

- **Transport:** TLS 1.2 / 1.3 on port `8883` (self-signed CA for local/dev, CA-signed for production).
- **Authentication:** Per-device credentials (`deviceId` + password in dev; mTLS client certificate in production).
- **Authorization (ACL):** Configured in [acl.conf](file:///Users/chaitanya/Desktop/IIP/IOT/Project%201/infra/mosquitto/config/acl.conf). Device `{deviceId}` may only `write` to `telemetry`, `status`, `acks` under its own `{deviceId}` and `read` only its own `commands`. Backend service user (`agrisense-backend`) has `readwrite` across `agrisense/devices/#`.

---

## 2. Payload Schemas (JSON)

### Telemetry (`agrisense/devices/{deviceId}/telemetry`) — M2 Implemented Contract (v1)

```json
{
  "schemaVersion": 1,
  "deviceId": "esp32-greenhouse-01",
  "messageId": "unique-message-id",
  "recordedAt": "2026-12-16T10:30:00.000Z",
  "sensors": {
    "soilMoisture": 42.5,
    "temperature": 27.4,
    "humidity": 64.2,
    "lightIntensity": 12500
  }
}
```

**Validation & Idempotency Rules (`TelemetryService`):**

- `schemaVersion` must equal `1`.
- `deviceId` must match the MQTT topic `{deviceId}` and exist in `devices`.
- `messageId` must be a non-empty string (`<= 128` chars); duplicates are safely ignored via `@@unique([deviceId, messageId])`.
- `recordedAt` must be a valid ISO-8601 UTC timestamp.
- Physical bounds (invalid values are rejected and never replaced with defaults):
  - `soilMoisture`: `0` to `100` (`%`)
  - `temperature`: `-20` to `80` (`°C`)
  - `humidity`: `0` to `100` (`%`)
  - `lightIntensity`: `0` to `150000` (`lux`)

### Status / LWT (`.../status`)

```json
{
  "deviceId": "esp32-greenhouse-01",
  "status": "online",
  "firmwareVersion": "1.0.0",
  "timestamp": "2026-12-16T13:00:00.000Z"
}
```

_(Broker LWT publishes `{"deviceId":"esp32-greenhouse-01","status":"offline"}` on unexpected disconnect.)_

- **Frontend Integration (M4):** `apps/frontend` authenticates REST calls (`NEXT_PUBLIC_API_URL`) with `Authorization: Bearer <jwt>` and connects to `NEXT_PUBLIC_WS_URL/realtime` via Socket.IO, subscribing to owned `deviceId` rooms for live `telemetry:update`, `device:status`, `actuator:update`, `automation:decision`, `alert:new`, and `command:status` events.

### Actuator Command (`agrisense/devices/{deviceId}/commands`) — M3 Implemented Contract (v1)

```json
{
  "schemaVersion": 1,
  "commandId": "uuid",
  "deviceId": "esp32-greenhouse-01",
  "actuator": "WATER_PUMP",
  "desiredState": "ON",
  "source": "AUTOMATION",
  "maxDurationSec": 120,
  "issuedAt": "2026-12-16T13:30:00.000Z"
}
```

### Command Acknowledgment (`agrisense/devices/{deviceId}/acks`) — M3 Implemented Contract (v1)

```json
{
  "schemaVersion": 1,
  "commandId": "uuid",
  "deviceId": "esp32-greenhouse-01",
  "actuator": "WATER_PUMP",
  "reportedState": "ON",
  "acknowledgedAt": "2026-12-16T13:30:00.250Z",
  "success": true,
  "error": null
}
```

---

## 3. End-to-End Telemetry & Automation Flow

```mermaid
sequenceDiagram
    participant Dev as ESP32 / Simulator
    participant MQTT as Mosquitto (TLS)
    participant Ing as NestJS MqttService
    participant DB as PostgreSQL
    participant Auto as AutomationEngine
    participant WS as WebSocketGateway
    participant UI as Next.js Dashboard

    Dev->>MQTT: PUBLISH telemetry (QoS 1)
    MQTT->>Ing: Deliver telemetry message
    Ing->>Ing: Validate schema & sensor bounds
    Ing->>DB: INSERT sensor_readings & update device last_seen
    Ing->>WS: Emit 'telemetry:update'
    WS->>UI: Push live reading
    Ing->>Auto: Evaluate rules & safety state
    alt Threshold crossed & safety checks pass
        Auto->>DB: INSERT actuator_commands (PENDING)
        Auto->>MQTT: PUBLISH command (QoS 1)
        MQTT->>Dev: Deliver command
        Dev->>Dev: Apply relay state + local safety timer
        Dev->>MQTT: PUBLISH ack (QoS 1)
        MQTT->>Ing: Deliver ack
        Ing->>DB: UPDATE actuator_commands (ACKED) & actuator_states
        Ing->>WS: Emit 'actuator:update'
        WS->>UI: Push updated actuator state
    end
```
