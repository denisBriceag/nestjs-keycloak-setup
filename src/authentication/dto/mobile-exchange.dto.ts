import { IsString, IsNotEmpty } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class MobileExchangeDto {
  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  code_verifier: string;

  @ApiProperty()
  @IsString()
  @IsNotEmpty()
  redirect_uri: string;
}
