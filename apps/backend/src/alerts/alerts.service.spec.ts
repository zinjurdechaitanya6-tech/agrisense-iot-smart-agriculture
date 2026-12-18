import { ForbiddenException } from '@nestjs/common';
import { AlertSeverity, UserRole } from '@prisma/client';
import { AlertsService } from './alerts.service';

describe('AlertsService', () => {
  const mockPrisma = {
    alert: {
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };
  const mockRealtime = { emitToDevice: jest.fn() };

  let service: AlertsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AlertsService(mockPrisma as any, mockRealtime as any);
  });

  it('suppresses duplicate unresolved alerts for the same device and category', async () => {
    mockPrisma.alert.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'a1' });
    mockPrisma.alert.create.mockResolvedValue({
      id: 'a1',
      severity: AlertSeverity.WARNING,
      category: 'LOW_SOIL_MOISTURE',
      message: 'Low moisture',
      createdAt: new Date(),
    });

    const first = await service.createAlert({
      deviceId: 'dev-1',
      deviceUid: 'esp32-01',
      severity: AlertSeverity.WARNING,
      category: 'LOW_SOIL_MOISTURE',
      message: 'Low moisture',
    });
    expect(first.suppressed).toBe(false);
    expect(mockRealtime.emitToDevice).toHaveBeenCalledTimes(1);

    const second = await service.createAlert({
      deviceId: 'dev-1',
      deviceUid: 'esp32-01',
      severity: AlertSeverity.WARNING,
      category: 'LOW_SOIL_MOISTURE',
      message: 'Low moisture again',
    });
    expect(second.suppressed).toBe(true);
    expect(mockPrisma.alert.create).toHaveBeenCalledTimes(1);
  });

  it('enforces ownership on acknowledge and resolves alerts by category', async () => {
    mockPrisma.alert.findUnique.mockResolvedValue({
      id: 'a1',
      device: { ownerId: 'owner-1', deviceId: 'esp32-01' },
    });

    await expect(
      service.acknowledge('a1', { id: 'other-user', email: 'x@test.com', role: UserRole.OPERATOR }),
    ).rejects.toThrow(ForbiddenException);

    mockPrisma.alert.updateMany.mockResolvedValue({ count: 2 });
    const resolvedCount = await service.resolveByCategory('dev-1', 'LOW_SOIL_MOISTURE');
    expect(resolvedCount).toBe(2);
  });
});
