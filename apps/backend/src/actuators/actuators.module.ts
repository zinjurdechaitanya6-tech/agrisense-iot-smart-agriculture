import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { AuthModule } from '../auth/auth.module';
import { DevicesModule } from '../devices/devices.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { ActuatorsController } from './actuators.controller';
import { ActuatorsService } from './actuators.service';

@Module({
  imports: [AuthModule, DevicesModule, AlertsModule, RealtimeModule],
  controllers: [ActuatorsController],
  providers: [ActuatorsService],
  exports: [ActuatorsService],
})
export class ActuatorsModule {}
