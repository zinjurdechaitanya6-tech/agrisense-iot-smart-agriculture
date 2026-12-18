import { Prisma } from '@prisma/client';
import { TelemetryService } from './telemetry.service';

describe('TelemetryService', () => {
  const mockPrisma = {
    $transaction: jest.fn(),
    sensorReading: { create: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    actuatorCommand: { findMany: jest.fn() },
    device: { update: jest.fn() },
  };
  const mockDevicesService = {
    findByDeviceUid: jest.fn(),
    findOneForUser: jest.fn(),
  };

  let service: TelemetryService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new TelemetryService(mockPrisma as any, mockDevicesService as any);
  });

  const validPayload = {
    schemaVersion: 1,
    deviceId: 'esp32-greenhouse-01',
    messageId: 'msg-001',
    recordedAt: '2026-12-16T12:00:00.000Z',
    sensors: {
      soilMoisture: 44.2,
      temperature: 26.5,
      humidity: 60.1,
      lightIntensity: 15000,
    },
  };

  it('validates a well-formed telemetry payload', () => {
    const res = service.validatePayload('esp32-greenhouse-01', validPayload);
    expect(res.valid).toBe(true);
  });

  it('rejects out-of-range sensor values without replacing with defaults', async () => {
    const bad = {
      ...validPayload,
      sensors: { ...validPayload.sensors, soilMoisture: -10 },
    };
    const res = await service.ingestTelemetry('esp32-greenhouse-01', bad);
    expect(res.status).toBe('rejected');
    expect(res.reason).toContain('soilMoisture');
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects mismatched deviceId between topic and payload', async () => {
    const res = await service.ingestTelemetry('esp32-greenhouse-02', validPayload);
    expect(res.status).toBe('rejected');
    expect(res.reason).toContain('deviceId');
  });

  it('handles duplicate QoS 1 messages safely (P2002)', async () => {
    mockDevicesService.findByDeviceUid.mockResolvedValue({
      id: 'db-device-uuid',
      deviceId: 'esp32-greenhouse-01',
    });
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.5.0',
    });
    mockPrisma.$transaction.mockRejectedValue(p2002);

    const res = await service.ingestTelemetry('esp32-greenhouse-01', validPayload);
    expect(res.status).toBe('duplicate');
  });

  it('aggregates daily analytics, pump timeline, and distinguishes estimated water usage from measured', async () => {
    mockDevicesService.findOneForUser.mockResolvedValue({
      id: 'dev-uuid',
      deviceId: 'esp32-greenhouse-01',
    });
    const t1 = new Date('2026-12-18T10:15:00.000Z');
    const t2 = new Date('2026-12-18T10:45:00.000Z');
    mockPrisma.sensorReading.findMany.mockResolvedValue([
      {
        id: BigInt(1),
        deviceId: 'dev-uuid',
        messageId: 'm1',
        schemaVersion: 1,
        soilMoisture: 30,
        temperature: 26,
        humidity: 60,
        lightIntensity: 10000,
        recordedAt: t1,
        ingestedAt: t1,
      },
      {
        id: BigInt(2),
        deviceId: 'dev-uuid',
        messageId: 'm2',
        schemaVersion: 1,
        soilMoisture: 50,
        temperature: 28,
        humidity: 56,
        lightIntensity: 14000,
        recordedAt: t2,
        ingestedAt: t2,
      },
    ]);
    mockPrisma.actuatorCommand.findMany.mockResolvedValue([
      {
        id: 'cmd-on',
        action: 'ON',
        source: 'AUTOMATION',
        reason: 'SOIL_LOW',
        maxDurationSec: 120,
        issuedAt: new Date('2026-12-18T10:20:00.000Z'),
        ackedAt: new Date('2026-12-18T10:20:00.000Z'),
      },
      {
        id: 'cmd-off',
        action: 'OFF',
        source: 'AUTOMATION',
        reason: 'SOIL_TARGET',
        maxDurationSec: null,
        issuedAt: new Date('2026-12-18T10:21:00.000Z'),
        ackedAt: new Date('2026-12-18T10:21:00.000Z'),
      },
    ]);

    const res = await service.getAnalytics(
      'esp32-greenhouse-01',
      { id: 'u1', role: 'OPERATOR' } as any,
      { view: 'daily', estimatedFlowLpm: 2 },
    );

    expect(res.totalReadings).toBe(2);
    expect(res.buckets).toHaveLength(1);
    expect(res.buckets[0].avgSoilMoisture).toBe(40);
    expect(res.pumpTimeline).toHaveLength(1);
    expect(res.pumpTimeline[0].durationSec).toBe(60);
    expect(res.waterUsage.measurementAvailable).toBe(false);
    expect(res.waterUsage.measuredLiters).toBeNull();
    expect(res.waterUsage.isEstimate).toBe(true);
    expect(res.waterUsage.estimatedLiters).toBe(2);
  });
});
