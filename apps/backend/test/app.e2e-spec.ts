import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as mqtt from 'mqtt';
import * as path from 'path';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { MqttService } from '../src/mqtt/mqtt.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('AgriSense M2 End-to-End (Real PostgreSQL + Real Mosquitto TLS)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let mqttService: MqttService;

  const testEmail = `e2e-${Date.now()}@agrisense.local`;
  const otherEmail = `e2e-other-${Date.now()}@agrisense.local`;
  const testPassword = 'TestPassword123!';
  const deviceUid = process.env.MQTT_DEVICE_ID || 'esp32-greenhouse-01';
  let token = '';
  let otherToken = '';
  let createdDeviceUuid = '';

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
    await app.init();

    prisma = app.get(PrismaService);
    mqttService = app.get(MqttService);

    // Wait briefly for MqttService TLS connection
    for (let i = 0; i < 20 && !mqttService.isConnected(); i++) {
      await new Promise((r) => setTimeout(r, 250));
    }
    expect(mqttService.isConnected()).toBe(true);
  }, 20000);

  afterAll(async () => {
    // Clean up only the E2E test records created in this run
    if (prisma) {
      await prisma.device.deleteMany({ where: { deviceId: deviceUid } });
      await prisma.user.deleteMany({ where: { email: { in: [testEmail, otherEmail] } } });
    }
    if (app) {
      await app.close();
    }
  });

  it('1. Registers users, logs in, and rejects unauthenticated telemetry access', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: testEmail, password: testPassword, name: 'E2E Owner' })
      .expect(201);
    expect(regRes.body.accessToken).toBeDefined();

    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: testEmail, password: testPassword })
      .expect(200);
    token = loginRes.body.accessToken;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(meRes.body.email).toBe(testEmail);

    const otherReg = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: otherEmail, password: testPassword, name: 'Other User' })
      .expect(201);
    otherToken = otherReg.body.accessToken;

    await request(app.getHttpServer())
      .get(`/api/v1/devices/${deviceUid}/telemetry/latest`)
      .expect(401);
  });

  it('2. Registers test device and enforces ownership across users', async () => {
    // Ensure clean slate if a previous aborted run left the deviceId
    await prisma.device.deleteMany({ where: { deviceId: deviceUid } });

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${token}`)
      .send({
        deviceId: deviceUid,
        name: 'E2E Greenhouse 01',
        location: 'Test Bay 1',
      })
      .expect(201);

    createdDeviceUuid = createRes.body.id;
    expect(createRes.body.deviceId).toBe(deviceUid);

    // Owner can list and read
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(listRes.body.some((d: any) => d.id === createdDeviceUuid)).toBe(true);

    // Another user cannot access
    await request(app.getHttpServer())
      .get(`/api/v1/devices/${createdDeviceUuid}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);
  });

  it('3. Publishes telemetry over MQTT TLS, ingests, rejects invalid, deduplicates QoS 1, and serves latest & history', async () => {
    const caPath = path.resolve(
      process.cwd(),
      process.env.MQTT_CA_CERT_PATH || '../../infra/mosquitto/certs/ca.crt',
    );
    const ca = fs.readFileSync(caPath);
    const host = process.env.MQTT_BROKER_HOST || 'localhost';
    const port = Number(process.env.MQTT_BROKER_PORT || '8883');
    const devicePassword = process.env.MQTT_DEVICE_PASSWORD;
    expect(devicePassword).toBeDefined();

    const simClient = mqtt.connect(`mqtts://${host}:${port}`, {
      clientId: `e2e-sim-${Date.now()}`,
      username: deviceUid,
      password: devicePassword,
      ca,
      rejectUnauthorized: true,
    });

    await new Promise<void>((resolve, reject) => {
      simClient.once('connect', () => resolve());
      simClient.once('error', (err) => reject(err));
    });

    const msgId = `e2e-msg-${crypto.randomUUID()}`;
    const validPayload = {
      schemaVersion: 1,
      deviceId: deviceUid,
      messageId: msgId,
      recordedAt: new Date().toISOString(),
      sensors: {
        soilMoisture: 46.8,
        temperature: 25.4,
        humidity: 63.5,
        lightIntensity: 18400,
      },
    };

    // Publish valid reading + duplicate + invalid reading
    await new Promise<void>((resolve, reject) => {
      simClient.publish(
        `agrisense/devices/${deviceUid}/telemetry`,
        JSON.stringify(validPayload),
        { qos: 1 },
        (err) => (err ? reject(err) : resolve()),
      );
    });
    // Duplicate messageId
    await new Promise<void>((resolve, reject) => {
      simClient.publish(
        `agrisense/devices/${deviceUid}/telemetry`,
        JSON.stringify(validPayload),
        { qos: 1 },
        (err) => (err ? reject(err) : resolve()),
      );
    });
    // Invalid sensor value (-999)
    await new Promise<void>((resolve, reject) => {
      simClient.publish(
        `agrisense/devices/${deviceUid}/telemetry`,
        JSON.stringify({
          ...validPayload,
          messageId: `e2e-bad-${crypto.randomUUID()}`,
          sensors: { ...validPayload.sensors, soilMoisture: -999 },
        }),
        { qos: 1 },
        (err) => (err ? reject(err) : resolve()),
      );
    });

    await new Promise<void>((resolve) => simClient.end(false, {}, () => resolve()));

    // Wait briefly for async DB ingestion
    await new Promise((r) => setTimeout(r, 800));

    // Verify latest reading
    const latestRes = await request(app.getHttpServer())
      .get(`/api/v1/devices/${createdDeviceUuid}/telemetry/latest`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(latestRes.body.messageId).toBe(msgId);
    expect(latestRes.body.sensors.soilMoisture).toBe(46.8);

    // Verify history count === 1 (duplicate ignored, invalid rejected)
    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/devices/${createdDeviceUuid}/telemetry?page=1&limit=10`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(historyRes.body.total).toBe(1);
    expect(historyRes.body.items).toHaveLength(1);

    // Verify another user cannot read telemetry
    await request(app.getHttpServer())
      .get(`/api/v1/devices/${createdDeviceUuid}/telemetry/latest`)
      .set('Authorization', `Bearer ${otherToken}`)
      .expect(403);
  }, 20000);
});
