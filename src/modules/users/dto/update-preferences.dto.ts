import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { SUPPORTED_LANGUAGES } from '@auth/dto/sign-up.dto';

export class UpdatePreferencesDto {
  @ApiPropertyOptional({ enum: SUPPORTED_LANGUAGES })
  @IsOptional()
  @IsIn([...SUPPORTED_LANGUAGES])
  language?: string;

  @ApiPropertyOptional({ example: 'EUR' })
  @IsOptional()
  @Matches(/^[A-Z]{3}$/, {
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
