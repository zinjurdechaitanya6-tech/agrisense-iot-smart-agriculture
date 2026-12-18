import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard, RolesGuard } from '../auth/guards/auth.guards';
import { AuthUser } from '../devices/devices.service';
import { TelemetryQueryDto, AnalyticsQueryDto } from './dto/telemetry.dto';
import { TelemetryService } from './telemetry.service';

@ApiTags('Telemetry')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('devices/:id/telemetry')
export class TelemetryController {
  constructor(private readonly telemetryService: TelemetryService) {}

  @Get('latest')
  @ApiOperation({ summary: 'Get the latest sensor reading for a device' })
  @ApiResponse({ status: 200, description: 'Latest sensor reading' })
  @ApiResponse({ status: 403, description: 'Forbidden (not device owner)' })
  @ApiResponse({ status: 404, description: 'Device or reading not found' })
  getLatest(@Param('id') id: string, @Req() req: { user: AuthUser }) {
    return this.telemetryService.getLatestReading(id, req.user);
  }

  @Get('analytics')
  @ApiOperation({
    summary: 'Get daily/weekly/monthly aggregated analytics, pump timeline, and water usage estimate',
  })
  @ApiResponse({ status: 200, description: 'Aggregated analytics summary' })
  @ApiResponse({ status: 403, description: 'Forbidden (not device owner)' })
  @ApiResponse({ status: 404, description: 'Device not found' })
  getAnalytics(
    @Param('id') id: string,
    @Query() query: AnalyticsQueryDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.telemetryService.getAnalytics(id, req.user, query);
  }

  @Get()
  @ApiOperation({ summary: 'Get paginated historical sensor readings for a device' })
  @ApiResponse({ status: 200, description: 'Paginated telemetry history' })
  @ApiResponse({ status: 403, description: 'Forbidden (not device owner)' })
  @ApiResponse({ status: 404, description: 'Device not found' })
  getHistory(
    @Param('id') id: string,
    @Query() query: TelemetryQueryDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.telemetryService.getHistory(id, req.user, query);
  }
}
