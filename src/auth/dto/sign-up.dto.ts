import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { UserRole } from '@modules/users/enums/user-role.enum';

import { CURRENCY_RULE, PASSWORD_RULE } from '@common/constants/regex.const';

export const SUPPORTED_LANGUAGES = ['en', 'ro', 'ru'] as const;

const normalizeEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class SignUpDto {
  @ApiProperty({ example: 'user@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  email: string;

  @ApiProperty({ minLength: 8, example: 'StrongPassword123!' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(PASSWORD_RULE, {
    message:
      'password must contain uppercase, lowercase, digit and special character',
  })
  password: string;

  @ApiPropertyOptional({ example: 'Anastasia' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @ApiPropertyOptional({ enum: UserRole, default: UserRole.LANDLORD })
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @ApiPropertyOptional({ enum: SUPPORTED_LANGUAGES, default: 'en' })
  @IsOptional()
  @IsIn([...SUPPORTED_LANGUAGES])
  language?: string;

  @ApiPropertyOptional({ example: 'EUR', default: 'EUR' })
  @IsOptional()
  @IsString()
  @Matches(CURRENCY_RULE, {
    message: 'defaultCurrency must be a 3-letter uppercase code',
  })
  defaultCurrency?: string;

  @ApiPropertyOptional({ example: 'Moldova' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  country?: string;

  @ApiPropertyOptional({ example: 'Europe/Chisinau' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}
