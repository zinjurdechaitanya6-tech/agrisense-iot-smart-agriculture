import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class CreateDeviceDto {
  @ApiProperty({ example: 'esp32-greenhouse-01', description: 'Unique hardware/MQTT device identifier' })
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  @Matches(/^[a-zA-Z0-9_-]+$/, {
    message: 'deviceId must contain only alphanumeric characters, hyphens, or underscores',
  })
  deviceId!: string;

  @ApiProperty({ example: 'Greenhouse Zone A' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ example: 'North Polyhouse' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  location?: string;

  @ApiPropertyOptional({ example: 'esp32-greenhouse-01', description: 'MQTT username (defaults to deviceId)' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  mqttUsername?: string;

  @ApiPropertyOptional({ example: { firmware: 'sim-1.0', crop: 'tomato' } })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
