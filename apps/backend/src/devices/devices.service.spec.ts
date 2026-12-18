import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { DevicesService } from './devices.service';

describe('DevicesService', () => {
  const mockPrisma = {
    device: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
    },
  };

  let service: DevicesService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DevicesService(mockPrisma as any);
  });

  it('allows owner to access their own device', async () => {
    const device = { id: '11111111-1111-4111-8111-111111111111', deviceId: 'esp32-01', ownerId: 'user-1' };
    mockPrisma.device.findUnique.mockResolvedValue(device);

    const result = await service.findOneForUser(device.id, {
      id: 'user-1',
      email: 'u1@test.com',
      role: UserRole.OPERATOR,
    });
    expect(result).toEqual(device);
  });

  it('forbids another non-admin user from accessing a device', async () => {
    const device = { id: '11111111-1111-4111-8111-111111111111', deviceId: 'esp32-01', ownerId: 'user-1' };
    mockPrisma.device.findUnique.mockResolvedValue(device);

    await expect(
      service.findOneForUser(device.id, {
        id: 'user-2',
        email: 'u2@test.com',
        role: UserRole.OPERATOR,
      }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('allows ADMIN to access any device', async () => {
    const device = { id: '11111111-1111-4111-8111-111111111111', deviceId: 'esp32-01', ownerId: 'user-1' };
    mockPrisma.device.findUnique.mockResolvedValue(device);

    const result = await service.findOneForUser(device.id, {
      id: 'admin-1',
      email: 'admin@test.com',
      role: UserRole.ADMIN,
    });
    expect(result).toEqual(device);
  });

  it('throws NotFoundException when device does not exist', async () => {
    mockPrisma.device.findUnique.mockResolvedValue(null);
    await expect(
      service.findOneForUser('missing-device', {
        id: 'user-1',
        email: 'u1@test.com',
        role: UserRole.OPERATOR,
      }),
    ).rejects.toThrow(NotFoundException);
  });
});
