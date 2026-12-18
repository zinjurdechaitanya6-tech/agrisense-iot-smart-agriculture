import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActuatorType } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateAutomationRuleDto {
  @ApiProperty({ enum: ActuatorType, example: ActuatorType.WATER_PUMP })
  @IsEnum(ActuatorType)
  actuatorType!: ActuatorType;

  @ApiPropertyOptional({ example: 'tomato', description: 'Optional crop profile name' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cropType?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiProperty({ example: 35, description: 'Trigger ON threshold (hysteresis lower/upper bound)' })
  @IsNumber()
  onThreshold!: number;

  @ApiProperty({ example: 50, description: 'Trigger OFF threshold (hysteresis)' })
  @IsNumber()
  offThreshold!: number;

  @ApiPropertyOptional({ example: 120, minimum: 10, maximum: 1800 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(1800)
  maxRuntimeSec?: number;

  @ApiPropertyOptional({ example: 300, minimum: 0, maximum: 86400 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86400)
  cooldownSec?: number;

  @ApiPropertyOptional({ example: 30, minimum: 0, maximum: 3600 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3600)
  minHoldSec?: number;

  @ApiPropertyOptional({ example: 60, minimum: 10, maximum: 3600 })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(3600)
  staleTimeoutSec?: number;

  @ApiPropertyOptional({ example: { startHour: 6, endHour: 20 } })
  @IsOptional()
  @IsObject()
  schedule?: { startHour: number; endHour: number };
}

export class UpdateAutomationRuleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  cropType?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  onThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  offThreshold?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(1800)
  maxRuntimeSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(86400)
  cooldownSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3600)
  minHoldSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(3600)
  staleTimeoutSec?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  schedule?: { startHour: number; endHour: number };
}
