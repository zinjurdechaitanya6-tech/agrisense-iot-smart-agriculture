import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/guards/auth.guards';
import { AuthUser } from '../devices/devices.service';
import { ActuatorsService } from './actuators.service';
import { ManualActuatorDto } from './dto/actuators.dto';

@ApiTags('Actuators')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('devices/:id/actuators')
export class ActuatorsController {
  constructor(private readonly actuatorsService: ActuatorsService) {}

  @Get()
  @ApiOperation({ summary: 'Get reported/desired actuator states and recent commands' })
  @ApiResponse({ status: 200, description: 'Actuator states and command history' })
  getStates(@Param('id') id: string, @Req() req: { user: AuthUser }) {
    return this.actuatorsService.getStates(id, req.user);
  }

  @Post(':actuator/manual')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Issue a manual ON/OFF actuator command' })
  @ApiResponse({ status: 201, description: 'Command issued' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 409, description: 'Device offline or unsafe state' })
  manualControl(
    @Param('id') id: string,
    @Param('actuator') actuator: string,
    @Body() dto: ManualActuatorDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.actuatorsService.manualControl(id, actuator, dto, req.user);
  }
}
