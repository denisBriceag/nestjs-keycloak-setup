import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { User } from '../entities/user.entity';
import { UserRole } from '../enums/user-role.enum';
import { UserStatus } from '../enums/user-status.enum';
import { SubscriptionPlan } from '../enums/subscription-plan.enum';

export class UserResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'user@example.com' }) email: string;
  @ApiPropertyOptional({ nullable: true }) name: string | null;
  @ApiProperty({ enum: UserRole }) role: UserRole;
  @ApiProperty({ enum: UserStatus }) status: UserStatus;
  @ApiProperty({ example: 'en' }) language: string;
  @ApiProperty({ example: 'EUR' }) defaultCurrency: string;
  @ApiPropertyOptional({ nullable: true }) country: string | null;
  @ApiPropertyOptional({ nullable: true }) timezone: string | null;
  @ApiProperty({ enum: SubscriptionPlan }) subscriptionPlan: SubscriptionPlan;

  static from(user: User): UserResponseDto {
    const dto = new UserResponseDto();
    dto.id = user.id;
    dto.email = user.email;
    dto.name = user.name;
    dto.role = user.role;
    dto.status = user.status;
    dto.language = user.language;
    dto.defaultCurrency = user.defaultCurrency;
    dto.country = user.country;
    dto.timezone = user.timezone;
    dto.subscriptionPlan = user.subscriptionPlan;
    return dto;
  }
}
