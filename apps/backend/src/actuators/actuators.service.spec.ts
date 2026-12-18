import { ConflictException } from '@nestjs/common';
import {
  ActuatorStateValue,
  ActuatorType,
  CommandSource,
  CommandStatus,
  DeviceStatus,
  UserRole,
} from '@prisma/client';
import { ActuatorsService } from './actuators.service';

describe('ActuatorsService (Command Lifecycle & Safety)', () => {
  const mockPrisma = {
    actuatorCommand: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    actuatorState: {
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn().mockResolvedValue([]),
  };
  const mockDevices = { findOneForUser: jest.fn() };
  const mockMqtt = { publishJson: jest.fn().mockResolvedValue(true) };
  const mockAlerts = { createAlert: jest.fn().mockResolvedValue({ alert: {}, suppressed: false }) };
  const mockRealtime = { emitToDevice: jest.fn() };

  let service: ActuatorsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ActuatorsService(
      mockPrisma as any,
      mockDevices as any,
      mockMqtt as any,
      mockAlerts as any,
      mockRealtime as any,
    );
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('rejects manual control when device is OFFLINE', async () => {
    mockDevices.findOneForUser.mockResolvedValue({
      id: 'dev-1',
      deviceId: 'esp32-01',
      status: DeviceStatus.OFFLINE,
    });

    await expect(
      service.manualControl(
        'dev-1',
        'WATER_PUMP',
        { action: ActuatorStateValue.ON },
        { id: 'u1', email: 'u1@test.com', role: UserRole.OPERATOR },
      ),
    ).rejects.toThrow(ConflictException);
  });

  it('returns existing command for duplicate idempotencyKey', async () => {
    const existing = { id: 'cmd-existing', status: CommandStatus.SENT };
    mockPrisma.actuatorCommand.findUnique.mockResolvedValue(existing);

    const res = await service.issueCommand({
      deviceUuid: 'dev-1',
      deviceUid: 'esp32-01',
      actuator: ActuatorType.WATER_PUMP,
      action: ActuatorStateValue.ON,
      source: CommandSource.MANUAL,
      reason: 'MANUAL',
      idempotencyKey: 'idem-123',
    });

    expect(res).toEqual(existing);
    expect(mockPrisma.actuatorCommand.create).not.toHaveBeenCalled();
  });

  it('updates reportedState ONLY on valid ACK and handles failed ACK safely', async () => {
    mockPrisma.actuatorCommand.findUnique.mockResolvedValue({
      id: 'cmd-1',
      deviceId: 'dev-1',
      actuatorType: ActuatorType.WATER_PUMP,
      action: ActuatorStateValue.ON,
      device: { deviceId: 'esp32-01' },
    });

    const okRes = await service.handleAck('esp32-01', {
      commandId: 'cmd-1',
      deviceId: 'esp32-01',
      actuator: ActuatorType.WATER_PUMP,
      reportedState: ActuatorStateValue.ON,
      acknowledgedAt: new Date().toISOString(),
      success: true,
    });
    expect(okRes.handled).toBe(true);
    expect(mockPrisma.$transaction).toHaveBeenCalled();
    expect(mockRealtime.emitToDevice).toHaveBeenCalledWith(
      'esp32-01',
      'actuator:update',
      expect.objectContaining({ reportedState: ActuatorStateValue.ON }),
    );

    // Failed ACK -> creates CRITICAL alert and does NOT update reportedState
    jest.clearAllMocks();
    mockPrisma.actuatorCommand.findUnique.mockResolvedValue({
      id: 'cmd-2',
      deviceId: 'dev-1',
      actuatorType: ActuatorType.WATER_PUMP,
      action: ActuatorStateValue.ON,
      device: { deviceId: 'esp32-01' },
    });

    const failRes = await service.handleAck('esp32-01', {
      commandId: 'cmd-2',
      deviceId: 'esp32-01',
      actuator: ActuatorType.WATER_PUMP,
      reportedState: ActuatorStateValue.OFF,
      acknowledgedAt: new Date().toISOString(),
      success: false,
      error: 'Relay stuck',
    });
    expect(failRes.handled).toBe(true);
    expect(mockAlerts.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'ACTUATOR_COMMAND_FAILED' }),
    );
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });

  it('marks command TIMED_OUT after retry limit and raises alert', async () => {
    mockPrisma.actuatorCommand.findUnique.mockResolvedValue({
      id: 'cmd-timeout',
      deviceId: 'dev-1',
      actuatorType: ActuatorType.WATER_PUMP,
      action: ActuatorStateValue.ON,
      status: CommandStatus.SENT,
      retryCount: 1,
    });

    await service.handleTimeout('cmd-timeout', 'esp32-01');
    expect(mockPrisma.actuatorCommand.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: CommandStatus.TIMED_OUT }),
      }),
    );
    expect(mockAlerts.createAlert).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'ACTUATOR_COMMAND_TIMEOUT' }),
    );
  });
});
