# AgriSense: IoT Smart Agriculture Monitoring and Automation Platform

AgriSense is a full-stack IoT monitoring, deterministic automation, and analytics platform built for greenhouse and small-plot agriculture. It combines four-parameter environmental sensing (soil moisture, ambient temperature, air humidity, and light intensity), TLS-secured MQTT telemetry, hysteresis-based actuator control with hardware and cloud safety interlocks, real-time WebSocket updates, and historical analytics.

The platform is built with a simulator-first workflow so the complete software stack can be demonstrated and verified locally without physical hardware, while maintaining hardware-ready ESP32 firmware and commissioning documentation for physical deployment.

---

## Executive Summary

- **Business Problem:** Manual irrigation and fixed-timer climate control lead to over-watering, under-watering, delayed fault detection, and inconsistent crop environments.
- **Solution:** AgriSense streams calibrated sensor readings over authenticated MQTT over TLS (`8883`), evaluates configurable crop/device automation rules in a NestJS backend, enforces strict pump runtime and sensor-fault safety limits, and presents live controls and historical trends in a Next.js web application.
- **Current Hardware Gate:** Software, virtual simulator, and native firmware safety logic are verified. Physical ESP32 hardware integration remains gated behind `AGRISENSE_HARDWARE_CONFIRMED = 0` until physical components and datasheets are confirmed.

---

## Key Capabilities

1. **Real-Time Environmental Monitoring**
   - Tracks soil moisture (`%`), temperature (`deg C`), air humidity (`%`), and light intensity (`lux`).
   - Streams live updates from device to browser via Socket.IO (`/realtime`) and flags stale readings older than `60s`.
2. **Deterministic Automation and Safety Interlocks**
   - Hysteresis-based rules (`onThreshold` / `offThreshold`) for `WATER_PUMP`, `EXHAUST_FAN`, and `GROW_LIGHT` with optional lighting schedules.
   - Enforces maximum continuous pump runtime (`maxRuntimeSec`), mandatory post-run cooldown (`cooldownSec`), minimum state hold time (`minHoldSec`), and automatic shutoff on invalid or stale telemetry.
   - Separates `Desired` state from `Reported` state so the UI reflects physical state changes only after valid device MQTT acknowledgements (`acks`).
3. **Alerts and Role-Based Access Control**
   - Multi-tenant device ownership (`ownerId`) with `ADMIN`, `OPERATOR`, and `VIEWER` roles.
   - Deduplicated real-time alerts for low soil moisture, high temperature, low light, stale telemetry, sensor malfunction, pump max runtime, command timeout/failure, and offline status.
4. **Historical Analytics and Water Usage Reporting**
   - Daily (`24h` hourly), weekly (`7d` daily), and monthly (`30d` daily) aggregated views with min/avg/max summary cards.
   - Soil moisture red/yellow/green threshold bands mapped to the device's configured `WATER_PUMP` rule.
   - Temperature vs. humidity scatter correlation chart and a recorded pump activity timeline (`BarChart`).
   - Explicit separation between measured water consumption (`Not Measured`, because no flow sensor is installed) and nominal flow-rate estimates.
5. **Hardware-Ready ESP32 Firmware (`firmware/esp32`)**
   - Modular C++ architecture using Espressif `esp-mqtt` (`QoS 1`), bounded command queueing, fragment reassembly, and an independent `SafetyFsm` state machine.

---

## System Architecture and Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | Next.js 15 (App Router), TypeScript, Tailwind CSS, Recharts, Socket.IO Client | Responsive dashboard, device management, manual controls, automation rules, alerts, analytics |
| **Backend API** | NestJS 11, TypeScript, Prisma 6, JWT, Passport, Helmet, Throttler | REST API (`/api/v1`), authentication, RBAC, automation engine, MQTT ingestion, WebSocket gateway |
| **Database** | PostgreSQL 16 (Docker, host port `5436`) | Users, devices, deduplicated `sensor_readings`, `actuator_states`, `actuator_commands`, `automation_rules`, `alerts` |
| **MQTT Broker** | Eclipse Mosquitto 2.0 (Docker, TLS port `8883`) | Authenticated MQTT over TLS with per-device topic ACLs and Last Will and Testament (`LWT`) |
| **Simulator** | Node.js / TypeScript (`apps/simulator`) | Virtual ESP32 device (`esp32-greenhouse-01`) publishing realistic telemetry and handling commands/acks |
| **Edge Firmware** | C++ / PlatformIO (`firmware/esp32`) | Hardware-independent `calibration`, `protocol`, `safety_fsm`, `mqtt_queue` + ESP32 `esp-mqtt` HAL |

### MQTT Topic Contract (`QoS 1`)

- `agrisense/devices/{deviceId}/telemetry` - Sensor readings (`schemaVersion: 1`, `messageId`, `recordedAt`, `sensors`)
- `agrisense/devices/{deviceId}/status` - Online/offline lifecycle and retained LWT status
- `agrisense/devices/{deviceId}/commands` - Actuator `ON`/`OFF` commands with `commandId` and `maxDurationSec`
- `agrisense/devices/{deviceId}/acks` - Device command execution acknowledgements

---

## Screenshots and Visual Overview

### Live Greenhouse Dashboard (Sensor Cards and Controls)
![AgriSense Dashboard Overview](images/dashboard-overview.png)

### Live Dashboard Charts and Correlation
![AgriSense Dashboard Charts](images/dashboard-charts.png)

### Historical Analytics, Pump Timeline, and Water Usage Estimate
![AgriSense Analytics](images/analytics.png)

### Devices Management
![AgriSense Devices](images/devices.png)

### Automation Rules and Hysteresis Configuration
![AgriSense Automation](images/automation.png)

### Safety Alerts and Operator Acknowledgement
![AgriSense Alerts](images/alerts.png)

---

## Repository Structure

```text
.
├── apps/
│   ├── backend/          # NestJS REST API, Prisma schema/migrations, MQTT & WebSocket services
│   ├── frontend/         # Next.js 15 App Router dashboard, charts, and Vitest suite
│   └── simulator/        # Virtual ESP32 MQTT-TLS simulator
├── docs/                 # Complete technical, hardware, safety, and validation documentation
├── firmware/
│   └── esp32/            # ESP32 firmware (esp-mqtt QoS 1) and native C++ safety unit tests
├── images/               # Project screenshots and architecture diagrams
├── infra/
│   ├── mosquitto/        # Mosquitto TLS config, ACLs, cert generation, and auth init scripts
│   ├── postgres/         # PostgreSQL initialization scripts
│   └── scripts/          # Infrastructure verification script
├── docker-compose.infra.yml
├── .env.example          # Environment variable template (no real secrets)
└── package.json          # npm workspaces root scripts
```

---

## Local Setup and Running Instructions

### Prerequisites
- Docker Desktop (or Docker Engine + Docker Compose v2)
- Node.js 20+ and npm
- OpenSSL (for generating local development TLS certificates)

### 1. Configure Environment Variables
Copy `.env.example` to `.env` and replace all placeholder passwords and secrets with strong local values:

```bash
cp .env.example .env
```

Never commit `.env`, private keys, or `infra/mosquitto/config/pwfile`. All are excluded in `.gitignore`.

### 2. Install Dependencies and Build
```bash
npm install
npm run build
```

### 3. Generate Local TLS Certificates and MQTT Auth
```bash
./infra/mosquitto/scripts/generate-certs.sh
./infra/mosquitto/scripts/init-auth.sh
```

### 4. Start Infrastructure (PostgreSQL and Mosquitto)
```bash
docker compose -f docker-compose.infra.yml up -d
docker compose -f docker-compose.infra.yml ps
```

### 5. Run Database Migrations (First-Time Setup)
```bash
set -a && source .env && set +a
npx prisma migrate deploy --schema=apps/backend/prisma/schema.prisma
```

### 6. Start Application Services (Separate Terminals)
- **Terminal 1 (Backend on port `3001`):**
  ```bash
  set -a && source .env && set +a && npm --workspace=apps/backend run start:dev
  ```
- **Terminal 2 (Frontend on port `3000`):**
  ```bash
  npm --workspace=apps/frontend run dev
  ```
- **Terminal 3 (Virtual Simulator `esp32-greenhouse-01`):**
  ```bash
  set -a && source .env && set +a && npm --workspace=apps/simulator run start
  ```

Open `http://localhost:3000` in your browser, register or sign in, and monitor live telemetry.

### 7. Safe Shutdown (Preserves Database Data)
Stop the backend, frontend, and simulator terminals with `Ctrl+C`, then stop Docker containers without removing volumes:

```bash
docker compose -f docker-compose.infra.yml down
```

---

## Security and Safety Design

- **Transport and Broker Security:** MQTT runs over TLS on port `8883` with anonymous access disabled and per-device ACLs isolating each device's topics.
- **API and WebSocket Security:** Passwords hashed with Argon2/bcrypt, JWT bearer authentication, `ADMIN`/`OPERATOR`/`VIEWER` RBAC, and device ownership checks on REST and Socket.IO room subscriptions.
- **Physical Safety Gate:** `AGRISENSE_HARDWARE_CONFIRMED = 0` prevents accidental firmware compilation with unverified GPIO or relay polarity settings. Cloud safety rules are backed by independent edge `SafetyFsm` timers (`maxRuntimeSec`, cooldown, sensor-fault cutoff, and disconnect safe-OFF).

---

## Verification and Test Commands

Run hardware-independent builds and unit tests locally:

```bash
# Build backend, simulator, and frontend
npm run build

# Frontend unit tests (Vitest)
npm run test:frontend

# Backend unit tests (Jest)
npm run test:backend

# Native ESP32 C++ safety, protocol, and calibration tests
./firmware/esp32/run_native_tests.sh
```

To run backend E2E tests against live PostgreSQL and Mosquitto containers:

```bash
set -a && source .env && set +a && npm run test:e2e
```

---

## Documentation Index

Full technical, hardware, safety, and validation documentation is maintained in [docs/README.md](./docs/README.md), including:

- [docs/01-architecture.md](./docs/01-architecture.md) - System architecture and industry context
- [docs/02-data-flow.md](./docs/02-data-flow.md) - MQTT topics, payloads, and WebSocket events
- [docs/04-learning-and-models.md](./docs/04-learning-and-models.md) - Automation rules, safety state machine, and predictive roadmap
- [docs/06-validation-and-changelog.md](./docs/06-validation-and-changelog.md) - Chronological validation log and test evidence
- [docs/11-esp32-installation-guide.md](./docs/11-esp32-installation-guide.md) - Hardware setup, wiring, and PlatformIO guide
- [docs/14-wiring-safety-and-commissioning.md](./docs/14-wiring-safety-and-commissioning.md) - Pre-power checklist and unloaded commissioning steps
- [docs/18-final-integration-and-completion-report.md](./docs/18-final-integration-and-completion-report.md) - Final integration readiness report and demo walkthrough
