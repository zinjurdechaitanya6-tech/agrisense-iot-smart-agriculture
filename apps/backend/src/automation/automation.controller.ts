import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard, Roles, RolesGuard } from '../auth/guards/auth.guards';
import { AuthUser } from '../devices/devices.service';
import { AutomationService } from './automation.service';
import { CreateAutomationRuleDto, UpdateAutomationRuleDto } from './dto/automation.dto';

@ApiTags('Automation')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller()
export class AutomationController {
  constructor(private readonly automationService: AutomationService) {}

  @Get('devices/:id/automation-rules')
  @ApiOperation({ summary: 'List automation rules for a device' })
  @ApiResponse({ status: 200, description: 'List of automation rules' })
  listRules(@Param('id') id: string, @Req() req: { user: AuthUser }) {
    return this.automationService.listRules(id, req.user);
  }

  @Post('devices/:id/automation-rules')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Create an automation rule for a device actuator' })
  @ApiResponse({ status: 201, description: 'Rule created' })
  createRule(
    @Param('id') id: string,
    @Body() dto: CreateAutomationRuleDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.automationService.createRule(id, dto, req.user);
  }

  @Patch('automation-rules/:ruleId')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Update an automation rule' })
  @ApiResponse({ status: 200, description: 'Rule updated' })
  updateRule(
    @Param('ruleId') ruleId: string,
    @Body() dto: UpdateAutomationRuleDto,
    @Req() req: { user: AuthUser },
  ) {
    return this.automationService.updateRule(ruleId, dto, req.user);
  }

  @Patch('automation-rules/:ruleId/toggle')
  @Roles(UserRole.ADMIN, UserRole.OPERATOR)
  @ApiOperation({ summary: 'Enable or disable an automation rule' })
  @ApiResponse({ status: 200, description: 'Rule toggled' })
  toggleRule(@Param('ruleId') ruleId: string, @Req() req: { user: AuthUser }) {
    return this.automationService.toggleRule(ruleId, req.user);
  }
}
