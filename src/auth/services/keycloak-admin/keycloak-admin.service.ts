import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';

import { firstValueFrom } from 'rxjs';
import { isAxiosError } from 'axios';

import { RedisService } from '@core/redis/redis.service';
import { keycloakConfig } from '@core/config/configs/keycloak.config';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';
import {
  mapKeycloakError,
  mapKeycloakAdminError,
} from '../../mappers/auth-error.mapper';

const ADMIN_TOKEN_KEY = 'auth:kc:admin-token';
const TOKEN_TTL_BUFFER_SECONDS = 30;

export interface CreateKeycloakUserInput {
  email: string;
  password: string;
  name?: string;
}

@Injectable()
export class KeycloakAdminService {
  private readonly _logger = new Logger(KeycloakAdminService.name);
  private readonly _baseUrl: string;
  private readonly _realm: string;
  private readonly _clientId: string;
  private readonly _clientSecret: string;

  constructor(
    private readonly _httpService: HttpService,
    @Inject(keycloakConfig.KEY)
    config: ConfigType<typeof keycloakConfig>,
    private readonly _redis: RedisService,
  ) {
    this._baseUrl = config.baseUrl;
    this._realm = config.realm;
    this._clientId = config.adminClientId;
    this._clientSecret = config.adminClientSecret;
  }

  private get _adminRealmUrl(): string {
    return `${this._baseUrl}/admin/realms/${this._realm}`;
  }

  async getAdminToken(): Promise<string> {
    const cached = await this._redis.get(ADMIN_TOKEN_KEY);
    if (cached) return cached;

    try {
      const response = await firstValueFrom(
        this._httpService.post<{ access_token: string; expires_in: number }>(
          `${this._baseUrl}/realms/${this._realm}/protocol/openid-connect/token`,
          new URLSearchParams({
            grant_type: 'client_credentials',
            client_id: this._clientId,
            client_secret: this._clientSecret,
          }).toString(),
          { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
        ),
      );
      const { access_token, expires_in } = response.data;
      const ttl = Math.max(expires_in - TOKEN_TTL_BUFFER_SECONDS, 1);
      await this._redis.setex(ADMIN_TOKEN_KEY, ttl, access_token);
      return access_token;
    } catch (error) {
      throw mapKeycloakError(error);
    }
  }

  async createUser(input: CreateKeycloakUserInput): Promise<string> {
    const headers = await this._authHeaders();
    try {
      const response = await firstValueFrom(
        this._httpService.post(
          `${this._adminRealmUrl}/users`,
          {
            username: input.email,
            email: input.email,
            firstName: input.name,
            enabled: true,
            emailVerified: false,
            requiredActions: [],
            credentials: [
              { type: 'password', value: input.password, temporary: false },
            ],
          },
          { headers },
        ),
      );
      const location = (response.headers as Record<string, string>).location;
      const id = location?.split('/').pop();
      if (!id) {
        throw new AppException(
          ErrorCodes.AUTH_SERVICE_UNAVAILABLE,
          'Authentication service is temporarily unavailable. Please try again later.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
      return id;
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        throw new AppException(
          ErrorCodes.USER_ALREADY_EXISTS,
          'An account with this email already exists.',
          HttpStatus.CONFLICT,
        );
      }
      throw mapKeycloakAdminError(error);
    }
  }

  async assignRealmRole(userId: string, roleName: string): Promise<void> {
    const headers = await this._authHeaders();
    try {
      const roleResponse = await firstValueFrom(
        this._httpService.get<{ id: string; name: string }>(
          `${this._adminRealmUrl}/roles/${roleName}`,
          { headers },
        ),
      );
      await firstValueFrom(
        this._httpService.post(
          `${this._adminRealmUrl}/users/${userId}/role-mappings/realm`,
          [{ id: roleResponse.data.id, name: roleResponse.data.name }],
          { headers },
        ),
      );
    } catch (error) {
      throw mapKeycloakAdminError(error);
    }
  }

  /** Compensating-cleanup helper. Never throws; a failed rollback is logged for reconciliation. */
  async deleteUser(userId: string): Promise<void> {
    try {
      const headers = await this._authHeaders();
      await firstValueFrom(
        this._httpService.delete(`${this._adminRealmUrl}/users/${userId}`, {
          headers,
        }),
      );
    } catch {
      this._logger.error(
        `RECONCILE: failed to delete Keycloak user ${userId} — orphaned identity needs manual cleanup`,
      );
    }
  }

  private async _authHeaders(): Promise<Record<string, string>> {
    const token = await this.getAdminToken();
    return {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };
  }
}
