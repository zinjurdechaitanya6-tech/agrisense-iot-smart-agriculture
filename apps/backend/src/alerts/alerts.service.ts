import { ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Alert, AlertSeverity, Prisma, UserRole } from '@prisma/client';
import { AuthUser } from '../devices/devices.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

export interface CreateAlertInput {
  deviceId: string;
  deviceUid: string;
  severity: AlertSeverity;
  category: string;
  message: string;
}

@Injectable()
export class AlertsService {
  private readonly logger = new Logger(AlertsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async createAlert(input: CreateAlertInput): Promise<{ alert: Alert; suppressed: boolean }> {
    const existing = await this.prisma.alert.findFirst({
      where: {
        deviceId: input.deviceId,
        category: input.category,
        resolved: false,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (existing) {
      this.logger.debug(
        `Suppressed duplicate unresolved alert (device=${input.deviceUid}, category=${input.category})`,
      );
      return { alert: existing, suppressed: true };
    }

    const alert = await this.prisma.alert.create({
      data: {
        deviceId: input.deviceId,
        severity: input.severity,
        category: input.category,
        message: input.message,
      },
    });

    this.realtime.emitToDevice(input.deviceUid, 'alert:new', {
      id: alert.id,
      deviceId: input.deviceUid,
      severity: alert.severity,
      category: alert.category,
      message: alert.message,
      createdAt: alert.createdAt.toISOString(),
    });

    return { alert, suppressed: false };
  }

  async resolveByCategory(deviceId: string, category: string): Promise<number> {
    const res = await this.prisma.alert.updateMany({
      where: {
        deviceId,
        category,
        resolved: false,
      },
      data: {
        resolved: true,
        resolvedAt: new Date(),
      },
    });
    return res.count;
  }

  async findAllForUser(
    user: AuthUser,
    filters: { deviceId?: string; acknowledged?: boolean; resolved?: boolean },
  ) {
    const where: Prisma.AlertWhereInput = {};
    if (user.role !== UserRole.ADMIN) {
      where.device = { ownerId: user.id };
    }
    if (filters.deviceId) {
      where.device = {
        ...(where.device as Prisma.DeviceWhereInput | undefined),
        deviceId: filters.deviceId,
      };
    }
    if (typeof filters.acknowledged === 'boolean') {
      where.acknowledged = filters.acknowledged;
    }
    if (typeof filters.resolved === 'boolean') {
      where.resolved = filters.resolved;
    }

    return this.prisma.alert.findMany({
      where,
      include: { device: { select: { deviceId: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async acknowledge(alertId: string, user: AuthUser): Promise<Alert> {
    const alert = await this.prisma.alert.findUnique({
      where: { id: alertId },
      include: { device: { select: { ownerId: true, deviceId: true } } },
    });
    if (!alert) {
      throw new NotFoundException('Alert not found');
    }
    if (user.role !== UserRole.ADMIN && alert.device.ownerId !== user.id) {
      throw new ForbiddenException('You do not have access to this alert');
    }

    return this.prisma.alert.update({
      where: { id: alertId },
      data: {
        acknowledged: true,
        acknowledgedById: user.id,
        acknowledgedAt: new Date(),
      },
    });
  }
}
