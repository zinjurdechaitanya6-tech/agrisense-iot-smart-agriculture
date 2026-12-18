import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  ActuatorStateValue,
  ActuatorType,
  AlertSeverity,
  AutomationRule,
  CommandSource,
  Device,
  DeviceStatus,
  Prisma,
  UserRole,
} from '@prisma/client';
import { ActuatorsService } from '../actuators/actuators.service';
import { AlertsService } from '../alerts/alerts.service';
import { AuthUser, DevicesService } from '../devices/devices.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateAutomationRuleDto, UpdateAutomationRuleDto } from './dto/automation.dto';

export interface TelemetryReadingInput {
  soilMoisture: number;
  temperature: number;
  humidity: number;
  lightIntensity: number;
  recordedAt: Date;
}

@Injectable()
export class AutomationService {
  private readonly logger = new Logger(AutomationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly devicesService: DevicesService,
    private readonly actuatorsService: ActuatorsService,
    private readonly alertsService: AlertsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async listRules(idOrDeviceId: string, user: AuthUser): Promise<AutomationRule[]> {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    return this.prisma.automationRule.findMany({
      where: { deviceId: device.id },
      orderBy: { actuatorType: 'asc' },
    });
  }

  async createRule(
    idOrDeviceId: string,
    dto: CreateAutomationRuleDto,
    user: AuthUser,
  ): Promise<AutomationRule> {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    this.validateHysteresis(dto.actuatorType, dto.onThreshold, dto.offThreshold);

    const existing = await this.prisma.automationRule.findUnique({
      where: { deviceId_actuatorType: { deviceId: device.id, actuatorType: dto.actuatorType } },
    });
    if (existing) {
      throw new ConflictException(
        `Automation rule for ${dto.actuatorType} already exists on this device`,
      );
    }

    return this.prisma.automationRule.create({
      data: {
        deviceId: device.id,
        actuatorType: dto.actuatorType,
        cropType: dto.cropType?.trim(),
        enabled: dto.enabled ?? true,
        onThreshold: dto.onThreshold,
        offThreshold: dto.offThreshold,
        maxRuntimeSec: dto.maxRuntimeSec ?? 120,
        cooldownSec: dto.cooldownSec ?? 300,
        minHoldSec: dto.minHoldSec ?? 30,
        staleTimeoutSec: dto.staleTimeoutSec ?? 60,
        schedule: dto.schedule as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async updateRule(
    ruleId: string,
    dto: UpdateAutomationRuleDto,
    user: AuthUser,
  ): Promise<AutomationRule> {
    const rule = await this.findRuleWithOwnership(ruleId, user);
    const onT = dto.onThreshold ?? rule.onThreshold;
    const offT = dto.offThreshold ?? rule.offThreshold;
    this.validateHysteresis(rule.actuatorType, onT, offT);

    return this.prisma.automationRule.update({
      where: { id: ruleId },
      data: {
        cropType: dto.cropType?.trim(),
        enabled: dto.enabled,
        onThreshold: dto.onThreshold,
        offThreshold: dto.offThreshold,
        maxRuntimeSec: dto.maxRuntimeSec,
        cooldownSec: dto.cooldownSec,
        minHoldSec: dto.minHoldSec,
        staleTimeoutSec: dto.staleTimeoutSec,
        schedule: dto.schedule as Prisma.InputJsonValue | undefined,
      },
    });
  }

  async toggleRule(ruleId: string, user: AuthUser): Promise<AutomationRule> {
    const rule = await this.findRuleWithOwnership(ruleId, user);
    return this.prisma.automationRule.update({
      where: { id: ruleId },
      data: { enabled: !rule.enabled },
    });
  }

  async handleInvalidTelemetry(deviceUid: string, reason: string): Promise<void> {
    const device = await this.devicesService.findByDeviceUid(deviceUid);
    if (!device) return;

    await this.alertsService.createAlert({
      deviceId: device.id,
      deviceUid: device.deviceId,
      severity: AlertSeverity.CRITICAL,
      category: 'SENSOR_MALFUNCTION',
      message: `Invalid sensor reading rejected (${reason}); automatic actuation blocked`,
    });

    // Safety interlock: turn OFF any ON actuators on sensor malfunction
    const activeStates = await this.prisma.actuatorState.findMany({
      where: { deviceId: device.id, reportedState: ActuatorStateValue.ON },
    });
    for (const st of activeStates) {
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: st.actuatorType,
        action: ActuatorStateValue.OFF,
        source: CommandSource.AUTOMATION,
        reason: 'SAFETY_SENSOR_MALFUNCTION_CUTOFF',
      });
    }
  }

  async evaluateOnTelemetry(
    device: Device,
    reading: TelemetryReadingInput,
    now: Date = new Date(),
  ): Promise<void> {
    // Clear any prior sensor malfunction / stale alerts once valid telemetry arrives
    await this.alertsService.resolveByCategory(device.id, 'SENSOR_MALFUNCTION');

    if (device.status === DeviceStatus.OFFLINE) {
      this.logger.debug(`Skipping automation for OFFLINE device ${device.deviceId}`);
      return;
    }

    const rules = await this.prisma.automationRule.findMany({
      where: { deviceId: device.id, enabled: true },
    });
    if (rules.length === 0) return;

    const states = await this.prisma.actuatorState.findMany({
      where: { deviceId: device.id },
    });
    const stateMap = new Map(states.map((s) => [s.actuatorType, s]));

    for (const rule of rules) {
      const currentState = stateMap.get(rule.actuatorType);
      const reported = currentState?.reportedState ?? ActuatorStateValue.OFF;
      const ageMs = now.getTime() - reading.recordedAt.getTime();

      // 1. Stale telemetry safety check
      if (ageMs > rule.staleTimeoutSec * 1000) {
        await this.alertsService.createAlert({
          deviceId: device.id,
          deviceUid: device.deviceId,
          severity: AlertSeverity.WARNING,
          category: 'STALE_TELEMETRY',
          message: `Telemetry is stale (${Math.round(ageMs / 1000)}s old > ${rule.staleTimeoutSec}s); automatic activation disabled`,
        });
        continue;
      }
      await this.alertsService.resolveByCategory(device.id, 'STALE_TELEMETRY');

      // 2. Pump max continuous runtime safety check (overrides manual override too!)
      if (
        rule.actuatorType === ActuatorType.WATER_PUMP &&
        reported === ActuatorStateValue.ON &&
        currentState &&
        now.getTime() - currentState.lastChangedAt.getTime() >= rule.maxRuntimeSec * 1000
      ) {
        const cooldownUntil = new Date(now.getTime() + rule.cooldownSec * 1000);
        await this.prisma.actuatorState.update({
          where: { id: currentState.id },
          data: { cooldownUntil },
        });
        await this.alertsService.createAlert({
          deviceId: device.id,
          deviceUid: device.deviceId,
          severity: AlertSeverity.CRITICAL,
          category: 'PUMP_MAX_RUNTIME',
          message: `Water pump reached max runtime (${rule.maxRuntimeSec}s); forced OFF with ${rule.cooldownSec}s cooldown`,
        });
        await this.actuatorsService.issueCommand({
          deviceUuid: device.id,
          deviceUid: device.deviceId,
          actuator: ActuatorType.WATER_PUMP,
          action: ActuatorStateValue.OFF,
          source: CommandSource.AUTOMATION,
          reason: 'SAFETY_PUMP_MAX_RUNTIME_CUTOFF',
        });
        this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
          deviceId: device.deviceId,
          actuator: rule.actuatorType,
          decision: 'FORCE_OFF_MAX_RUNTIME',
          timestamp: now.toISOString(),
        });
        continue;
      }

      // 3. Manual override check
      if (currentState?.manualOverrideUntil && currentState.manualOverrideUntil > now) {
        this.logger.debug(
          `Manual override active for ${device.deviceId}/${rule.actuatorType} until ${currentState.manualOverrideUntil.toISOString()}`,
        );
        continue;
      }

      // 4. Minimum hold time anti-chatter check
      const holdElapsedSec = currentState
        ? (now.getTime() - currentState.lastChangedAt.getTime()) / 1000
        : Number.MAX_SAFE_INTEGER;
      const holdSatisfied = holdElapsedSec >= rule.minHoldSec;

      if (rule.actuatorType === ActuatorType.WATER_PUMP) {
        await this.evaluatePump(device, rule, reading.soilMoisture, reported, currentState?.cooldownUntil ?? null, holdSatisfied, now);
      } else if (rule.actuatorType === ActuatorType.EXHAUST_FAN) {
        await this.evaluateFan(device, rule, reading.temperature, reported, holdSatisfied, now);
      } else if (rule.actuatorType === ActuatorType.GROW_LIGHT) {
        await this.evaluateLight(device, rule, reading.lightIntensity, reported, holdSatisfied, now);
      }
    }
  }

  private async evaluatePump(
    device: Device,
    rule: AutomationRule,
    soilMoisture: number,
    reported: ActuatorStateValue,
    cooldownUntil: Date | null,
    holdSatisfied: boolean,
    now: Date,
  ): Promise<void> {
    if (reported === ActuatorStateValue.OFF) {
      if (soilMoisture < rule.onThreshold) {
        if (cooldownUntil && cooldownUntil > now) {
          this.logger.debug(`Pump cooldown active for ${device.deviceId} until ${cooldownUntil.toISOString()}`);
          return;
        }
        if (!holdSatisfied) return;

        await this.alertsService.createAlert({
          deviceId: device.id,
          deviceUid: device.deviceId,
          severity: AlertSeverity.WARNING,
          category: 'LOW_SOIL_MOISTURE',
          message: `Soil moisture ${soilMoisture}% < ${rule.onThreshold}% threshold; activating WATER_PUMP`,
        });
        await this.actuatorsService.issueCommand({
          deviceUuid: device.id,
          deviceUid: device.deviceId,
          actuator: ActuatorType.WATER_PUMP,
          action: ActuatorStateValue.ON,
          source: CommandSource.AUTOMATION,
          reason: 'AUTO_SOIL_MOISTURE_LOW',
          maxDurationSec: rule.maxRuntimeSec,
        });
        this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
          deviceId: device.deviceId,
          actuator: ActuatorType.WATER_PUMP,
          decision: 'ON',
          metric: soilMoisture,
          timestamp: now.toISOString(),
        });
      } else {
        await this.alertsService.resolveByCategory(device.id, 'LOW_SOIL_MOISTURE');
      }
    } else if (reported === ActuatorStateValue.ON && soilMoisture >= rule.offThreshold && holdSatisfied) {
      const cooldownUntilNext = new Date(now.getTime() + rule.cooldownSec * 1000);
      await this.prisma.actuatorState.updateMany({
        where: { deviceId: device.id, actuatorType: ActuatorType.WATER_PUMP },
        data: { cooldownUntil: cooldownUntilNext },
      });
      await this.alertsService.resolveByCategory(device.id, 'LOW_SOIL_MOISTURE');
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: ActuatorType.WATER_PUMP,
        action: ActuatorStateValue.OFF,
        source: CommandSource.AUTOMATION,
        reason: 'AUTO_SOIL_MOISTURE_TARGET_REACHED',
      });
      this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
        deviceId: device.deviceId,
        actuator: ActuatorType.WATER_PUMP,
        decision: 'OFF',
        metric: soilMoisture,
        timestamp: now.toISOString(),
      });
    }
  }

  private async evaluateFan(
    device: Device,
    rule: AutomationRule,
    temperature: number,
    reported: ActuatorStateValue,
    holdSatisfied: boolean,
    now: Date,
  ): Promise<void> {
    if (reported === ActuatorStateValue.OFF && temperature > rule.onThreshold && holdSatisfied) {
      await this.alertsService.createAlert({
        deviceId: device.id,
        deviceUid: device.deviceId,
        severity: AlertSeverity.WARNING,
        category: 'HIGH_TEMPERATURE',
        message: `Temperature ${temperature}°C > ${rule.onThreshold}°C threshold; activating EXHAUST_FAN`,
      });
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: ActuatorType.EXHAUST_FAN,
        action: ActuatorStateValue.ON,
        source: CommandSource.AUTOMATION,
        reason: 'AUTO_TEMPERATURE_HIGH',
      });
      this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
        deviceId: device.deviceId,
        actuator: ActuatorType.EXHAUST_FAN,
        decision: 'ON',
        metric: temperature,
        timestamp: now.toISOString(),
      });
    } else if (reported === ActuatorStateValue.ON && temperature <= rule.offThreshold && holdSatisfied) {
      await this.alertsService.resolveByCategory(device.id, 'HIGH_TEMPERATURE');
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: ActuatorType.EXHAUST_FAN,
        action: ActuatorStateValue.OFF,
        source: CommandSource.AUTOMATION,
        reason: 'AUTO_TEMPERATURE_NORMALIZED',
      });
      this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
        deviceId: device.deviceId,
        actuator: ActuatorType.EXHAUST_FAN,
        decision: 'OFF',
        metric: temperature,
        timestamp: now.toISOString(),
      });
    }
  }

  private async evaluateLight(
    device: Device,
    rule: AutomationRule,
    lightIntensity: number,
    reported: ActuatorStateValue,
    holdSatisfied: boolean,
    now: Date,
  ): Promise<void> {
    const inSchedule = this.isWithinSchedule(rule.schedule, now);
    if (!inSchedule) {
      if (reported === ActuatorStateValue.ON) {
        await this.actuatorsService.issueCommand({
          deviceUuid: device.id,
          deviceUid: device.deviceId,
          actuator: ActuatorType.GROW_LIGHT,
          action: ActuatorStateValue.OFF,
          source: CommandSource.AUTOMATION,
          reason: 'AUTO_OUTSIDE_LIGHT_SCHEDULE',
        });
      }
      return;
    }

    if (reported === ActuatorStateValue.OFF && lightIntensity < rule.onThreshold && holdSatisfied) {
      await this.alertsService.createAlert({
        deviceId: device.id,
        deviceUid: device.deviceId,
        severity: AlertSeverity.INFO,
        category: 'LOW_LIGHT_INTENSITY',
        message: `Light intensity ${lightIntensity} lux < ${rule.onThreshold} lux; activating GROW_LIGHT`,
      });
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: ActuatorType.GROW_LIGHT,
        action: ActuatorStateValue.ON,
        source: CommandSource.AUTOMATION,
        reason: 'AUTO_LIGHT_LOW',
      });
      this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
        deviceId: device.deviceId,
        actuator: ActuatorType.GROW_LIGHT,
        decision: 'ON',
        metric: lightIntensity,
        timestamp: now.toISOString(),
      });
    } else if (reported === ActuatorStateValue.ON && lightIntensity >= rule.offThreshold && holdSatisfied) {
      await this.alertsService.resolveByCategory(device.id, 'LOW_LIGHT_INTENSITY');
      await this.actuatorsService.issueCommand({
        deviceUuid: device.id,
        deviceUid: device.deviceId,
        actuator: ActuatorType.GROW_LIGHT,
        action: ActuatorStateValue.OFF,
        source: CommandSource.AUTOMATION,
        reason: 'AUTO_LIGHT_SUFFICIENT',
      });
      this.realtime.emitToDevice(device.deviceId, 'automation:decision', {
        deviceId: device.deviceId,
        actuator: ActuatorType.GROW_LIGHT,
        decision: 'OFF',
        metric: lightIntensity,
        timestamp: now.toISOString(),
      });
    }
  }

  private isWithinSchedule(schedule: Prisma.JsonValue | null, now: Date): boolean {
    if (!schedule || typeof schedule !== 'object' || Array.isArray(schedule)) {
      return true;
    }
    const s = schedule as { startHour?: unknown; endHour?: unknown };
    if (typeof s.startHour !== 'number' || typeof s.endHour !== 'number') {
      return true;
    }
    const hour = now.getUTCHours();
    if (s.startHour <= s.endHour) {
      return hour >= s.startHour && hour < s.endHour;
    }
    // Overnight window (e.g., 20 to 6)
    return hour >= s.startHour || hour < s.endHour;
  }

  private validateHysteresis(actuator: ActuatorType, onT: number, offT: number): void {
    if (actuator === ActuatorType.EXHAUST_FAN) {
      if (onT <= offT) {
        throw new BadRequestException('For EXHAUST_FAN, onThreshold must be > offThreshold');
      }
    } else {
      if (onT >= offT) {
        throw new BadRequestException(`For ${actuator}, onThreshold must be < offThreshold`);
      }
    }
  }

  private async findRuleWithOwnership(ruleId: string, user: AuthUser): Promise<AutomationRule> {
    const rule = await this.prisma.automationRule.findUnique({
      where: { id: ruleId },
      include: { device: { select: { ownerId: true } } },
    });
    if (!rule) {
      throw new NotFoundException('Automation rule not found');
    }
    if (user.role !== UserRole.ADMIN && rule.device.ownerId !== user.id) {
      throw new ForbiddenException('You do not have access to this automation rule');
    }
    return rule;
  }
}
