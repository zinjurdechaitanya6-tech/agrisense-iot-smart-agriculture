import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ActuatorType } from '@prisma/client';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as mqtt from 'mqtt';
import * as path from 'path';
import { io, Socket } from 'socket.io-client';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { MqttService } from '../src/mqtt/mqtt.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('AgriSense M3 End-to-End (Automation + Actuators + MQTT Acks + Alerts + WebSockets)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mqttService: MqttService;
  let simClient: mqtt.MqttClient;
  let wsClient: Socket;
  let otherWsClient: Socket;

  const ownerEmail = `m3-owner-${Date.now()}@agrisense.local`;
  const otherEmail = `m3-other-${Date.now()}@agrisense.local`;
  const password = 'TestPassword123!';
  const deviceUid = process.env.MQTT_DEVICE_ID || 'esp32-greenhouse-01';
  let ownerToken = '';
  let otherToken = '';
  let deviceUuid = '';
  let baseUrl = '';

  const simActuators: Record<string, 'ON' | 'OFF'> = {
    WATER_PUMP: 'OFF',
    EXHAUST_FAN: 'OFF',
    GROW_LIGHT: 'OFF',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.listen(0);
    const addr = app.getHttpServer().address();
    baseUrl = `http://127.0.0.1:${addr.port}`;

    prisma = app.get(PrismaService);
    mqttService = app.get(MqttService);

    for (let i = 0; i < 20 && !mqttService.isConnected(); i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    expect(mqttService.isConnected()).toBe(true);

    // Connect simulated device over TLS 8883
    const caPath = path.resolve(
      process.cwd(),
      process.env.MQTT_CA_CERT_PATH || '../../infra/mosquitto/certs/ca.crt',
    );
    simClient = mqtt.connect(
      `mqtts://${process.env.MQTT_BROKER_HOST || 'localhost'}:${process.env.MQTT_BROKER_PORT || '8883'}`,
      {
        clientId: `m3-e2e-sim-${Date.now()}`,
        username: deviceUid,
        password: process.env.MQTT_DEVICE_PASSWORD,
        ca: fs.readFileSync(caPath),
        rejectUnauthorized: true,
      },
    );

    await new Promise<void>((resolve, reject) => {
      simClient.once('connect', () => {
        simClient.subscribe(`agrisense/devices/${deviceUid}/commands`, { qos: 1 }, () => resolve());
      });
      simClient.once('error', reject);
    });

    // Simulator handles commands and publishes acks
    simClient.on('message', (topic, buf) => {
      if (topic !== `agrisense/devices/${deviceUid}/commands`) return;
      const cmd = JSON.parse(buf.toString('utf8'));
      simActuators[cmd.actuator] = cmd.desiredState;
      simClient.publish(
        `agrisense/devices/${deviceUid}/acks`,
        JSON.stringify({
          schemaVersion: 1,
          commandId: cmd.commandId,
          deviceId: deviceUid,
          actuator: cmd.actuator,
          reportedState: simActuators[cmd.actuator],
          acknowledgedAt: new Date().toISOString(),
          success: true,
          error: null,
        }),
        { qos: 1 },
      );
    });
  }, 25000);

  afterAll(async () => {
    if (wsClient) wsClient.disconnect();
    if (otherWsClient) otherWsClient.disconnect();
    if (simClient) {
      await new Promise<void>((resolve) => simClient.end(false, {}, () => resolve()));
    }
    if (prisma) {
      await prisma.device.deleteMany({ where: { deviceId: deviceUid } });
      await prisma.user.deleteMany({ where: { email: { in: [ownerEmail, otherEmail] } } });
    }
    if (app) await app.close();
  });

  async function publishTelemetry(sensors: {
    soilMoisture: number;
    temperature: number;
    humidity: number;
    lightIntensity: number;
  }) {
    await new Promise<void>((resolve, reject) => {
      simClient.publish(
        `agrisense/devices/${deviceUid}/telemetry`,
        JSON.stringify({
          schemaVersion: 1,
          deviceId: deviceUid,
          messageId: `m3-${crypto.randomUUID()}`,
          recordedAt: new Date().toISOString(),
          sensors,
        }),
        { qos: 1 },
        (err) => (err ? reject(err) : resolve()),
      );
    });
  }

  it('1. Sets up users, device, WebSocket auth/isolation, and automation rules', async () => {
    const r1 = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: ownerEmail, password, name: 'M3 Owner' })
      .expect(201);
    ownerToken = r1.body.accessToken;

    const r2 = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: otherEmail, password, name: 'M3 Other' })
      .expect(201);
    otherToken = r2.body.accessToken;

    await prisma.device.deleteMany({ where: { deviceId: deviceUid } });
    const devRes = await request(app.getHttpServer())
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ deviceId: deviceUid, name: 'M3 Greenhouse' })
      .expect(201);
    deviceUuid = devRes.body.id;

    // Create 3 automation rules (minHoldSec=0, cooldownSec=0 for fast deterministic E2E test)
    await request(app.getHttpServer())
      .post(`/api/v1/devices/${deviceUuid}/automation-rules`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        actuatorType: ActuatorType.WATER_PUMP,
        cropType: 'tomato',
        onThreshold: 35,
        offThreshold: 50,
        maxRuntimeSec: 120,
        cooldownSec: 0,
        minHoldSec: 0,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/devices/${deviceUuid}/automation-rules`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        actuatorType: ActuatorType.EXHAUST_FAN,
        onThreshold: 30,
        offThreshold: 26,
        minHoldSec: 0,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/devices/${deviceUuid}/automation-rules`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        actuatorType: ActuatorType.GROW_LIGHT,
        onThreshold: 3000,
        offThreshold: 6000,
        minHoldSec: 0,
      })
      .expect(201);

    // Connect authenticated WebSockets and verify cross-user isolation
    wsClient = io(`${baseUrl}/realtime`, { auth: { token: ownerToken } });
    await new Promise<void>((resolve) => wsClient.once('connect', () => resolve()));
    const subAck = await new Promise<any>((resolve) =>
      wsClient.emit('subscribe:device', { deviceId: deviceUid }, resolve),
    );
    expect(subAck.subscribed).toBe(true);

    otherWsClient = io(`${baseUrl}/realtime`, { auth: { token: otherToken } });
    await new Promise<void>((resolve) => otherWsClient.once('connect', () => resolve()));
    const otherAck = await new Promise<any>((resolve) =>
      otherWsClient.emit('subscribe:device', { deviceId: deviceUid }, resolve),
    );
    expect(otherAck.subscribed).toBe(false);
  });

  it('2. Executes closed-loop Pump, Fan, and Grow Light automation + WebSocket + Alerts', async () => {
    const actuatorEvents: any[] = [];
    wsClient.on('actuator:update', (ev) => actuatorEvents.push(ev));

    // Trigger all 3 ON: dry (25%), hot (33C), dark (1000 lux)
    await publishTelemetry({
      soilMoisture: 25,
      temperature: 33,
      humidity: 60,
      lightIntensity: 1000,
    });
    await new Promise((r) => setTimeout(r, 1200));

    expect(simActuators.WATER_PUMP).toBe('ON');
    expect(simActuators.EXHAUST_FAN).toBe('ON');
    expect(simActuators.GROW_LIGHT).toBe('ON');
    expect(actuatorEvents.length).toBeGreaterThanOrEqual(3);

    // Trigger all 3 OFF: recovered moisture (55%), cooled (24C), bright (9000 lux)
    await publishTelemetry({
      soilMoisture: 55,
      temperature: 24,
      humidity: 65,
      lightIntensity: 9000,
    });
    await new Promise((r) => setTimeout(r, 1200));

    expect(simActuators.WATER_PUMP).toBe('OFF');
    expect(simActuators.EXHAUST_FAN).toBe('OFF');
    expect(simActuators.GROW_LIGHT).toBe('OFF');

    // Verify DB actuator states & alerts API
    const statesRes = await request(app.getHttpServer())
      .get(`/api/v1/devices/${deviceUuid}/actuators`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(statesRes.body.states).toHaveLength(3);

    const alertsRes = await request(app.getHttpServer())
      .get(`/api/v1/alerts?deviceId=${deviceUid}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(alertsRes.body.length).toBeGreaterThanOrEqual(1);

    // Acknowledge an alert
    await request(app.getHttpServer())
      .patch(`/api/v1/alerts/${alertsRes.body[0].id}/acknowledge`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Cross-user manual control forbidden
    await request(app.getHttpServer())
      .post(`/api/v1/devices/${deviceUuid}/actuators/WATER_PUMP/manual`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ action: 'ON' })
      .expect(403);

    // Owner manual control succeeds
    const manualRes = await request(app.getHttpServer())
      .post(`/api/v1/devices/${deviceUuid}/actuators/WATER_PUMP/manual`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ action: 'ON', reason: 'E2E Manual Test' })
      .expect(201);
    expect(manualRes.body.source).toBe('MANUAL');
  }, 20000);
});
