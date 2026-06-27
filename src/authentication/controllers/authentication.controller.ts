import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthenticationService } from '../services/authentication.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import type { AuthenticatedUser } from '../strategies/jwt.strategy';
import { SignInDto } from '../dto/sign-in.dto';
import { RegisterDto } from '../dto/register.dto';
import { MobileExchangeDto } from '../dto/mobile-exchange.dto';
import { LogoutDto } from '../dto/logout.dto';
import { RefreshDto } from '../dto/refresh.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthenticationController {
  constructor(private readonly _authService: AuthenticationService) {}

  @Get('login')
  @Throttle({ auth: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Redirect browser to Keycloak login' })
  async login(@Res() res: Response) {
    const url = await this._authService.buildLoginUrl();
    res.redirect(url);
  }

  @Get('callback')
  @ApiOperation({
    summary: 'Keycloak redirect callback — exchanges code for tokens',
  })
  @ApiOkResponse({ description: 'Access and refresh tokens' })
  async callback(
    @Query('code') code: string,
    @Query('state') state: string,
    @Res() res: Response,
  ) {
    const tokens = await this._authService.handleCallback(code, state);
    res.json(tokens);
  }

  @Post('sign-in')
  @HttpCode(HttpStatus.OK)
  @Throttle({ auth: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Sign in with email and password' })
  @ApiOkResponse({ description: 'Tokens + user profile' })
  signIn(@Body() body: SignInDto) {
    return this._authService.signIn(body.email, body.password);
  }

  @Post('register')
  @Throttle({ auth: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Register a new account' })
  @ApiCreatedResponse({ description: 'Tokens + created user profile' })
  register(@Body() body: RegisterDto) {
    return this._authService.register(body);
  }

  @Post('mobile/exchange')
  @Throttle({ auth: { ttl: 60_000, limit: 10 } })
  @ApiOperation({
    summary: 'Exchange PKCE authorization code from mobile for tokens',
  })
  @ApiOkResponse({ description: 'Access and refresh tokens' })
  exchangeMobileCode(@Body() body: MobileExchangeDto) {
    return this._authService.exchangeMobileCode(body);
  }

  @Post('refresh')
  @Throttle({ auth: { ttl: 60_000, limit: 10 } })
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiOkResponse({ description: 'New access and refresh tokens' })
  refresh(@Body() body: RefreshDto) {
    return this._authService.refresh(body.refresh_token);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke refresh token and blocklist access token' })
  @ApiNoContentResponse()
  logout(@Body() body: LogoutDto) {
    return this._authService.logout(body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user profile from DB' })
  @ApiOkResponse({
    description: 'Full user profile including role, age, gender',
  })
  getProfile(@CurrentUser() user: AuthenticatedUser) {
    return this._authService.getProfile(user.sub);
  }
}
