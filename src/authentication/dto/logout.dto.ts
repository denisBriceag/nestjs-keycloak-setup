import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LogoutDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  refresh_token: string;

  @ApiPropertyOptional({
    description:
      'When provided, the access token is added to the revocation blocklist',
  })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  access_token?: string;
}
