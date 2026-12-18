import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsDateString, IsIn, IsInt, IsNumber, IsOptional, Max, Min } from 'class-validator';

export type AnalyticsView = 'daily' | 'weekly' | 'monthly';

export class AnalyticsQueryDto {
  @ApiPropertyOptional({ enum: ['daily', 'weekly', 'monthly'], default: 'daily' })
  @IsOptional()
  @IsIn(['daily', 'weekly', 'monthly'])
  view?: AnalyticsView = 'daily';

  @ApiPropertyOptional({
    description: 'Optional nominal pump flow rate (L/min) for estimated water usage only',
    minimum: 0.1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(100)
  estimatedFlowLpm?: number;
}

export class TelemetryQueryDto {
  @ApiPropertyOptional({ example: '2026-12-16T00:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-16T23:59:59.999Z' })
  @IsOptional()
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 50, minimum: 1, maximum: 200 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number = 50;
}

export interface TelemetryPayloadV1 {
  schemaVersion: 1;
  deviceId: string;
  messageId: string;
  recordedAt: string;
  sensors: {
    soilMoisture: number;
    temperature: number;
    humidity: number;
    lightIntensity: number;
  };
}
