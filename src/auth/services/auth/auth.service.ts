import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { UsersService } from '@modules/users/services/users.service';
import { UserResponseDto } from '@modules/users/dto/user-response.dto';
import { UserRole } from '@modules/users/enums/user-role.enum';
import { UserStatus } from '@modules/users/enums/user-status.enum';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { RedisService } from '@core/redis/redis.service';
import { authConfig } from '@core/config/configs/auth.config';

import { KeycloakUserService } from '../keycloak-user/keycloak-user.service';
import { KeycloakTokenService } from '../keycloak-token/keycloak-token.service';
import { LoginAttemptService } from '../login-attempt/login-attempt.service';
import { TokenDenylistService } from '../token-denylist/token-denylist.service';
import type { KeycloakTokenResponse } from '../../interfaces/keycloak-token.interface';
import { SignUpDto } from '../../dto/sign-up.dto';
import { SignInDto } from '../../dto/sign-in.dto';
import { RefreshDto } from '../../dto/refresh.dto';
import { LogoutDto } from '../../dto/logout.dto';
import { decodeJwtPayload } from '../../utils/jwt.util';
import type { CurrentUserContext } from '../../interfaces/current-user-context.interface';

export interface SignInResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  refreshExpiresIn: number;
  tokenType: string;
  user: UserResponseDto;
}

@Injectable()
export class AuthService {
  private readonly _logger = new Logger(AuthService.name);
  private readonly _allowAdminPublicSignup: boolean;

  constructor(
    private readonly _usersService: UsersService,
    private readonly _keycloakUsers: KeycloakUserService,
    private readonly _keycloakTokens: KeycloakTokenService,
    private readonly _loginAttempts: LoginAttemptService,
    private readonly _denylist: TokenDenylistService,
    private readonly _redis: RedisService,
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
  ) {
    this._allowAdminPublicSignup = config.allowAdminPublicSignup;
  }

  async signUp(dto: SignUpDto, ip: string): Promise<{ user: UserResponseDto }> {
    await this._loginAttempts.assertSignUpAllowed(ip);

    const role = dto.role ?? UserRole.LANDLORD;

    if (role === UserRole.ADMIN && !this._allowAdminPublicSignup) {
      throw new AppException(
        ErrorCodes.ADMIN_SIGNUP_NOT_ALLOWED,
        'Admin sign-up is not allowed.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (await this._usersService.findByEmail(dto.email)) {
      throw new AppException(
        ErrorCodes.USER_ALREADY_EXISTS,
        'An account with this email already exists.',
        HttpStatus.CONFLICT,
      );
    }

    const keycloakSub = await this._keycloakUsers.provisionUser({
      email: dto.email,
      password: dto.password,
      name: dto.name ?? null,
      role,
    });

    try {
      const user = await this._usersService.create({
        keycloakSub,
        email: dto.email,
        name: dto.name ?? null,
        role,
        language: dto.language ?? 'en',
        defaultCurrency: dto.defaultCurrency ?? 'EUR',
        country: dto.country ?? null,
        timezone: dto.timezone ?? null,
      });
      return { user: UserResponseDto.from(user) };
    } catch (error) {
      // Compensating cleanup: identity without an app user must not linger.
      try {
        await this._keycloakUsers.deprovisionUser(keycloakSub);
      } catch (cleanupError) {
        this._logger.error(
          `RECONCILE: Keycloak deprovision failed for sub ${keycloakSub} — orphaned identity needs manual cleanup`,
          cleanupError instanceof Error ? cleanupError.stack : undefined,
        );
      }
      this._logger.error(
        `Sign-up failed after Keycloak provisioning for sub ${keycloakSub}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new AppException(
        ErrorCodes.INTERNAL_SERVER_ERROR,
        'Sign-up failed. Please try again.',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async signIn(dto: SignInDto, ip: string): Promise<SignInResponse> {
    await this._loginAttempts.assertSignInAllowed(dto.email, ip, dto.deviceId);

    let tokens: KeycloakTokenResponse;
    try {
      tokens = await this._keycloakTokens.passwordGrant(
        dto.email,
        dto.password,
      );
    } catch (error) {
      if (
        error instanceof AppException &&
        error.code === ErrorCodes.INVALID_CREDENTIALS
      ) {
        await this._loginAttempts.recordFailedSignIn(dto.email);
      }
      throw error;
    }

    const payload = decodeJwtPayload(tokens.access_token);
    const user = await this._usersService.findByKeycloakSub(payload.sub);
    if (!user) {
      await this._keycloakTokens.logout(tokens.refresh_token);
      throw new AppException(
        ErrorCodes.APP_USER_NOT_FOUND,
        'This account is not active in RentKeeper.',
        HttpStatus.FORBIDDEN,
      );
    }
    if (user.status !== UserStatus.ACTIVE) {
      await this._keycloakTokens.logout(tokens.refresh_token);
      throw new AppException(
        ErrorCodes.USER_BLOCKED,
        'This account is not active.',
        HttpStatus.FORBIDDEN,
      );
    }

    await this._usersService.updateLastLogin(user.id);
    await this._loginAttempts.resetSignIn(dto.email);

    if (dto.deviceId) {
      await this._redis.setex(
        `auth:session:${user.id}:${dto.deviceId}`,
        tokens.refresh_expires_in,
        JSON.stringify({
          deviceName: dto.deviceName ?? null,
          signedInAt: new Date().toISOString(),
        }),
      );
    }

    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      refreshExpiresIn: tokens.refresh_expires_in,
      tokenType: tokens.token_type,
      user: UserResponseDto.from(user),
    };
  }

  async refresh(dto: RefreshDto): Promise<SignInResponse> {
    const tokens = await this._keycloakTokens.refreshGrant(dto.refreshToken);

    const { sub } = decodeJwtPayload(tokens.access_token);
    const user = await this._usersService.findByKeycloakSub(sub);

    if (!user) {
      await this._keycloakTokens.logout(tokens.refresh_token);

      throw new AppException(
        ErrorCodes.APP_USER_NOT_FOUND,
        'This account is not active in RentKeeper.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      await this._keycloakTokens.logout(tokens.refresh_token);
      throw new AppException(
        ErrorCodes.USER_BLOCKED,
        'This account is not active.',
        HttpStatus.FORBIDDEN,
      );
    }

    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      refreshExpiresIn: tokens.refresh_expires_in,
      tokenType: tokens.token_type,
      user: UserResponseDto.from(user),
    };
  }

  async logout(
    user: CurrentUserContext,
    accessToken: string,
    dto: LogoutDto,
  ): Promise<{ success: true }> {
    await this._denylist.denylistAccessToken(accessToken);

    if (dto.refreshToken) {
      // Never throws — logout is idempotent from the app's perspective.
      await this._keycloakTokens.logout(dto.refreshToken);
    }

    const keysToClear = [`auth:context:${user.keycloakSub}`];

    if (dto.deviceId) {
      keysToClear.unshift(`auth:session:${user.userId}:${dto.deviceId}`);
    }

    await this._redis.del(...keysToClear);

    return { success: true };
  }
}
