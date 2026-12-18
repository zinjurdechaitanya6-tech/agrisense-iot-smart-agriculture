# System Architecture & Technical Assessment

> **Status:** Phase 2 (M1) — Infrastructure & MQTT Broker configured; awaiting Docker daemon runtime verification.

### Confirmed Stack & Security Decisions (Phase 2)

- **ORM & Database:** Prisma + PostgreSQL (`postgres:16-alpine` via Docker Compose)
- **MQTT Broker:** Eclipse Mosquitto (`eclipse-mosquitto:2.0`) over TLS on port `8883`
- **Authentication:** Dev = username/password + TLS server cert; Production = mutual TLS (mTLS)
- **Multi-tenancy & RBAC:** User-owned devices (`owner_id`) with `ADMIN`, `OPERATOR`, and `VIEWER` roles

---

## Industry Background & Problem Context

### Precision Agriculture & Resource Efficiency
Conventional greenhouse and small-plot irrigation often relies on fixed manual schedules or open-loop timers, which can over-water during cool/humid periods or under-water during heat spikes. According to Food and Agriculture Organization (FAO) irrigation-management guidance, improving field-application and water-use efficiency requires matching water delivery and scheduling to crop root-zone needs rather than relying on uncalibrated open-loop application, though actual water savings depend on hydrological context, crop type, soil, and management practices `[1]`. In IoT-based precision agriculture, continuous monitoring of soil moisture, ambient temperature, relative humidity, and light intensity enables closed-loop actuation—delivering water, ventilation, and supplemental lighting only when measured conditions cross crop-specific thresholds. AgriSense does not guarantee a fixed percentage water saving.

### Industry Platforms (Context Only)
Commercial and historical cloud platforms illustrate how agricultural telemetry and farm-management patterns operate at enterprise scale:
- **AWS IoT Core:** Managed cloud MQTT over TLS connectivity, X.509 client-certificate device authentication, and server authentication via Amazon Trust Services `[2]`.
- **Microsoft Azure FarmBeats & Azure Data Manager for Agriculture (Historical Context):** Microsoft's original **Project Azure FarmBeats** (retired September 30, 2023) was a historical research/preview initiative for farm telemetry and sensor aggregation; its capabilities transitioned into **Azure Data Manager for Agriculture (Preview)**, a managed PaaS offering that was subsequently retired on September 1, 2025 (neither service is currently active as of December 2026) `[3]`.
- **John Deere Operations Center:** Online farm-management portal supporting real-time equipment monitoring, field and land management, and historical agronomic data analysis `[4]`.

> **Scope Distinction:** AgriSense is an independent academic/IIP diploma platform and does **not** integrate with AWS IoT Core, Microsoft's retired Azure FarmBeats / Azure Data Manager for Agriculture services, or John Deere Operations Center. Whereas enterprise platforms target multi-thousand-acre fleets, machinery telematics, and cloud-scale analytics, **AgriSense** implements a self-contained greenhouse stack: real-time 4-parameter sensor monitoring (`soilMoisture`, `temperature`, `humidity`, `lightIntensity`), TLS-secured MQTT (`8883`) ingestion, deterministic hysteresis-based automation (`WATER_PUMP`, `EXHAUST_FAN`, `GROW_LIGHT`) with safety interlocks, WebSocket live updates, in-app alerts, and historical analytics.

### References
1. Food and Agriculture Organization of the United Nations (FAO). *Field guide to improve water use efficiency in small-scale agriculture* (https://www.fao.org/3/cb774en/cb774en.pdf) and *Does improved irrigation technology save water?* (https://www.fao.org/3/i5090e/i5090e.pdf).
2. Amazon Web Services (AWS). *AWS IoT Core Developer Guide — Device Communication Protocols* (https://docs.aws.amazon.com/iot/latest/developerguide/protocols.html) and *Authentication Overview* (https://docs.aws.amazon.com/iot/latest/developerguide/authentication.html).
3. Microsoft Learn. *Azure Data Manager for Agriculture Documentation* (https://learn.microsoft.com/en-us/azure/data-manager-for-agriculture/).
4. John Deere. *John Deere Operations Center* (https://www.deere.com/en/operations-center/).

---

## 1. Existing Repository Structure & Current Stack

### Observed Repository State

Inspection of `/Users/chaitanya/Desktop/IIP/IOT/Project 1` shows an **empty application repository** containing only the `docs/` directory initialized for project documentation. No `package.json`, `src/`, `firmware/`, `docker-compose.yml`, `.git/`, or database migrations exist.

### Observed Local Toolchain

- **Node.js:** `v26.14.0`
- **npm:** `11.21.3`
- **Python:** `3.9.6`
- **Docker:** `29.10.1`

---

## 2. Proposed Initial Project Structure

A clean, modular monorepo layout (without unnecessary build-tool overhead; npm workspaces or independent service packages):

```text
Project 1/
├── apps/
│   ├── backend/              # NestJS API, MQTT client, Automation Engine, WebSocket Gateway
│   ├── frontend/             # Next.js (App Router) dashboard, analytics, device & rule UI
│   └── simulator/            # Standalone TypeScript/Node.js ESP32 & environment simulator
├── firmware/
│   └── esp32/                # Arduino/C++ PlatformIO/Arduino-IDE firmware (non-simulated target)
├── infra/
│   ├── mosquitto/            # Mosquitto config, ACLs, TLS cert generation scripts
│   └── postgres/             # Init SQL / Docker Compose for PostgreSQL
├── docs/                     # All technical documentation (maintained continuously)
├── docker-compose.yml        # Local orchestration (PostgreSQL, Mosquitto TLS, Backend, Frontend)
└── README.md
```

---

## 3. Proposed System Architecture

```mermaid
flowchart LR
    subgraph Edge["Edge Layer (Hardware or Simulator)"]
        ESP["ESP32 Controller (Arduino/C++)"]
        SIM["Virtual Device Simulator (Node.js/TS)"]
    end

    subgraph Broker["Messaging Layer"]
        MQTT["Mosquitto MQTT Broker (TLS 8883)"]
    end

    subgraph Cloud["Backend Layer (NestJS)"]
        ING["MQTT Ingestion Service"]
        AUTO["Automation & Safety Engine"]
        API["REST API (Auth, Devices, Analytics)"]
        WS["WebSocket Gateway (Socket.IO)"]
    end

    subgraph Data["Persistence Layer"]
        PG[("PostgreSQL")]
    end

    subgraph UI["Presentation Layer (Next.js)"]
        WEB["Dashboard, Rules, Alerts, Analytics"]
    end

    ESP -- "TLS MQTT (Telemetry / Ack)" --> MQTT
    SIM -- "TLS MQTT (Telemetry / Ack)" --> MQTT
    MQTT -- "TLS MQTT (Commands)" --> ESP
    MQTT -- "TLS MQTT (Commands)" --> SIM

    MQTT <--> ING
    ING --> PG
    ING --> AUTO
    AUTO -- "Actuator Commands" --> MQTT
    AUTO --> PG
    ING --> WS
    AUTO --> WS
    API <--> PG
    WEB <--> API
    WEB <-- "Real-time Updates" --> WS
```

### Architecture Evaluation

| Component               | Evaluation & Rationale                                                                                                                                                                                                                                                         |
| :---------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ESP32 + Arduino/C++** | Well-suited for Wi-Fi + TLS (`WiFiClientSecure` + `PubSubClient` or `esp-mqtt`). Requires careful memory/watchdog management and non-blocking state machines (`millis()` instead of `delay()`).                                                                                |
| **MQTT with TLS**       | Standard lightweight pub/sub for constrained IoT. Port `8883` with TLS 1.2/1.3 encrypts credentials and payloads; ACLs isolate devices to their own `agrisense/devices/{deviceId}/...` topics.                                                                                 |
| **NestJS Backend**      | Strong modular DI architecture separates ingestion, safety/automation, persistence, and WebSockets cleanly. TypeScript shares types with simulator and frontend.                                                                                                               |
| **PostgreSQL**          | Solid relational integrity for users, devices, rules, and audit logs. For high-frequency telemetry, indexed time-series queries (`(device_id, recorded_at DESC)`) with optional TimescaleDB extension or daily/monthly partitioning handle scale without adding a separate DB. |
| **Next.js Frontend**    | App Router provides clean routing, SSR/CSR flexibility, and rich interactive dashboards for real-time telemetry, rule configuration, and historical charts.                                                                                                                    |
| **WebSocket Real-Time** | NestJS `@WebSocketGateway` (Socket.IO) pushes live sensor readings, device online/offline status, actuator changes, and safety alerts to connected dashboards with sub-second latency.                                                                                         |

---

## 4. Technical Risks & Recommended Solutions

| Risk                                                             | Impact                                    | Recommended Solution                                                                                                                                    |
| :--------------------------------------------------------------- | :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Stale/corrupted sensor causing pump flood**                    | Physical crop damage or hardware burnout  | Fail-safe state machine: sensor timeout (`> 3x` interval), range validation, max pump runtime cap, mandatory cooldown, and automatic safe-OFF on fault. |
| **Actuator oscillation (rapid ON/OFF)**                          | Relay wear and unstable environment       | Per-metric hysteresis bands (separate `onThreshold` and `offThreshold`) + minimum state hold time.                                                      |
| **MQTT broker single point of failure / unauthenticated access** | Data loss or unauthorized actuation       | Enforce TLS on port `8883`, per-device username/password or client certs, Mosquitto ACLs, and LWT (`status = offline`).                                 |
| **ESP32 TLS memory pressure / Wi-Fi drops**                      | Firmware crashes or missed commands       | Use hardware watchdog timer, non-blocking reconnect backoff, local safety timeout on ESP32 (auto-stop pump if cloud/sensor heartbeat lost).             |
| **High-volume telemetry slowing PostgreSQL**                     | Sluggish analytics queries                | Composite index `(device_id, recorded_at DESC)`, batch inserts if needed, and aggregated hourly/daily materialized views or rollup queries.             |
| **No physical hardware during development**                      | Delayed integration & untested edge cases | Simulator-first architecture implementing the exact MQTT contract + fault injection before flashing firmware.                                           |
