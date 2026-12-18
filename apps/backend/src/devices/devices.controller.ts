import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/guards/auth.guards';
import { AuthUser, DevicesService } from './devices.service';
import { CreateDeviceDto } from './dto/create-device.dto';

@ApiTags('Devices')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Post()
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Register a new IoT device' })
  @ApiResponse({ status: 201, description: 'Device registered' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 409, description: 'Device already exists' })
  create(@Body() dto: CreateDeviceDto, @Req() req: { user: AuthUser }) {
    return this.devicesService.create(dto, req.user.id);
  }

  @Get()
  @ApiOperation({ summary: 'List devices owned by the authenticated user (or all for ADMIN)' })
  @ApiResponse({ status: 200, description: 'List of devices' })
  findAll(@Req() req: { user: AuthUser }) {
    return this.devicesService.findAllForUser(req.user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get device details by UUID or deviceId' })
  @ApiResponse({ status: 200, description: 'Device details' })
  @ApiResponse({ status: 403, description: 'Forbidden (not device owner)' })
  @ApiResponse({ status: 404, description: 'Device not found' })
  findOne(@Param('id') id: string, @Req() req: { user: AuthUser }) {
    return this.devicesService.findOneForUser(id, req.user);
  }
}
