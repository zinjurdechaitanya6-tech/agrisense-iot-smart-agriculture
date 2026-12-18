import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Device, DeviceStatus, Prisma, UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeviceDto } from './dto/create-device.dto';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class DevicesService {
  private readonly logger = new Logger(DevicesService.name);

  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateDeviceDto, ownerId: string): Promise<Device> {
    const mqttUsername = (dto.mqttUsername ?? dto.deviceId).trim();
    const deviceId = dto.deviceId.trim();

    const existing = await this.prisma.device.findFirst({
      where: { OR: [{ deviceId }, { mqttUsername }] },
    });
    if (existing) {
      throw new ConflictException('Device with this deviceId or mqttUsername already exists');
    }

    return this.prisma.device.create({
      data: {
        deviceId,
        name: dto.name.trim(),
        location: dto.location?.trim(),
        mqttUsername,
        metadata: dto.metadata as Prisma.InputJsonValue | undefined,
        ownerId,
      },
    });
  }

  async findAllForUser(user: AuthUser): Promise<Device[]> {
    if (user.role === UserRole.ADMIN) {
      return this.prisma.device.findMany({ orderBy: { createdAt: 'desc' } });
    }
    return this.prisma.device.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOneForUser(idOrDeviceId: string, user: AuthUser): Promise<Device> {
    const where: Prisma.DeviceWhereUniqueInput = UUID_REGEX.test(idOrDeviceId)
      ? { id: idOrDeviceId }
      : { deviceId: idOrDeviceId };

    const device = await this.prisma.device.findUnique({ where });
    if (!device) {
      throw new NotFoundException('Device not found');
    }

    if (user.role !== UserRole.ADMIN && device.ownerId !== user.id) {
      throw new ForbiddenException('You do not have access to this device');
    }

    return device;
  }

  async findByDeviceUid(deviceUid: string): Promise<Device | null> {
    return this.prisma.device.findUnique({ where: { deviceId: deviceUid } });
  }

  async updateDeviceStatus(deviceUid: string, status: DeviceStatus): Promise<void> {
    const updated = await this.prisma.device.updateMany({
      where: { deviceId: deviceUid },
      data: {
        status,
        lastSeenAt: new Date(),
      },
    });

    if (updated.count === 0) {
      this.logger.warn(`Ignoring status update for unregistered device "${deviceUid}"`);
    }
  }
}
