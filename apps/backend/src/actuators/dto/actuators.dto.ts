import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActuatorStateValue } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ManualActuatorDto {
  @ApiProperty({ enum: ActuatorStateValue, example: ActuatorStateValue.ON })
  @IsEnum(ActuatorStateValue)
  action!: ActuatorStateValue;

  @ApiPropertyOptional({ example: 'Manual greenhouse watering', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  reason?: string;

  @ApiPropertyOptional({ example: 120, minimum: 5, maximum: 600, description: 'Max runtime in seconds (pump safety cap)' })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(600)
  maxDurationSec?: number;

  @ApiPropertyOptional({ example: 300, minimum: 30, maximum: 3600, description: 'Manual override duration in seconds' })
  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(3600)
  overrideDurationSec?: number;

  @ApiPropertyOptional({ example: 'manual-req-001', maxLength: 128 })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  idempotencyKey?: string;
}

export interface ActuatorCommandPayloadV1 {
  schemaVersion: 1;
  commandId: string;
  deviceId: string;
  actuator: string;
  desiredState: ActuatorStateValue;
  source: 'AUTOMATION' | 'MANUAL';
  maxDurationSec?: number;
  issuedAt: string;
}

export interface ActuatorAckPayloadV1 {
  schemaVersion?: number;
  commandId: string;
  deviceId: string;
  actuator: string;
  reportedState: ActuatorStateValue;
  acknowledgedAt: string;
  success: boolean;
  error?: string | null;
}
