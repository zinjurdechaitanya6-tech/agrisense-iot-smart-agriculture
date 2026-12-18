import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AlertSeverity, DeviceStatus } from '@prisma/client';
import { ActuatorsService } from '../actuators/actuators.service';
import { AlertsService } from '../alerts/alerts.service';
import { AutomationService } from '../automation/automation.service';
import { DevicesService } from '../devices/devices.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TelemetryService } from '../telemetry/telemetry.service';
import { MqttClientService } from './mqtt-client.service';

@Injectable()
export class MqttService implements OnModuleInit {
  private readonly logger = new Logger(MqttService.name);

  constructor(
    private readonly mqttClient: MqttClientService,
    private readonly devicesService: DevicesService,
    private readonly telemetryService: TelemetryService,
    private readonly actuatorsService: ActuatorsService,
    private readonly automationService: AutomationService,
    private readonly alertsService: AlertsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.mqttClient.setMessageHandler((topic, buf) => this.handleMessage(topic, buf));
  }

  isConnected(): boolean {
    return this.mqttClient.isConnected();
  }

  async handleMessage(topic: string, payloadBuffer: Buffer): Promise<void> {
    const match = /^agrisense\/devices\/([a-zA-Z0-9_-]+)\/(telemetry|status|acks)$/.exec(topic);
    if (!match) {
      this.logger.debug(`Ignoring unhandled MQTT topic: ${topic}`);
      return;
    }

    const [, deviceId, channel] = match;
    let parsed: unknown;
    try {
      parsed = JSON.parse(payloadBuffer.toString('utf8'));
    } catch {
      this.logger.warn(`Invalid JSON on topic ${topic}`);
      return;
    }

    try {
      if (channel === 'telemetry') {
        const result = await this.telemetryService.ingestTelemetry(deviceId, parsed);
        if (result.status === 'accepted') {
          const obj = parsed as {
            recordedAt: string;
            sensors: {
              soilMoisture: number;
              temperature: number;
              humidity: number;
              lightIntensity: number;
            };
          };
          this.realtime.emitToDevice(deviceId, 'telemetry:update', {
            deviceId,
            recordedAt: obj.recordedAt,
            sensors: obj.sensors,
          });
          const device = await this.devicesService.findByDeviceUid(deviceId);
          if (device) {
            await this.automationService.evaluateOnTelemetry(device, {
              soilMoisture: obj.sensors.soilMoisture,
              temperature: obj.sensors.temperature,
              humidity: obj.sensors.humidity,
              lightIntensity: obj.sensors.lightIntensity,
              recordedAt: new Date(obj.recordedAt),
            });
          }
        } else if (result.status === 'rejected') {
          await this.automationService.handleInvalidTelemetry(
            deviceId,
            result.reason ?? 'Invalid telemetry',
          );
        }
      } else if (channel === 'status') {
        await this.handleStatusMessage(deviceId, parsed);
      } else if (channel === 'acks') {
        await this.actuatorsService.handleAck(deviceId, parsed);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.error(`Failed processing ${channel} for ${deviceId}: ${msg}`);
    }
  }

  private async handleStatusMessage(deviceId: string, raw: unknown): Promise<void> {
    if (!raw || typeof raw !== 'object') return;
    const statusStr = (raw as { status?: unknown }).status;
    const device = await this.devicesService.findByDeviceUid(deviceId);

    if (statusStr === 'online') {
      await this.devicesService.updateDeviceStatus(deviceId, DeviceStatus.ONLINE);
      this.realtime.emitToDevice(deviceId, 'device:status', {
        deviceId,
        status: DeviceStatus.ONLINE,
        timestamp: new Date().toISOString(),
      });
      if (device) {
        await this.alertsService.resolveByCategory(device.id, 'DEVICE_OFFLINE');
      }
    } else if (statusStr === 'offline') {
      await this.devicesService.updateDeviceStatus(deviceId, DeviceStatus.OFFLINE);
      this.realtime.emitToDevice(deviceId, 'device:status', {
        deviceId,
        status: DeviceStatus.OFFLINE,
        timestamp: new Date().toISOString(),
      });
      if (device) {
        await this.alertsService.createAlert({
          deviceId: device.id,
          deviceUid: deviceId,
          severity: AlertSeverity.CRITICAL,
          category: 'DEVICE_OFFLINE',
          message: `Device "${deviceId}" went offline`,
        });
      }
    }
  }
}
