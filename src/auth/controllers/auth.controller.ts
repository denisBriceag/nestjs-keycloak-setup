import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { AuthService } from '../services/auth/auth.service';
import { SignUpDto } from '../dto/sign-up.dto';
import { SignInDto } from '../dto/sign-in.dto';
import { RefreshDto } from '../dto/refresh.dto';
import { LogoutDto } from '../dto/logout.dto';
import { AuthGuard } from '../guards/auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';

import type { CurrentUserContext } from '../interfaces/current-user-context.interface';
import type { AuthenticatedRequest } from '../typings/auth-request.type';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly _authService: AuthService) {}

  @Post('sign-up')
  @HttpCode(HttpStatus.CREATED)
  @Throttle({ default: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Register a new account (no auto sign-in)' })
  @ApiCreatedResponse({ description: 'Created app user profile' })
  signUp(@Body() dto: SignUpDto, @Ip() ip: string) {
    return this._authService.signUp(dto, ip);
  }

  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 15 } })
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ description: 'Keycloak tokens + app user profile' })
  signIn(@Body() dto: SignInDto, @Ip() ip: string) {
    return this._authService.signIn(dto, ip);
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Exchange a refresh token for a new token set' })
  @ApiOkResponse({ description: 'New Keycloak tokens + app user profile' })
  refresh(@Body() dto: RefreshDto) {
    return this._authService.refresh(dto);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @ApiOperation({ summary: 'Revoke refresh token, denylist access token' })
  @ApiOkResponse({ description: '{ success: true }' })
  logout(
    @Body() dto: LogoutDto,
    @CurrentUser() user: CurrentUserContext,
    @Req() request: AuthenticatedRequest,
  ) {
    return this._authService.logout(user, request.accessToken, dto);
  }
}
