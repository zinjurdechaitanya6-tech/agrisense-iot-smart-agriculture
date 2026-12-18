import { Controller, Get, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/guards/auth.guards';
import { AuthUser } from '../devices/devices.service';
import { AlertsService } from './alerts.service';

@ApiTags('Alerts')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  @Get()
  @ApiOperation({ summary: 'List alerts for owned devices (or all for ADMIN)' })
  @ApiQuery({ name: 'deviceId', required: false })
  @ApiQuery({ name: 'acknowledged', required: false, type: Boolean })
  @ApiQuery({ name: 'resolved', required: false, type: Boolean })
  @ApiResponse({ status: 200, description: 'List of alerts' })
  findAll(
    @Req() req: { user: AuthUser },
    @Query('deviceId') deviceId?: string,
    @Query('acknowledged') acknowledged?: string,
    @Query('resolved') resolved?: string,
  ) {
    return this.alertsService.findAllForUser(req.user, {
      deviceId,
      acknowledged: acknowledged === undefined ? undefined : acknowledged === 'true',
      resolved: resolved === undefined ? undefined : resolved === 'true',
    });
  }

  @Patch(':id/acknowledge')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Acknowledge an alert' })
  @ApiResponse({ status: 200, description: 'Alert acknowledged' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Alert not found' })
  acknowledge(@Param('id') id: string, @Req() req: { user: AuthUser }) {
    return this.alertsService.acknowledge(id, req.user);
  }
}
