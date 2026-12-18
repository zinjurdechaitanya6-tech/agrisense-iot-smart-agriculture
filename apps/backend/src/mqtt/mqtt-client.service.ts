import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as mqtt from 'mqtt';
import * as path from 'path';

export type MqttMessageHandler = (topic: string, payloadBuffer: Buffer) => Promise<void> | void;

@Injectable()
export class MqttClientService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MqttClientService.name);
  private client: mqtt.MqttClient | null = null;
  private messageHandler: MqttMessageHandler | null = null;

  constructor(private readonly configService: ConfigService) {}

  setMessageHandler(handler: MqttMessageHandler): void {
    this.messageHandler = handler;
  }

  onModuleInit(): void {
    const enabled = this.configService.get<string>('MQTT_ENABLED', 'true') !== 'false';
    if (!enabled) {
      this.logger.log('MQTT client disabled via MQTT_ENABLED=false');
      return;
    }

    const host = this.configService.get<string>('MQTT_BROKER_HOST', 'localhost');
    const port = Number(this.configService.get<string>('MQTT_BROKER_PORT', '8883'));
    const username = this.configService.get<string>('MQTT_BACKEND_USER');
    const password = this.configService.get<string>('MQTT_BACKEND_PASSWORD');
    const caPathRaw = this.configService.get<string>(
      'MQTT_CA_CERT_PATH',
      '../../infra/mosquitto/certs/ca.crt',
    );
    const candidates = [
      path.resolve(process.cwd(), caPathRaw),
      path.resolve(process.cwd(), 'infra/mosquitto/certs/ca.crt'),
      path.resolve(__dirname, '../../../infra/mosquitto/certs/ca.crt'),
      path.resolve(__dirname, '../../../../infra/mosquitto/certs/ca.crt'),
    ];
    const caPath = candidates.find((p) => fs.existsSync(p));

    if (!username || !password) {
      this.logger.error('MQTT_BACKEND_USER and MQTT_BACKEND_PASSWORD must be configured');
      return;
    }
    if (!caPath) {
      this.logger.error(`MQTT CA certificate not found (checked: ${candidates.join(', ')})`);
      return;
    }

    const ca = fs.readFileSync(caPath);
    this.client = mqtt.connect(`mqtts://${host}:${port}`, {
      clientId: `agrisense-backend-${process.pid}`,
      username,
      password,
      ca,
      rejectUnauthorized: true,
      clean: true,
      reconnectPeriod: 5000,
      connectTimeout: 10000,
    });

    this.client.on('connect', () => {
      this.logger.log(`Connected to MQTT TLS broker at mqtts://${host}:${port}`);
      this.client?.subscribe(
        [
          'agrisense/devices/+/telemetry',
          'agrisense/devices/+/status',
          'agrisense/devices/+/acks',
        ],
        { qos: 1 },
        (err) => {
          if (err) {
            this.logger.error(`MQTT subscription error: ${err.message}`);
          } else {
            this.logger.log('Subscribed to telemetry, status, and acks topics (QoS 1)');
          }
        },
      );
    });

    this.client.on('reconnect', () => this.logger.warn('Reconnecting to MQTT TLS broker...'));
    this.client.on('error', (err) => this.logger.error(`MQTT client error: ${err.message}`));
    this.client.on('message', (topic, messageBuffer) => {
      if (this.messageHandler) {
        void this.messageHandler(topic, messageBuffer);
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await new Promise<void>((resolve) => {
        this.client?.end(false, {}, () => resolve());
      });
      this.client = null;
    }
  }

  isConnected(): boolean {
    return Boolean(this.client?.connected);
  }

  async publishJson(topic: string, payload: Record<string, unknown>, qos: 0 | 1 = 1): Promise<boolean> {
    if (!this.client || !this.client.connected) {
      this.logger.warn(`Cannot publish to ${topic}: MQTT client not connected`);
      return false;
    }

    return new Promise<boolean>((resolve) => {
      this.client?.publish(topic, JSON.stringify(payload), { qos }, (err) => {
        if (err) {
          this.logger.error(`Failed publishing to ${topic}: ${err.message}`);
          resolve(false);
        } else {
          resolve(true);
        }
      });
    });
  }
}
