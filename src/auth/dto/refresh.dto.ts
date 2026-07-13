import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class RefreshDto {
  @ApiProperty({ example: 'eyJhbGciOiJSUzI1NiIsInR5cCIgOiAiSldUIi...' })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
