import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AuthGuard } from '@auth/guards/auth.guard';
import { CurrentUser } from '@auth/decorators/current-user.decorator';
import type { CurrentUserContext } from '@auth/interfaces/current-user-context.interface';

import { UsersService } from '../services/users.service';
import { UserResponseDto } from '../dto/user-response.dto';
import { UpdatePreferencesDto } from '../dto/update-preferences.dto';

@ApiTags('Me')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('me')
export class UsersController {
  constructor(private readonly _usersService: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Get the current user profile' })
  @ApiOkResponse({ type: UserResponseDto })
  async getMe(
    @CurrentUser() user: CurrentUserContext,
  ): Promise<UserResponseDto> {
    return UserResponseDto.from(await this._usersService.getMe(user.userId));
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update language, currency, country, timezone' })
  @ApiOkResponse({ type: UserResponseDto })
  async updatePreferences(
    @CurrentUser() user: CurrentUserContext,
    @Body() dto: UpdatePreferencesDto,
  ): Promise<UserResponseDto> {
    return UserResponseDto.from(
      await this._usersService.updatePreferences(user.userId, dto),
    );
  }
}
