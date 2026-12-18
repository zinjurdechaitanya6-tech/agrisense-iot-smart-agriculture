import {
  ActuatorStateValue,
  ActuatorType,
  CommandSource,
  DeviceStatus,
} from '@prisma/client';
import { AutomationService } from './automation.service';

describe('AutomationService (Rules & Safety State Machine)', () => {
  const mockPrisma = {
    automationRule: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn() },
    actuatorState: { findMany: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
  };
  const mockDevices = { findOneForUser: jest.fn(), findByDeviceUid: jest.fn() };
  const mockActuators = { issueCommand: jest.fn().mockResolvedValue({ id: 'cmd-1' }) };
  const mockAlerts = {
    createAlert: jest.fn().mockResolvedValue({ alert: { id: 'a1' }, suppressed: false }),
    resolveByCategory: jest.fn().mockResolvedValue(1),
  };
  const mockRealtime = { emitToDevice: jest.fn() };

  let service: AutomationService;

  const baseDevice: any = {
    id: 'dev-uuid-1',
    deviceId: 'esp32-greenhouse-01',
    status: DeviceStatus.ONLINE,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AutomationService(
      mockPrisma as any,
      mockDevices as any,
      mockActuators as any,
      mockAlerts as any,
      mockRealtime as any,
    );
  });

  it('activates WATER_PUMP when soilMoisture < onThreshold and stops when >= offThreshold (hysteresis)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    mockPrisma.automationRule.findMany.mockResolvedValue([
      {
        id: 'r1',
        deviceId: baseDevice.id,
        actuatorType: ActuatorType.WATER_PUMP,
        enabled: true,
        onThreshold: 35,
        offThreshold: 50,
        maxRuntimeSec: 120,
        cooldownSec: 300,
        minHoldSec: 30,
        staleTimeoutSec: 60,
        schedule: null,
      },
    ]);

    // 1. Moisture 30% (< 35) while OFF -> ON
    mockPrisma.actuatorState.findMany.mockResolvedValue([]);
    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 30, temperature: 25, humidity: 60, lightIntensity: 10000, recordedAt: now },
      now,
    );
    expect(mockActuators.issueCommand).toHaveBeenCalledWith(
      expect.objectContaining({ actuator: ActuatorType.WATER_PUMP, action: ActuatorStateValue.ON }),
    );

    // 2. Moisture 42% (deadband between 35 and 50) while ON -> NO command
    jest.clearAllMocks();
    mockPrisma.actuatorState.findMany.mockResolvedValue([
      {
        id: 's1',
        actuatorType: ActuatorType.WATER_PUMP,
        reportedState: ActuatorStateValue.ON,
        lastChangedAt: new Date(now.getTime() - 40_000),
        cooldownUntil: null,
        manualOverrideUntil: null,
      },
    ]);
    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 42, temperature: 25, humidity: 60, lightIntensity: 10000, recordedAt: now },
      now,
    );
    expect(mockActuators.issueCommand).not.toHaveBeenCalled();

    // 3. Moisture 52% (>= 50) while ON -> OFF + cooldown set
    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 52, temperature: 25, humidity: 60, lightIntensity: 10000, recordedAt: now },
      now,
    );
    expect(mockActuators.issueCommand).toHaveBeenCalledWith(
      expect.objectContaining({ actuator: ActuatorType.WATER_PUMP, action: ActuatorStateValue.OFF }),
    );
  });

  it('enforces pump cooldown and max continuous runtime cutoff (even during manual override)', async () => {
    const now = new Date('2026-12-16T12:00:00.000Z');
    mockPrisma.automationRule.findMany.mockResolvedValue([
      {
        id: 'r1',
        deviceId: baseDevice.id,
        actuatorType: ActuatorType.WATER_PUMP,
        enabled: true,
        onThreshold: 35,
        offThreshold: 50,
        maxRuntimeSec: 120,
        cooldownSec: 300,
        minHoldSec: 10,
        staleTimeoutSec: 60,
        schedule: null,
      },
    ]);

    // Cooldown active -> blocks pump ON even at 20% moisture
    mockPrisma.actuatorState.findMany.mockResolvedValue([
      {
        id: 's1',
        actuatorType: ActuatorType.WATER_PUMP,
        reportedState: ActuatorStateValue.OFF,
        lastChangedAt: new Date(now.getTime() - 60_000),
        cooldownUntil: new Date(now.getTime() + 120_000),
        manualOverrideUntil: null,
      },
    ]);
    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 20, temperature: 25, humidity: 60, lightIntensity: 10000, recordedAt: now },
      now,
    );
    expect(mockActuators.issueCommand).not.toHaveBeenCalled();

    // Max runtime exceeded (130s >= 120s) -> forces OFF even with manualOverrideUntil active
    mockPrisma.actuatorState.findMany.mockResolvedValue([
      {
        id: 's1',
        actuatorType: ActuatorType.WATER_PUMP,
        reportedState: ActuatorStateValue.ON,
        lastChangedAt: new Date(now.getTime() - 130_000),
        cooldownUntil: null,
        manualOverrideUntil: new Date(now.getTime() + 300_000),
      },
    ]);
    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 20, temperature: 25, humidity: 60, lightIntensity: 10000, recordedAt: now },
      now,
    );
    expect(mockActuators.issueCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        actuator: ActuatorType.WATER_PUMP,
        action: ActuatorStateValue.OFF,
        reason: 'SAFETY_PUMP_MAX_RUNTIME_CUTOFF',
      }),
    );
    expect(mockAlerts.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'PUMP_MAX_RUNTIME' }),
    );
  });

  it('disables automatic activation on stale telemetry and cuts off actuators on invalid telemetry', async () => {
    const now = new Date('2026-12-16T12:05:00.000Z');
    const staleTime = new Date(now.getTime() - 120_000);
    mockPrisma.automationRule.findMany.mockResolvedValue([
      {
        id: 'r1',
        deviceId: baseDevice.id,
        actuatorType: ActuatorType.EXHAUST_FAN,
        enabled: true,
        onThreshold: 30,
        offThreshold: 26,
        maxRuntimeSec: 120,
        cooldownSec: 0,
        minHoldSec: 10,
        staleTimeoutSec: 60,
        schedule: null,
      },
    ]);
    mockPrisma.actuatorState.findMany.mockResolvedValue([]);

    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 45, temperature: 36, humidity: 50, lightIntensity: 10000, recordedAt: staleTime },
      now,
    );
    expect(mockActuators.issueCommand).not.toHaveBeenCalled();
    expect(mockAlerts.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'STALE_TELEMETRY' }),
    );

    // Invalid telemetry safety cutoff
    jest.clearAllMocks();
    mockDevices.findByDeviceUid.mockResolvedValue(baseDevice);
    mockPrisma.actuatorState.findMany.mockResolvedValue([
      { actuatorType: ActuatorType.WATER_PUMP, reportedState: ActuatorStateValue.ON },
    ]);
    await service.handleInvalidTelemetry(baseDevice.deviceId, 'soilMoisture out of range');
    expect(mockAlerts.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'SENSOR_MALFUNCTION' }),
    );
    expect(mockActuators.issueCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        actuator: ActuatorType.WATER_PUMP,
        action: ActuatorStateValue.OFF,
        source: CommandSource.AUTOMATION,
      }),
    );
  });

  it('respects GROW_LIGHT schedule window and turns OFF outside schedule', async () => {
    const outsideHour = new Date('2026-12-16T22:00:00.000Z');
    mockPrisma.automationRule.findMany.mockResolvedValue([
      {
        id: 'r3',
        deviceId: baseDevice.id,
        actuatorType: ActuatorType.GROW_LIGHT,
        enabled: true,
        onThreshold: 3000,
        offThreshold: 6000,
        maxRuntimeSec: 600,
        cooldownSec: 0,
        minHoldSec: 0,
        staleTimeoutSec: 60,
        schedule: { startHour: 6, endHour: 20 },
      },
    ]);
    mockPrisma.actuatorState.findMany.mockResolvedValue([
      {
        id: 's3',
        actuatorType: ActuatorType.GROW_LIGHT,
        reportedState: ActuatorStateValue.ON,
        lastChangedAt: new Date(outsideHour.getTime() - 60_000),
        cooldownUntil: null,
        manualOverrideUntil: null,
      },
    ]);

    await service.evaluateOnTelemetry(
      baseDevice,
      { soilMoisture: 45, temperature: 24, humidity: 60, lightIntensity: 500, recordedAt: outsideHour },
      outsideHour,
    );
    expect(mockActuators.issueCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        actuator: ActuatorType.GROW_LIGHT,
        action: ActuatorStateValue.OFF,
        reason: 'AUTO_OUTSIDE_LIGHT_SCHEDULE',
      }),
    );
  });
});
