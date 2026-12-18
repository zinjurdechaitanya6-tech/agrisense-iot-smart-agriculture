import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import * as path from 'path';
import { ActuatorsModule } from './actuators/actuators.module';
import { AlertsModule } from './alerts/alerts.module';
import { AuthModule } from './auth/auth.module';
import { AutomationModule } from './automation/automation.module';
import { DevicesModule } from './devices/devices.module';
import { MqttClientModule } from './mqtt/mqtt-client.module';
import { MqttModule } from './mqtt/mqtt.module';
import { PrismaModule } from './prisma/prisma.module';
import { RealtimeModule } from './realtime/realtime.module';
import { TelemetryModule } from './telemetry/telemetry.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '../../.env'),
      ],
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: Number(config.get<string>('THROTTLE_TTL_MS', '60000')),
          limit: Number(config.get<string>('THROTTLE_LIMIT', '10')),
        },
      ],
    }),
    PrismaModule,
    MqttClientModule,
    AuthModule,
    DevicesModule,
    TelemetryModule,
    RealtimeModule,
    AlertsModule,
    ActuatorsModule,
    AutomationModule,
    MqttModule,
  ],
})
export class AppModule {}
