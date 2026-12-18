# Modules & Database Schema Plan

> **Status:** Phase 5 (M4) — Next.js App Router Frontend (`apps/frontend`) + Full NestJS Backend (`Auth`, `Devices`, `Mqtt`, `Telemetry`, `Automation`, `Actuators`, `Alerts`, `Realtime`) Implemented. Physical ESP32 firmware remains for M5.

### Implemented M2 API Endpoints (`/api/v1`)

- **Auth:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me` (rate-limited via `@nestjs/throttler`, `bcryptjs` hashing, JWT + RBAC)
- **Devices:** `POST /api/v1/devices`, `GET /api/v1/devices`, `GET /api/v1/devices/:id` (enforces `ownerId` or `ADMIN`)
- **Telemetry:** `GET /api/v1/devices/:id/telemetry/latest`, `GET /api/v1/devices/:id/telemetry` (pagination + `from`/`to` date filtering, ownership enforced)
- **OpenAPI / Swagger:** `GET /api/docs`

---

## 1. Backend Module Plan (NestJS)

| Module             | Responsibility                                                                                               | Key Interfaces / Exports                                                    |
| :----------------- | :----------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------- |
| `AuthModule`       | JWT authentication, password hashing (`bcrypt`/`argon2`), RBAC guards (`ADMIN`, `OPERATOR`, `VIEWER`)        | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`                   |
| `DevicesModule`    | Device CRUD, provisioning tokens/credentials, online/offline tracking, manual mode toggle                    | `GET/POST /devices`, `PATCH /devices/:id`, `DELETE /devices/:id`            |
| `MqttModule`       | TLS connection to Mosquitto, topic subscriptions (`telemetry`, `status`, `acks`), command publishing         | `publishCommand(deviceId, cmd)`                                             |
| `TelemetryModule`  | Payload validation, bounds checking, persistence to `sensor_readings`, latest-state cache                    | `GET /devices/:id/telemetry` (paginated & time-range)                       |
| `AutomationModule` | Deterministic rule evaluation, hysteresis, safety state machine (max runtime, cooldown, sensor fault cutoff) | `evaluate(deviceId, reading)`, `GET/PUT /devices/:id/rules`                 |
| `ActuatorsModule`  | Manual override commands, command lifecycle (`PENDING` -> `ACKED` / `TIMEOUT` / `FAILED`)                    | `POST /devices/:id/actuators/:type`, `GET /devices/:id/commands`            |
| `AlertsModule`     | Alert generation on sensor faults, offline devices, safety cutoffs, threshold breaches                       | `GET /alerts`, `PATCH /alerts/:id/acknowledge`                              |
| `AnalyticsModule`  | Time-bucketed aggregations (min/avg/max per hour/day), pump runtime totals, CSV/JSON export                  | `GET /devices/:id/analytics`                                                |
| `RealtimeModule`   | Socket.IO WebSocket gateway with JWT auth and per-device room subscriptions                                  | Events: `telemetry:update`, `actuator:update`, `device:status`, `alert:new` |

---

## 2. Frontend Page & Component Plan (Next.js App Router)

| Route           | Purpose                        | Key Components                                                                                                 |
| :-------------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------- |
| `/login`        | User authentication            | `LoginForm`, JWT session/cookie handling                                                                       |
| `/dashboard`    | Live farm/greenhouse overview  | `DeviceSelector`, `SensorCardGrid` (4 metrics), `ActuatorControlPanel`, `LiveTrendChart`, `ActiveAlertsBanner` |
| `/devices`      | Device fleet management        | `DeviceTable` (online/offline, last seen, mode), `ProvisionDeviceModal`                                        |
| `/devices/[id]` | Single-device deep dive        | `LiveGauges`, `ManualOverrideToggle`, `CommandHistoryTable`, `DeviceHealthPanel`                               |
| `/automation`   | Rule & safety threshold editor | `RuleEditorForm` (on/off hysteresis, max runtime, cooldown), `SafetyStatusBadge`                               |
| `/analytics`    | Historical data & reporting    | `TimeRangePicker`, `MultiMetricChart`, `ActuatorRuntimeChart`, `ExportCsvButton`                               |
| `/alerts`       | Notification & fault log       | `AlertFilterBar`, `AlertList`, `AcknowledgeButton`                                                             |

---

## 3. Database Schema Proposal (PostgreSQL)

```mermaid
erDiagram
    users ||--o{ devices : owns
    users ||--o{ audit_logs : performs
    devices ||--o{ sensor_readings : emits
    devices ||--o{ actuator_states : has
    devices ||--o{ actuator_commands : receives
    devices ||--o{ automation_rules : configured_with
    devices ||--o{ alerts : triggers

    users {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar role
        timestamptz created_at
    }
    devices {
        uuid id PK
        varchar device_uid UK
        varchar name
        varchar location
        varchar status
        varchar control_mode
        varchar mqtt_secret_hash
        uuid owner_id FK
        timestamptz last_seen_at
        timestamptz created_at
    }
    sensor_readings {
        bigserial id PK
        uuid device_id FK
        real soil_moisture_pct
        real temperature_c
        real humidity_pct
        real light_lux
        jsonb faults
        timestamptz recorded_at
    }
    actuator_states {
        uuid id PK
        uuid device_id FK
        varchar actuator_type
        varchar state
        timestamptz last_changed_at
        timestamptz cooldown_until
    }
    actuator_commands {
        uuid id PK
        uuid device_id FK
        varchar actuator_type
        varchar action
        varchar reason
        varchar status
        int max_duration_sec
        uuid issued_by FK
        timestamptz issued_at
        timestamptz acked_at
    }
    automation_rules {
        uuid id PK
        uuid device_id FK
        varchar actuator_type
        boolean enabled
        real on_threshold
        real off_threshold
        int max_runtime_sec
        int cooldown_sec
        jsonb schedule_window
        timestamptz updated_at
    }
    alerts {
        uuid id PK
        uuid device_id FK
        varchar severity
        varchar category
        text message
        boolean acknowledged
        timestamptz created_at
        timestamptz acknowledged_at
    }
    audit_logs {
        bigserial id PK
        uuid user_id FK
        varchar action
        jsonb metadata
        timestamptz created_at
    }
```

### Indexing Strategy

- `sensor_readings`: `CREATE INDEX idx_readings_device_time ON sensor_readings (device_id, recorded_at DESC);`
- `actuator_commands`: `CREATE INDEX idx_commands_device_time ON actuator_commands (device_id, issued_at DESC);`
- `alerts`: `CREATE INDEX idx_alerts_unacked ON alerts (device_id, acknowledged, created_at DESC);`
