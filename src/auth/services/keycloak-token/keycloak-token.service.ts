import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';

import { firstValueFrom } from 'rxjs';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { keycloakConfig } from '@core/config/configs/keycloak.config';

import { mapKeycloakError } from '../../mappers/auth-error.mapper';
import { KeycloakTokenResponse } from '../../interfaces/keycloak-token.interface';

const FORM_HEADERS = { 'Content-Type': 'application/x-www-form-urlencoded' };

@Injectable()
export class KeycloakTokenService {
  private readonly _logger = new Logger(KeycloakTokenService.name);
  private readonly _realmUrl: string;
  private readonly _clientId: string;
  private readonly _clientSecret: string;

  constructor(
    private readonly _httpService: HttpService,
    @Inject(keycloakConfig.KEY)
    config: ConfigType<typeof keycloakConfig>,
  ) {
    this._realmUrl = `${config.baseUrl}/realms/${config.realm}/protocol/openid-connect`;
    this._clientId = config.authClientId;
    this._clientSecret = config.authClientSecret;
  }

  async passwordGrant(
    username: string,
    password: string,
  ): Promise<KeycloakTokenResponse> {
    try {
      const response = await firstValueFrom(
        this._httpService.post<KeycloakTokenResponse>(
          `${this._realmUrl}/token`,
          new URLSearchParams({
            grant_type: 'password',
            client_id: this._clientId,
            client_secret: this._clientSecret,
            username,
            password,
            scope: 'openid',
          }).toString(),
          { headers: FORM_HEADERS },
        ),
      );
      return response.data;
    } catch (error) {
      throw mapKeycloakError(error);
    }
  }

  async refreshGrant(refreshToken: string): Promise<KeycloakTokenResponse> {
    try {
      const response = await firstValueFrom(
        this._httpService.post<KeycloakTokenResponse>(
          `${this._realmUrl}/token`,
          new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: this._clientId,
            client_secret: this._clientSecret,
            refresh_token: refreshToken,
          }).toString(),
          { headers: FORM_HEADERS },
        ),
      );
      return response.data;
    } catch (error) {
      const mapped = mapKeycloakError(error);
      // An expired/revoked refresh token is not a credentials problem —
      // "Invalid email or password." would mislead mobile retry logic.
      if (mapped.code === ErrorCodes.INVALID_CREDENTIALS) {
        throw new AppException(
          ErrorCodes.UNAUTHORIZED,
          'Invalid or expired refresh token.',
          HttpStatus.UNAUTHORIZED,
        );
      }
      throw mapped;
    }
  }

  /** Revokes the refresh token in Keycloak. Never throws — logout must be idempotent. */
  async logout(refreshToken: string): Promise<boolean> {
    try {
      await firstValueFrom(
        this._httpService.post(
          `${this._realmUrl}/logout`,
          new URLSearchParams({
            client_id: this._clientId,
            client_secret: this._clientSecret,
            refresh_token: refreshToken,
          }).toString(),
          { headers: FORM_HEADERS },
        ),
      );
      return true;
    } catch {
      this._logger.warn(
        'Keycloak logout failed (token may already be invalid)',
      );
      return false;
    }
  }
}
