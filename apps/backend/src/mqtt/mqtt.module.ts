import { Module } from '@nestjs/common';
import { ActuatorsModule } from '../actuators/actuators.module';
import { AlertsModule } from '../alerts/alerts.module';
import { AutomationModule } from '../automation/automation.module';
import { DevicesModule } from '../devices/devices.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TelemetryModule } from '../telemetry/telemetry.module';
import { MqttClientModule } from './mqtt-client.module';
import { MqttService } from './mqtt.service';

@Module({
  imports: [
    MqttClientModule,
    DevicesModule,
    TelemetryModule,
    ActuatorsModule,
    AutomationModule,
    AlertsModule,
    RealtimeModule,
  ],
  providers: [MqttService],
  exports: [MqttService],
})
export class MqttModule {}
