import * as crypto from 'crypto';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as mqtt from 'mqtt';
import * as path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

export type FaultMode =
  | 'none'
  | 'invalid-sensor'
  | 'stuck-sensor'
  | 'network-drop'
  | 'delayed'
  | 'ack-timeout'
  | 'actuator-failure';

export interface SimulatorConfig {
  deviceId: string;
  mqttUsername: string;
  mqttPassword: string;
  brokerHost: string;
  brokerPort: number;
  caCertPath: string;
  intervalMs: number;
  speed: number;
  fault: FaultMode;
  count: number | null;
  noiseAmp: number;
  initialSoilMoisture: number;
  initialTemperature: number;
  initialHumidity: number;
  initialLightIntensity: number;
}

export interface ActuatorStateMap {
  WATER_PUMP: 'ON' | 'OFF';
  EXHAUST_FAN: 'ON' | 'OFF';
  GROW_LIGHT: 'ON' | 'OFF';
}

export interface SensorState {
  soilMoisture: number;
  temperature: number;
  humidity: number;
  lightIntensity: number;
  simMinutes: number;
  actuators: ActuatorStateMap;
}

export interface IncomingCommand {
  schemaVersion: number;
  commandId: string;
  deviceId: string;
  actuator: keyof ActuatorStateMap;
  desiredState: 'ON' | 'OFF';
  maxDurationSec?: number;
  issuedAt: string;
}

export function parseArgs(argv: string[]): Partial<SimulatorConfig> {
  const result: Partial<SimulatorConfig> = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === '--device-id' && next) {
      result.deviceId = next;
      i++;
    } else if (arg === '--interval' && next) {
      result.intervalMs = Number(next);
      i++;
    } else if (arg === '--speed' && next) {
      result.speed = Number(next);
      i++;
    } else if (arg === '--fault' && next) {
      result.fault = next as FaultMode;
      i++;
    } else if (arg === '--count' && next) {
      result.count = Number(next);
      i++;
    } else if (arg === '--once') {
      result.count = 1;
    } else if (arg === '--noise' && next) {
      result.noiseAmp = Number(next);
      i++;
    } else if (arg === '--moisture' && next) {
      result.initialSoilMoisture = Number(next);
      i++;
    } else if (arg === '--temp' && next) {
      result.initialTemperature = Number(next);
      i++;
    } else if (arg === '--light' && next) {
      result.initialLightIntensity = Number(next);
      i++;
    }
  }
  return result;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function stepEnvironment(
  state: SensorState,
  dtSec: number,
  noiseAmp: number,
  fault: FaultMode,
): {
  state: SensorState;
  sensors: { soilMoisture: number; temperature: number; humidity: number; lightIntensity: number };
} {
  if (fault === 'stuck-sensor') {
    return {
      state,
      sensors: {
        soilMoisture: round2(state.soilMoisture),
        temperature: round2(state.temperature),
        humidity: round2(state.humidity),
        lightIntensity: Math.round(state.lightIntensity),
      },
    };
  }

  const nextMinutes = (state.simMinutes + dtSec / 60) % (24 * 60);
  const hour = nextMinutes / 60;

  // Day/night solar cycle + supplemental grow light (+8000 lux when ON)
  const solarPhase = Math.sin(((hour - 6) / 12) * Math.PI);
  const baseLight = solarPhase > 0 ? solarPhase * 45000 : 0;
  const growLightContribution = state.actuators.GROW_LIGHT === 'ON' ? 8000 : 0;
  const lightNoise = (Math.random() - 0.5) * 2 * noiseAmp * 150;
  const lightIntensity = Math.round(
    clamp(baseLight + growLightContribution + lightNoise, 0, 150000),
  );

  // Diurnal temperature + exhaust fan cooling toward 22C when ON
  const ambientTemp = 26 + 7 * Math.sin(((hour - 8) / 24) * 2 * Math.PI);
  const tempTarget = state.actuators.EXHAUST_FAN === 'ON' ? Math.min(ambientTemp, 22) : ambientTemp;
  const tempRate = state.actuators.EXHAUST_FAN === 'ON' ? 0.35 : 0.2;
  const tempNoise = (Math.random() - 0.5) * 2 * noiseAmp * 0.3;
  const temperature = round2(
    clamp(state.temperature + (tempTarget - state.temperature) * tempRate + tempNoise, -20, 80),
  );

  // Humidity inversely correlated with temperature
  const humidityTarget = clamp(82 - (temperature - 18) * 2.2, 25, 95);
  const humidityNoise = (Math.random() - 0.5) * 2 * noiseAmp * 0.6;
  const humidity = round2(
    clamp(state.humidity + (humidityTarget - state.humidity) * 0.25 + humidityNoise, 0, 100),
  );

  // Soil moisture: evaporation vs active WATER_PUMP irrigation recovery
  const evapRatePerSec = 0.015 + Math.max(0, (temperature - 20) * 0.002);
  const deltaMoisture =
    state.actuators.WATER_PUMP === 'ON' ? 1.2 * dtSec : -evapRatePerSec * dtSec;
  const moistureNoise = (Math.random() - 0.5) * 2 * noiseAmp * 0.15;
  const soilMoisture = round2(clamp(state.soilMoisture + deltaMoisture + moistureNoise, 0, 100));

  const nextState: SensorState = {
    soilMoisture,
    temperature,
    humidity,
    lightIntensity,
    simMinutes: nextMinutes,
    actuators: state.actuators,
  };

  if (fault === 'invalid-sensor') {
    return {
      state: nextState,
      sensors: {
        soilMoisture: -999,
        temperature,
        humidity,
        lightIntensity,
      },
    };
  }

  return {
    state: nextState,
    sensors: {
      soilMoisture,
      temperature,
      humidity,
      lightIntensity,
    },
  };
}

export function buildConfig(overrides: Partial<SimulatorConfig>): SimulatorConfig {
  const deviceId =
    overrides.deviceId ||
    process.env.SIM_DEVICE_ID ||
    process.env.MQTT_DEVICE_ID ||
    'esp32-greenhouse-01';
  const isDevice2 = deviceId === (process.env.MQTT_DEVICE_02_ID || 'esp32-greenhouse-02');
  const mqttPassword = isDevice2
    ? process.env.MQTT_DEVICE_02_PASSWORD || ''
    : process.env.MQTT_DEVICE_PASSWORD || '';

  const caRaw = process.env.MQTT_CA_CERT_PATH || '../../infra/mosquitto/certs/ca.crt';
  const caCandidates = [
    path.resolve(process.cwd(), caRaw),
    path.resolve(process.cwd(), 'infra/mosquitto/certs/ca.crt'),
    path.resolve(__dirname, '../../../infra/mosquitto/certs/ca.crt'),
  ];
  const resolvedCa = caCandidates.find((p) => fs.existsSync(p)) || caCandidates[0];

  return {
    deviceId,
    mqttUsername: deviceId,
    mqttPassword,
    brokerHost: process.env.MQTT_BROKER_HOST || 'localhost',
    brokerPort: Number(process.env.MQTT_BROKER_PORT || '8883'),
    caCertPath: resolvedCa,
    intervalMs: overrides.intervalMs ?? Number(process.env.SIM_INTERVAL_MS || '5000'),
    speed: overrides.speed ?? Number(process.env.SIM_SPEED || '1'),
    fault: overrides.fault ?? 'none',
    count: overrides.count ?? null,
    noiseAmp: overrides.noiseAmp ?? 1,
    initialSoilMoisture: overrides.initialSoilMoisture ?? 45,
    initialTemperature: overrides.initialTemperature ?? 25,
    initialHumidity: overrides.initialHumidity ?? 62,
    initialLightIntensity: overrides.initialLightIntensity ?? 12000,
  };
}

export function validateCommand(deviceId: string, raw: unknown): IncomingCommand | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const cmd = raw as Partial<IncomingCommand>;
  if (
    cmd.schemaVersion !== 1 ||
    typeof cmd.commandId !== 'string' ||
    cmd.deviceId !== deviceId ||
    (cmd.actuator !== 'WATER_PUMP' &&
      cmd.actuator !== 'EXHAUST_FAN' &&
      cmd.actuator !== 'GROW_LIGHT') ||
    (cmd.desiredState !== 'ON' && cmd.desiredState !== 'OFF')
  ) {
    return null;
  }
  return cmd as IncomingCommand;
}

async function main() {
  const cli = parseArgs(process.argv.slice(2));
  const cfg = buildConfig(cli);

  if (!cfg.mqttPassword) {
    console.error(`[Simulator] Missing MQTT password for device "${cfg.deviceId}" in environment.`);
    process.exit(1);
  }
  if (!fs.existsSync(cfg.caCertPath)) {
    console.error(`[Simulator] CA certificate not found at ${cfg.caCertPath}`);
    process.exit(1);
  }

  const ca = fs.readFileSync(cfg.caCertPath);
  const statusTopic = `agrisense/devices/${cfg.deviceId}/status`;
  const telemetryTopic = `agrisense/devices/${cfg.deviceId}/telemetry`;
  const commandsTopic = `agrisense/devices/${cfg.deviceId}/commands`;
  const acksTopic = `agrisense/devices/${cfg.deviceId}/acks`;

  let envState: SensorState = {
    soilMoisture: cfg.initialSoilMoisture,
    temperature: cfg.initialTemperature,
    humidity: cfg.initialHumidity,
    lightIntensity: cfg.initialLightIntensity,
    simMinutes: 10 * 60,
    actuators: {
      WATER_PUMP: 'OFF',
      EXHAUST_FAN: 'OFF',
      GROW_LIGHT: 'OFF',
    },
  };

  console.log(
    `[Simulator] Connecting device "${cfg.deviceId}" to mqtts://${cfg.brokerHost}:${cfg.brokerPort} (interval=${cfg.intervalMs}ms, speed=${cfg.speed}x, fault=${cfg.fault})`,
  );

  const client = mqtt.connect(`mqtts://${cfg.brokerHost}:${cfg.brokerPort}`, {
    clientId: `sim-${cfg.deviceId}-${process.pid}`,
    username: cfg.mqttUsername,
    password: cfg.mqttPassword,
    ca,
    rejectUnauthorized: true,
    clean: true,
    reconnectPeriod: 3000,
    will: {
      topic: statusTopic,
      payload: JSON.stringify({
        deviceId: cfg.deviceId,
        status: 'offline',
        timestamp: new Date().toISOString(),
      }),
      qos: 1,
      retain: true,
    },
  });

  let timer: NodeJS.Timeout | null = null;
  let sentCount = 0;
  let droppedOnce = false;

  const publishReading = async () => {
    if (cfg.fault === 'delayed') {
      await new Promise((r) => setTimeout(r, Math.min(cfg.intervalMs, 2000)));
    }

    if (cfg.fault === 'network-drop' && !droppedOnce && sentCount === 1) {
      droppedOnce = true;
      console.warn('[Simulator] Fault injected: simulating abrupt network drop & reconnect...');
      client.stream.destroy();
      return;
    }

    const dtSec = (cfg.intervalMs / 1000) * cfg.speed;
    const stepped = stepEnvironment(envState, dtSec, cfg.noiseAmp, cfg.fault);
    envState = stepped.state;

    const payload = {
      schemaVersion: 1,
      deviceId: cfg.deviceId,
      messageId: crypto.randomUUID(),
      recordedAt: new Date().toISOString(),
      sensors: stepped.sensors,
      actuators: envState.actuators,
    };

    client.publish(telemetryTopic, JSON.stringify(payload), { qos: 1 }, (err) => {
      if (err) {
        console.error(`[Simulator] Telemetry publish error: ${err.message}`);
        return;
      }
      sentCount++;
      console.log(
        `[Simulator] Published #${sentCount}: moisture=${payload.sensors.soilMoisture}% temp=${payload.sensors.temperature}C light=${payload.sensors.lightIntensity}lux actuators=${JSON.stringify(envState.actuators)}`,
      );
      if (cfg.count !== null && sentCount >= cfg.count) {
        void shutdown();
      }
    });
  };

  client.on('message', (topic, messageBuffer) => {
    if (topic !== commandsTopic) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(messageBuffer.toString('utf8'));
    } catch {
      console.warn('[Simulator] Received invalid JSON command');
      return;
    }

    const cmd = validateCommand(cfg.deviceId, parsed);
    if (!cmd) {
      console.warn('[Simulator] Rejected invalid command contract');
      return;
    }

    console.log(
      `[Simulator] Received command ${cmd.commandId}: ${cmd.actuator} -> ${cmd.desiredState}`,
    );

    if (cfg.fault === 'ack-timeout') {
      console.warn(`[Simulator] Fault injected: dropping ack for ${cmd.commandId}`);
      return;
    }

    if (cfg.fault === 'actuator-failure') {
      const failAck = {
        schemaVersion: 1,
        commandId: cmd.commandId,
        deviceId: cfg.deviceId,
        actuator: cmd.actuator,
        reportedState: envState.actuators[cmd.actuator],
        acknowledgedAt: new Date().toISOString(),
        success: false,
        error: 'Simulated relay hardware fault',
      };
      client.publish(acksTopic, JSON.stringify(failAck), { qos: 1 });
      return;
    }

    envState.actuators[cmd.actuator] = cmd.desiredState;

    const ack = {
      schemaVersion: 1,
      commandId: cmd.commandId,
      deviceId: cfg.deviceId,
      actuator: cmd.actuator,
      reportedState: envState.actuators[cmd.actuator],
      acknowledgedAt: new Date().toISOString(),
      success: true,
      error: null,
    };

    client.publish(acksTopic, JSON.stringify(ack), { qos: 1 }, (err) => {
      if (err) {
        console.error(`[Simulator] Failed to publish ack: ${err.message}`);
      } else {
        console.log(`[Simulator] Acked ${cmd.commandId}: ${cmd.actuator}=${ack.reportedState}`);
      }
    });
  });

  const shutdown = async () => {
    if (timer) clearInterval(timer);
    console.log(`[Simulator] Gracefully shutting down "${cfg.deviceId}"...`);
    await new Promise<void>((resolve) => {
      client.publish(
        statusTopic,
        JSON.stringify({
          deviceId: cfg.deviceId,
          status: 'offline',
          timestamp: new Date().toISOString(),
        }),
        { qos: 1, retain: true },
        () => client.end(false, {}, () => resolve()),
      );
    });
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());

  client.on('connect', () => {
    console.log(`[Simulator] Connected to MQTT TLS broker as "${cfg.deviceId}"`);
    client.subscribe(commandsTopic, { qos: 1 }, (err) => {
      if (err) console.error(`[Simulator] Failed to subscribe to ${commandsTopic}: ${err.message}`);
    });
    client.publish(
      statusTopic,
      JSON.stringify({
        deviceId: cfg.deviceId,
        status: 'online',
        timestamp: new Date().toISOString(),
      }),
      { qos: 1, retain: true },
    );

    if (!timer) {
      void publishReading();
      if (cfg.count === null || cfg.count > 1) {
        timer = setInterval(() => void publishReading(), cfg.intervalMs);
      }
    }
  });

  client.on('reconnect', () => console.warn('[Simulator] Reconnecting to MQTT broker...'));
  client.on('error', (err) => console.error(`[Simulator] MQTT error: ${err.message}`));
}

if (require.main === module) {
  void main();
}
