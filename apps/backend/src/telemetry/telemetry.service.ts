import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import {
  ActuatorCommand,
  ActuatorStateValue,
  ActuatorType,
  CommandStatus,
  DeviceStatus,
  Prisma,
  SensorReading,
} from '@prisma/client';
import { AuthUser, DevicesService } from '../devices/devices.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AnalyticsQueryDto,
  AnalyticsView,
  TelemetryPayloadV1,
  TelemetryQueryDto,
} from './dto/telemetry.dto';

export interface IngestResult {
  status: 'accepted' | 'duplicate' | 'rejected';
  reason?: string;
}

export const SENSOR_BOUNDS = {
  soilMoisture: { min: 0, max: 100 },
  temperature: { min: -20, max: 80 },
  humidity: { min: 0, max: 100 },
  lightIntensity: { min: 0, max: 150000 },
} as const;

@Injectable()
export class TelemetryService {
  private readonly logger = new Logger(TelemetryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly devicesService: DevicesService,
  ) {}

  validatePayload(
    topicDeviceId: string,
    raw: unknown,
  ): { valid: true; payload: TelemetryPayloadV1; recordedAtDate: Date } | { valid: false; reason: string } {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { valid: false, reason: 'Payload must be a JSON object' };
    }

    const obj = raw as Record<string, unknown>;
    if (obj.schemaVersion !== 1) {
      return { valid: false, reason: 'Unsupported or missing schemaVersion (expected 1)' };
    }
    if (typeof obj.deviceId !== 'string' || obj.deviceId.trim() !== topicDeviceId) {
      return { valid: false, reason: 'Payload deviceId does not match MQTT topic deviceId' };
    }
    if (typeof obj.messageId !== 'string' || obj.messageId.trim().length === 0 || obj.messageId.length > 128) {
      return { valid: false, reason: 'Invalid or missing messageId' };
    }
    if (typeof obj.recordedAt !== 'string') {
      return { valid: false, reason: 'Missing recordedAt timestamp' };
    }
    const recordedAtDate = new Date(obj.recordedAt);
    if (Number.isNaN(recordedAtDate.getTime())) {
      return { valid: false, reason: 'Invalid recordedAt ISO-8601 timestamp' };
    }

    if (!obj.sensors || typeof obj.sensors !== 'object' || Array.isArray(obj.sensors)) {
      return { valid: false, reason: 'Missing sensors object' };
    }
    const sensors = obj.sensors as Record<string, unknown>;

    for (const [key, bounds] of Object.entries(SENSOR_BOUNDS)) {
      const value = sensors[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { valid: false, reason: `Sensor "${key}" must be a finite number` };
      }
      if (value < bounds.min || value > bounds.max) {
        return {
          valid: false,
          reason: `Sensor "${key}" value ${value} out of valid range [${bounds.min}, ${bounds.max}]`,
        };
      }
    }

    return {
      valid: true,
      recordedAtDate,
      payload: {
        schemaVersion: 1,
        deviceId: obj.deviceId.trim(),
        messageId: obj.messageId.trim(),
        recordedAt: recordedAtDate.toISOString(),
        sensors: {
          soilMoisture: sensors.soilMoisture as number,
          temperature: sensors.temperature as number,
          humidity: sensors.humidity as number,
          lightIntensity: sensors.lightIntensity as number,
        },
      },
    };
  }

  async ingestTelemetry(topicDeviceId: string, rawPayload: unknown): Promise<IngestResult> {
    const validation = this.validatePayload(topicDeviceId, rawPayload);
    if (!validation.valid) {
      this.logger.warn(`Rejected telemetry for "${topicDeviceId}": ${validation.reason}`);
      return { status: 'rejected', reason: validation.reason };
    }

    const device = await this.devicesService.findByDeviceUid(topicDeviceId);
    if (!device) {
      this.logger.warn(`Rejected telemetry for unregistered device "${topicDeviceId}"`);
      return { status: 'rejected', reason: 'Unregistered device' };
    }

    const { payload, recordedAtDate } = validation;

    try {
      await this.prisma.$transaction([
        this.prisma.sensorReading.create({
          data: {
            deviceId: device.id,
            messageId: payload.messageId,
            schemaVersion: payload.schemaVersion,
            soilMoisture: payload.sensors.soilMoisture,
            temperature: payload.sensors.temperature,
            humidity: payload.sensors.humidity,
            lightIntensity: payload.sensors.lightIntensity,
            recordedAt: recordedAtDate,
          },
        }),
        this.prisma.device.update({
          where: { id: device.id },
          data: {
            status: DeviceStatus.ONLINE,
            lastSeenAt: new Date(),
          },
        }),
      ]);
      return { status: 'accepted' };
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        this.logger.debug(
          `Duplicate QoS 1 telemetry ignored (device=${topicDeviceId}, messageId=${payload.messageId})`,
        );
        return { status: 'duplicate' };
      }
      throw err;
    }
  }

  async getLatestReading(idOrDeviceId: string, user: AuthUser) {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    const reading = await this.prisma.sensorReading.findFirst({
      where: { deviceId: device.id },
      orderBy: { recordedAt: 'desc' },
    });

    if (!reading) {
      throw new NotFoundException('No telemetry readings found for this device');
    }

    return this.serializeReading(reading, device.deviceId);
  }

  async getHistory(idOrDeviceId: string, user: AuthUser, query: TelemetryQueryDto) {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    const page = query.page ?? 1;
    const limit = query.limit ?? 50;
    const skip = (page - 1) * limit;

    const where: Prisma.SensorReadingWhereInput = { deviceId: device.id };
    if (query.from || query.to) {
      where.recordedAt = {};
      if (query.from) where.recordedAt.gte = new Date(query.from);
      if (query.to) where.recordedAt.lte = new Date(query.to);
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.sensorReading.findMany({
        where,
        orderBy: { recordedAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.sensorReading.count({ where }),
    ]);

    return {
      deviceId: device.deviceId,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      items: items.map((r) => this.serializeReading(r, device.deviceId)),
    };
  }

  async getAnalytics(idOrDeviceId: string, user: AuthUser, query: AnalyticsQueryDto) {
    const device = await this.devicesService.findOneForUser(idOrDeviceId, user);
    const view: AnalyticsView = query.view ?? 'daily';
    const now = new Date();
    const hoursBack = view === 'daily' ? 24 : view === 'weekly' ? 24 * 7 : 24 * 30;
    const from = new Date(now.getTime() - hoursBack * 3600_000);

    const [readings, pumpCommands] = await Promise.all([
      this.prisma.sensorReading.findMany({
        where: {
          deviceId: device.id,
          recordedAt: { gte: from, lte: now },
        },
        orderBy: { recordedAt: 'asc' },
      }),
      this.prisma.actuatorCommand.findMany({
        where: {
          deviceId: device.id,
          actuatorType: ActuatorType.WATER_PUMP,
          status: CommandStatus.ACKNOWLEDGED,
          issuedAt: { gte: from, lte: now },
        },
        orderBy: { issuedAt: 'asc' },
      }),
    ]);

    const buckets = this.buildAnalyticsBuckets(readings, view);
    const pumpTimeline = this.buildPumpTimeline(pumpCommands, now);
    const totalPumpRuntimeSec = pumpTimeline.reduce((sum, ev) => sum + ev.durationSec, 0);
    const estimatedFlowLpm = query.estimatedFlowLpm ?? null;
    const estimatedLiters =
      estimatedFlowLpm !== null
        ? Number(((totalPumpRuntimeSec / 60) * estimatedFlowLpm).toFixed(2))
        : null;

    return {
      deviceId: device.deviceId,
      view,
      from: from.toISOString(),
      to: now.toISOString(),
      totalReadings: readings.length,
      summary: {
        soilMoisture: this.computeMetricSummary(readings.map((r) => r.soilMoisture)),
        temperature: this.computeMetricSummary(readings.map((r) => r.temperature)),
        humidity: this.computeMetricSummary(readings.map((r) => r.humidity)),
        lightIntensity: this.computeMetricSummary(readings.map((r) => r.lightIntensity)),
      },
      buckets,
      pumpTimeline,
      waterUsage: {
        measurementAvailable: false,
        measuredLiters: null,
        isEstimate: true,
        estimatedFlowLpm,
        estimatedLiters,
        totalPumpRuntimeSec,
        pumpCycles: pumpTimeline.length,
        disclaimer:
          'Estimated from acknowledged WATER_PUMP ON durations and user-supplied nominal flow rate. No physical flow sensor is installed; actual water consumption is not measured.',
      },
    };
  }

  private computeMetricSummary(values: number[]) {
    if (values.length === 0) return null;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    return {
      min: Number(min.toFixed(1)),
      avg: Number(avg.toFixed(1)),
      max: Number(max.toFixed(1)),
    };
  }

  private buildAnalyticsBuckets(readings: SensorReading[], view: AnalyticsView) {
    const groups = new Map<
      string,
      {
        label: string;
        soil: number[];
        temp: number[];
        humidity: number[];
        light: number[];
      }
    >();

    for (const r of readings) {
      const iso = r.recordedAt.toISOString();
      const bucket = view === 'daily' ? iso.slice(0, 13) + ':00' : iso.slice(0, 10);
      const label = view === 'daily' ? iso.slice(11, 16) : iso.slice(5, 10);
      let entry = groups.get(bucket);
      if (!entry) {
        entry = { label, soil: [], temp: [], humidity: [], light: [] };
        groups.set(bucket, entry);
      }
      entry.soil.push(r.soilMoisture);
      entry.temp.push(r.temperature);
      entry.humidity.push(r.humidity);
      entry.light.push(r.lightIntensity);
    }

    const avg = (arr: number[]) => Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1));

    return Array.from(groups.entries()).map(([bucket, g]) => ({
      bucket,
      label: g.label,
      count: g.soil.length,
      avgSoilMoisture: avg(g.soil),
      minSoilMoisture: Number(Math.min(...g.soil).toFixed(1)),
      maxSoilMoisture: Number(Math.max(...g.soil).toFixed(1)),
      avgTemperature: avg(g.temp),
      avgHumidity: avg(g.humidity),
      avgLightIntensity: Math.round(g.light.reduce((a, b) => a + b, 0) / g.light.length),
    }));
  }

  private buildPumpTimeline(commands: ActuatorCommand[], windowEnd: Date) {
    const events: {
      id: string;
      source: string;
      reason: string;
      startedAt: string;
      endedAt: string;
      durationSec: number;
      estimatedStop: boolean;
    }[] = [];

    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      if (cmd.action !== ActuatorStateValue.ON) continue;

      const startTime = cmd.ackedAt ?? cmd.issuedAt;
      const nextOff = commands
        .slice(i + 1)
        .find((c) => c.action === ActuatorStateValue.OFF);

      let endTime: Date;
      let estimatedStop = false;
      if (nextOff) {
        endTime = nextOff.ackedAt ?? nextOff.issuedAt;
      } else {
        const capSec = cmd.maxDurationSec ?? 120;
        const capped = new Date(startTime.getTime() + capSec * 1000);
        endTime = capped < windowEnd ? capped : windowEnd;
        estimatedStop = true;
      }

      const durationSec = Math.max(0, Math.round((endTime.getTime() - startTime.getTime()) / 1000));
      events.push({
        id: cmd.id,
        source: cmd.source,
        reason: cmd.reason,
        startedAt: startTime.toISOString(),
        endedAt: endTime.toISOString(),
        durationSec,
        estimatedStop,
      });
    }

    return events;
  }

  private serializeReading(reading: SensorReading, deviceUid: string) {
    return {
      id: reading.id.toString(),
      deviceId: deviceUid,
      messageId: reading.messageId,
      schemaVersion: reading.schemaVersion,
      sensors: {
        soilMoisture: reading.soilMoisture,
        temperature: reading.temperature,
        humidity: reading.humidity,
        lightIntensity: reading.lightIntensity,
      },
      recordedAt: reading.recordedAt.toISOString(),
      ingestedAt: reading.ingestedAt.toISOString(),
    };
  }
}
