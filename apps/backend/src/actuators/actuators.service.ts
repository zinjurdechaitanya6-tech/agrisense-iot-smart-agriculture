import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  OnModuleDestroy,
} from '@nestjs/common';
import {
  ActuatorCommand,
  ActuatorStateValue,
  ActuatorType,
  AlertSeverity,
  CommandSource,
  CommandStatus,
  DeviceStatus,
} from '@prisma/client';
import { AlertsService } from '../alerts/alerts.service';
import { AuthUser, DevicesService } from '../devices/devices.service';
import { MqttClientService } from '../mqtt/mqtt-client.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  ActuatorAckPayloadV1,
  ActuatorCommandPayloadV1,
  ManualActuatorDto,
} from './dto/actuators.dto';

export interface IssueCommandInput {
  deviceUuid: string;
  deviceUid: string;
  actuator: ActuatorType;
  action: ActuatorStateValue;
  source: CommandSource;
  reason: string;
  maxDurationSec?: number;
  issuedById?: string;
  idempotencyKey?: string;
  cooldownSecOnOff?: number;
}

@Injectable()
export class ActuatorsService implements OnModuleDestroy {
  private readonly logger = new Logger(ActuatorsService.name);
  private readonly pendingTimers = new Map<string, NodeJS.Timeout>();
  private readonly commandTimeoutMs: number;
  private readonly maxRetries = 1;

  constructor(
    private readonly prisma: PrismaService,
    private readonly devicesService: DevicesService,
    private readonly mqttClient: MqttClientService,
    private readonly alertsService: AlertsService,
    private readonly realtime: RealtimeGateway,
  ) {
    this.commandTimeoutMs = Number(process.env.ACTUATOR_COMMAND_TIMEOUT_MS || '10000');
  }

  onModuleDestroy(): void {
    for (const timer of this.pendingTimers.values()) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
  }

  async getStates(idOrDeviceId: string, user: AuthUser) {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    const states = await this.prisma.actuatorState.findMany({
      where: { deviceId: device.id },
      orderBy: { actuatorType: 'asc' },
    });
    const recentCommands = await this.prisma.actuatorCommand.findMany({
      where: { deviceId: device.id },
      orderBy: { issuedAt: 'desc' },
      take: 20,
    });
    return { deviceId: device.deviceId, states, recentCommands };
  }

  async manualControl(
    idOrDeviceId: string,
    actuatorParam: string,
    dto: ManualActuatorDto,
    user: AuthUser,
  ): Promise<ActuatorCommand> {
    const actuator = this.parseActuatorType(actuatorParam);
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);

    if (device.status !== DeviceStatus.ONLINE) {
      throw new ConflictException(
        `Device "${device.deviceId}" is OFFLINE; unsafe remote control blocked`,
      );
    }

    const overrideSec = dto.overrideDurationSec ?? 300;
    const overrideUntil = new Date(Date.now() + overrideSec * 1000);

    await this.prisma.actuatorState.upsert({
      where: { deviceId_actuatorType: { deviceId: device.id, actuatorType: actuator } },
      create: {
        deviceId: device.id,
        actuatorType: actuator,
        desiredState: dto.action,
        reportedState: ActuatorStateValue.OFF,
        manualOverrideUntil: overrideUntil,
      },
      update: {
        manualOverrideUntil: overrideUntil,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        userId: user.id,
        action: `MANUAL_${actuator}_${dto.action}`,
        metadata: {
          deviceId: device.deviceId,
          reason: dto.reason ?? 'MANUAL_CONTROL',
          overrideDurationSec: overrideSec,
        },
      },
    });

    return this.issueCommand({
      deviceUuid: device.id,
      deviceUid: device.deviceId,
      actuator,
      action: dto.action,
      source: CommandSource.MANUAL,
      reason: dto.reason ?? 'MANUAL_CONTROL',
      maxDurationSec: dto.maxDurationSec ?? (actuator === ActuatorType.WATER_PUMP ? 120 : undefined),
      issuedById: user.id,
      idempotencyKey: dto.idempotencyKey,
    });
  }

  async issueCommand(input: IssueCommandInput): Promise<ActuatorCommand> {
    if (input.idempotencyKey) {
      const existing = await this.prisma.actuatorCommand.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (existing) {
        this.logger.debug(`Returning idempotent command ${existing.id}`);
        return existing;
      }
    }

    // Prevent conflicting active commands (PENDING or SENT) for the same device + actuator
    const activeConflict = await this.prisma.actuatorCommand.findFirst({
      where: {
        deviceId: input.deviceUuid,
        actuatorType: input.actuator,
        status: { in: [CommandStatus.PENDING, CommandStatus.SENT] },
      },
    });
    if (activeConflict) {
      if (activeConflict.action === input.action) {
        return activeConflict;
      }
      await this.prisma.actuatorCommand.update({
        where: { id: activeConflict.id },
        data: { status: CommandStatus.CANCELLED, errorMessage: 'Superseded by newer command' },
      });
      this.clearCommandTimer(activeConflict.id);
    }

    const command = await this.prisma.actuatorCommand.create({
      data: {
        deviceId: input.deviceUuid,
        schemaVersion: 1,
        actuatorType: input.actuator,
        action: input.action,
        source: input.source,
        reason: input.reason,
        status: CommandStatus.PENDING,
        maxDurationSec: input.maxDurationSec,
        issuedById: input.issuedById,
        idempotencyKey: input.idempotencyKey,
      },
    });

    // Update desiredState only (NEVER reportedState until ACK!)
    await this.prisma.actuatorState.upsert({
      where: { deviceId_actuatorType: { deviceId: input.deviceUuid, actuatorType: input.actuator } },
      create: {
        deviceId: input.deviceUuid,
        actuatorType: input.actuator,
        desiredState: input.action,
        reportedState: ActuatorStateValue.OFF,
      },
      update: {
        desiredState: input.action,
      },
    });

    await this.dispatchCommand(command, input.deviceUid);
    return (await this.prisma.actuatorCommand.findUnique({ where: { id: command.id } })) ?? command;
  }

  private async dispatchCommand(command: ActuatorCommand, deviceUid: string): Promise<void> {
    const payload: ActuatorCommandPayloadV1 = {
      schemaVersion: 1,
      commandId: command.id,
      deviceId: deviceUid,
      actuator: command.actuatorType,
      desiredState: command.action,
      source: command.source,
      maxDurationSec: command.maxDurationSec ?? undefined,
      issuedAt: command.issuedAt.toISOString(),
    };

    const published = await this.mqttClient.publishJson(
      `agrisense/devices/${deviceUid}/commands`,
      payload as unknown as Record<string, unknown>,
      1,
    );

    if (!published) {
      await this.prisma.actuatorCommand.update({
        where: { id: command.id },
        data: { status: CommandStatus.FAILED, errorMessage: 'MQTT broker publish failed' },
      });
      this.realtime.emitToDevice(deviceUid, 'command:status', {
        commandId: command.id,
        deviceId: deviceUid,
        actuator: command.actuatorType,
        status: CommandStatus.FAILED,
      });
      return;
    }

    await this.prisma.actuatorCommand.update({
      where: { id: command.id },
      data: { status: CommandStatus.SENT },
    });

    this.realtime.emitToDevice(deviceUid, 'command:status', {
      commandId: command.id,
      deviceId: deviceUid,
      actuator: command.actuatorType,
      status: CommandStatus.SENT,
    });

    this.scheduleTimeout(command.id, deviceUid);
  }

  async handleAck(topicDeviceId: string, raw: unknown): Promise<{ handled: boolean; reason?: string }> {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { handled: false, reason: 'Invalid ack payload' };
    }
    const ack = raw as Partial<ActuatorAckPayloadV1>;
    if (
      typeof ack.commandId !== 'string' ||
      ack.deviceId !== topicDeviceId ||
      typeof ack.success !== 'boolean' ||
      (ack.reportedState !== ActuatorStateValue.ON && ack.reportedState !== ActuatorStateValue.OFF)
    ) {
      this.logger.warn(`Invalid ack payload from "${topicDeviceId}"`);
      return { handled: false, reason: 'Malformed ack fields' };
    }

    const command = await this.prisma.actuatorCommand.findUnique({
      where: { id: ack.commandId },
      include: { device: true },
    });
    if (!command || command.device.deviceId !== topicDeviceId) {
      this.logger.warn(`Ack correlation failed for commandId=${ack.commandId}`);
      return { handled: false, reason: 'Command not found or device mismatch' };
    }

    if (command.actuatorType !== ack.actuator) {
      return { handled: false, reason: 'Actuator mismatch in ack' };
    }

    this.clearCommandTimer(command.id);

    if (!ack.success) {
      await this.prisma.actuatorCommand.update({
        where: { id: command.id },
        data: {
          status: CommandStatus.FAILED,
          errorMessage: ack.error ?? 'Device reported command failure',
          ackedAt: new Date(),
        },
      });
      await this.alertsService.createAlert({
        deviceId: command.deviceId,
        deviceUid: topicDeviceId,
        severity: AlertSeverity.CRITICAL,
        category: 'ACTUATOR_COMMAND_FAILED',
        message: `Command ${command.id} (${command.actuatorType} -> ${command.action}) failed: ${ack.error ?? 'unknown error'}`,
      });
      this.realtime.emitToDevice(topicDeviceId, 'command:status', {
        commandId: command.id,
        deviceId: topicDeviceId,
        actuator: command.actuatorType,
        status: CommandStatus.FAILED,
      });
      return { handled: true };
    }

    const ackedAt = new Date();
    await this.prisma.$transaction([
      this.prisma.actuatorCommand.update({
        where: { id: command.id },
        data: {
          status: CommandStatus.ACKNOWLEDGED,
          ackedAt,
        },
      }),
      this.prisma.actuatorState.upsert({
        where: {
          deviceId_actuatorType: {
            deviceId: command.deviceId,
            actuatorType: command.actuatorType,
          },
        },
        create: {
          deviceId: command.deviceId,
          actuatorType: command.actuatorType,
          desiredState: command.action,
          reportedState: ack.reportedState,
          lastChangedAt: ackedAt,
        },
        update: {
          reportedState: ack.reportedState,
          lastChangedAt: ackedAt,
        },
      }),
    ]);

    this.realtime.emitToDevice(topicDeviceId, 'command:status', {
      commandId: command.id,
      deviceId: topicDeviceId,
      actuator: command.actuatorType,
      status: CommandStatus.ACKNOWLEDGED,
    });
    this.realtime.emitToDevice(topicDeviceId, 'actuator:update', {
      deviceId: topicDeviceId,
      actuator: command.actuatorType,
      reportedState: ack.reportedState,
      updatedAt: ackedAt.toISOString(),
    });

    return { handled: true };
  }

  private scheduleTimeout(commandId: string, deviceUid: string): void {
    this.clearCommandTimer(commandId);
    const timer = setTimeout(() => {
      void this.handleTimeout(commandId, deviceUid);
    }, this.commandTimeoutMs);
    timer.unref();
    this.pendingTimers.set(commandId, timer);
  }

  private clearCommandTimer(commandId: string): void {
    const existing = this.pendingTimers.get(commandId);
    if (existing) {
      clearTimeout(existing);
      this.pendingTimers.delete(commandId);
    }
  }

  async handleTimeout(commandId: string, deviceUid: string): Promise<void> {
    this.pendingTimers.delete(commandId);
    const command = await this.prisma.actuatorCommand.findUnique({ where: { id: commandId } });
    if (!command || command.status !== CommandStatus.SENT) {
      return;
    }

    if (command.retryCount < this.maxRetries) {
      const retried = await this.prisma.actuatorCommand.update({
        where: { id: command.id },
        data: { retryCount: command.retryCount + 1 },
      });
      this.logger.warn(`Retrying timed-out command ${command.id} (attempt ${retried.retryCount})`);
      await this.dispatchCommand(retried, deviceUid);
      return;
    }

    await this.prisma.actuatorCommand.update({
      where: { id: command.id },
      data: {
        status: CommandStatus.TIMED_OUT,
        errorMessage: `No acknowledgement within ${this.commandTimeoutMs}ms`,
      },
    });

    await this.alertsService.createAlert({
      deviceId: command.deviceId,
      deviceUid,
      severity: AlertSeverity.CRITICAL,
      category: 'ACTUATOR_COMMAND_TIMEOUT',
      message: `Command ${command.id} (${command.actuatorType} -> ${command.action}) timed out`,
    });

    this.realtime.emitToDevice(deviceUid, 'command:status', {
      commandId: command.id,
      deviceId: deviceUid,
      actuator: command.actuatorType,
      status: CommandStatus.TIMED_OUT,
    });
  }

  parseActuatorType(raw: string): ActuatorType {
    const normalized = raw.trim().toUpperCase();
    if (normalized === ActuatorType.WATER_PUMP) return ActuatorType.WATER_PUMP;
    if (normalized === ActuatorType.EXHAUST_FAN) return ActuatorType.EXHAUST_FAN;
    if (normalized === ActuatorType.GROW_LIGHT) return ActuatorType.GROW_LIGHT;
    throw new BadRequestException(
      `Invalid actuator "${raw}". Expected WATER_PUMP, EXHAUST_FAN, or GROW_LIGHT`,
    );
  }
}
