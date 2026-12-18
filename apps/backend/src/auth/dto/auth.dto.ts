import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsEnum, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { UserRole } from '@prisma/client';

export class RegisterDto {
  @ApiProperty({ example: 'farmer@agrisense.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'StrongPass123!', minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @ApiProperty({ example: 'Greenhouse Operator' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @ApiPropertyOptional({ enum: [UserRole.OPERATOR, UserRole.VIEWER], default: UserRole.OPERATOR })
  @IsOptional()
  @IsEnum([UserRole.OPERATOR, UserRole.VIEWER], {
    message: 'Self-registration role must be OPERATOR or VIEWER',
  })
  role?: UserRole;
}

export class LoginDto {
  @ApiProperty({ example: 'farmer@agrisense.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'StrongPass123!' })
  @IsString()
  @MinLength(1)
  password!: string;
}
