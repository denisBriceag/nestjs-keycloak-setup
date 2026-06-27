import {
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ConfigType } from '@nestjs/config';
import type { Redis } from 'ioredis';
import * as crypto from 'crypto';

import { keycloakConfig } from '../../core/configs/keycloak.config';
import { UsersService } from '../../users/users.service';
import { User } from '../../users/entities/user.entity';
import { REDIS_CLIENT } from '../../core/redis/redis.module';
import { Role } from '../enums/role.enum';
import { RegisterDto } from '../dto/register.dto';
import { LogoutDto } from '../dto/logout.dto';
import { MobileExchangeDto } from '../dto/mobile-exchange.dto';
import { SignInDto } from '../dto/sign-in.dto';
import { KeycloakException } from '../../core/exceptions/keycloak.exception';
import { ERROR_MAP } from '../../core/constants/error-map';
import { KeycloakJwtPayload } from '../models/keycloak-jwt-payload.model';
import { AuthResponse, TokenResponse } from '../models/auth-response.model';

const PKCE_TTL_SECONDS = 300;
const ADMIN_TOKEN_KEY = 'keycloak:admin_token';
const TOKEN_BLOCKLIST_PREFIX = 'token:blocklist:';

@Injectable()
export class AuthenticationService {
  private readonly _apiUrl: string;

  constructor(
    @Inject(keycloakConfig.KEY)
    private readonly _kcConfig: ConfigType<typeof keycloakConfig>,
    private readonly _userService: UsersService,
    private readonly _configService: ConfigService,
    @Inject(REDIS_CLIENT) private readonly _redis: Redis,
  ) {
    this._apiUrl = this._configService.getOrThrow('API_URL');
  }

  private get _authorizationEndpoint() {
    return `${this._kcConfig.baseUrl}/realms/${this._kcConfig.realm}/protocol/openid-connect/auth`;
  }

  private get _tokenEndpoint() {
    return `${this._kcConfig.baseUrl}/realms/${this._kcConfig.realm}/protocol/openid-connect/token`;
  }

  private get _logoutEndpoint() {
    return `${this._kcConfig.baseUrl}/realms/${this._kcConfig.realm}/protocol/openid-connect/logout`;
  }

  private get _adminUsersEndpoint() {
    return `${this._kcConfig.baseUrl}/admin/realms/${this._kcConfig.realm}/users`;
  }

  private get _callbackUrl() {
    return `${this._apiUrl}/auth/callback`;
  }

  /**
   * @description Web PKCE flow
   * */
  async buildLoginUrl(): Promise<string> {
    const state = crypto.randomBytes(16).toString('hex');
    const codeVerifier = crypto.randomBytes(32).toString('base64url');
    const codeChallenge = crypto
      .createHash('sha256')
      .update(codeVerifier)
      .digest('base64url');

    await this._redis.setex(`pkce:${state}`, PKCE_TTL_SECONDS, codeVerifier);

    const params = new URLSearchParams({
      response_type: 'code',
      client_id: this._kcConfig.clientId,
      redirect_uri: this._callbackUrl,
      scope: 'openid profile email',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });

    return `${this._authorizationEndpoint}?${params.toString()}`;
  }

  async handleCallback(code: string, state: string): Promise<TokenResponse> {
    const key = `pkce:${state}`;
    const codeVerifier = await this._redis.getdel(key);

    if (!codeVerifier) {
      throw new KeycloakException(
        'Invalid or expired state',
        HttpStatus.UNAUTHORIZED,
        ERROR_MAP.KC_INVALID_CREDENTIALS,
        'invalid_state',
      );
    }

    return this._requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri: this._callbackUrl,
      code_verifier: codeVerifier,
    });
  }

  async signIn(
    email: SignInDto['email'],
    password: SignInDto['password'],
  ): Promise<AuthResponse> {
    const tokens = await this._requestTokens({
      grant_type: 'password',
      username: email,
      password,
      scope: 'openid profile email',
    });

    const payload = this._parseJwt(tokens.access_token);
    const realmRoles = payload.realm_access?.roles ?? [];
    const role =
      Object.values(Role).find((r) => realmRoles.includes(r)) ?? Role.User;

    const user = await this._userService.findOrCreate(
      payload.sub,
      payload.email ?? email,
      payload.preferred_username ?? email,
      role,
    );

    return { ...tokens, user };
  }

  async register(data: RegisterDto): Promise<AuthResponse> {
    const adminToken = await this._getAdminToken();

    const createRes = await fetch(this._adminUsersEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        username: data.username,
        email: data.email,
        firstName: data.firstName,
        lastName: data.lastName,
        enabled: true,
        emailVerified: true,
        requiredActions: [],
        credentials: [
          { type: 'password', value: data.password, temporary: false },
        ],
      }),
    });

    if (!createRes.ok) {
      if (createRes.status === 409) {
        throw new KeycloakException(
          'Email or username already in use',
          HttpStatus.CONFLICT,
          ERROR_MAP.KC_CONFLICT,
          'user_exists',
        );
      }
      throw new KeycloakException(
        'Failed to create account',
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_MAP.KC_GENERIC_ERROR,
        'create_failed',
      );
    }

    const keycloakId = createRes.headers.get('location')?.split('/').pop();

    if (!keycloakId) {
      throw new KeycloakException(
        'Failed to retrieve Keycloak user ID',
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_MAP.KC_GENERIC_ERROR,
        'missing_location_header',
      );
    }

    // Keycloak 26 applies realm-level defaultRequiredActions after creation.
    // Explicitly clear them so ROPC doesn't fail with "Account is not fully set up".
    const clearRes = await fetch(`${this._adminUsersEndpoint}/${keycloakId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ requiredActions: [] }),
    });

    if (!clearRes.ok) {
      await this._deleteKeycloakUser(keycloakId, adminToken);
      throw new KeycloakException(
        'Failed to clear required actions',
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_MAP.KC_GENERIC_ERROR,
        'clear_required_actions_failed',
      );
    }

    try {
      await this._assignRealmRole(keycloakId, Role.User, adminToken);

      const tokens = await this._requestTokens({
        grant_type: 'password',
        username: data.email,
        password: data.password,
        scope: 'openid profile email',
      });

      const user = await this._userService.createUser({
        keycloakId,
        email: data.email,
        username: data.username,
        role: Role.User,
        age: data.age,
        gender: data.gender,
      });

      return { ...tokens, user };
    } catch (error) {
      await this._deleteKeycloakUser(keycloakId, adminToken);
      throw error;
    }
  }

  async exchangeMobileCode({
    code,
    code_verifier,
    redirect_uri,
  }: MobileExchangeDto): Promise<TokenResponse> {
    return this._requestTokens({
      grant_type: 'authorization_code',
      code,
      redirect_uri,
      code_verifier,
    });
  }

  async refresh(refreshToken: string): Promise<TokenResponse> {
    return this._requestTokens({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
  }

  /**
   * @description Blocklist the access token so it cannot be used after logout
   * In case of an error — skip blocklisting, still revoke refresh token
   * */
  async logout({ refresh_token, access_token }: LogoutDto): Promise<void> {
    if (access_token) {
      try {
        const payload = this._parseJwt(access_token);
        if (payload.jti && payload.exp) {
          const ttl = payload.exp - Math.floor(Date.now() / 1000);
          if (ttl > 0) {
            await this._redis.setex(
              `${TOKEN_BLOCKLIST_PREFIX}${payload.jti}`,
              ttl,
              '1',
            );
          }
        }
      } catch {
        // Skip blocklisting, still revoke refresh token
      }
    }

    const res = await fetch(this._logoutEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this._kcConfig.clientId,
        client_secret: this._kcConfig.clientSecret,
        refresh_token,
      }).toString(),
    });

    if (!res.ok) {
      throw new KeycloakException(
        'Logout failed',
        HttpStatus.UNAUTHORIZED,
        ERROR_MAP.KC_GENERIC_ERROR,
        'logout_failed',
      );
    }
  }

  async getProfile(keycloakId: string): Promise<User> {
    const user = await this._userService.findByKeycloakId(keycloakId);
    if (!user) throw new NotFoundException('User profile not found');
    return user;
  }

  private async _assignRealmRole(
    keycloakId: string,
    role: Role,
    adminToken: string,
  ): Promise<void> {
    const roleRes = await fetch(
      `${this._kcConfig.baseUrl}/admin/realms/${this._kcConfig.realm}/roles/${role}`,
      { headers: { Authorization: `Bearer ${adminToken}` } },
    );

    if (!roleRes.ok) {
      throw new KeycloakException(
        `Role ${role} not found in Keycloak`,
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_MAP.KC_GENERIC_ERROR,
        'role_not_found',
      );
    }

    const roleRepresentation = (await roleRes.json()) as {
      id: string;
      name: string;
    };

    const assignRes = await fetch(
      `${this._kcConfig.baseUrl}/admin/realms/${this._kcConfig.realm}/users/${keycloakId}/role-mappings/realm`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify([roleRepresentation]),
      },
    );

    if (!assignRes.ok) {
      throw new KeycloakException(
        'Failed to assign role to user',
        HttpStatus.INTERNAL_SERVER_ERROR,
        ERROR_MAP.KC_GENERIC_ERROR,
        'role_assignment_failed',
      );
    }
  }

  private async _deleteKeycloakUser(
    keycloakId: string,
    adminToken: string,
  ): Promise<void> {
    await fetch(`${this._adminUsersEndpoint}/${keycloakId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
  }

  private async _getAdminToken(): Promise<string> {
    const cached = await this._redis.get(ADMIN_TOKEN_KEY);
    if (cached) return cached;

    const res = await fetch(this._tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: this._kcConfig.clientId,
        client_secret: this._kcConfig.clientSecret,
      }).toString(),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new KeycloakException(
        `Failed to obtain admin token: ${res.status} — ${body}`,
        HttpStatus.SERVICE_UNAVAILABLE,
        ERROR_MAP.KC_UNAVAILABLE,
        'admin_token_failed',
      );
    }

    const { access_token, expires_in } = (await res.json()) as {
      access_token: string;
      expires_in: number;
    };

    // Cache with 30s buffer so we never serve an about-to-expire token
    await this._redis.setex(ADMIN_TOKEN_KEY, expires_in - 30, access_token);

    return access_token;
  }

  private _parseJwt(token: string): KeycloakJwtPayload {
    try {
      return JSON.parse(
        Buffer.from(token.split('.')[1], 'base64url').toString(),
      ) as KeycloakJwtPayload;
    } catch {
      throw new UnauthorizedException('Malformed token');
    }
  }

  private async _requestTokens(
    params: Record<string, string>,
  ): Promise<TokenResponse> {
    const res = await fetch(this._tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this._kcConfig.clientId,
        client_secret: this._kcConfig.clientSecret,
        ...params,
      }).toString(),
    });

    if (!res.ok) {
      const errorText = await res.text();
      let keycloakError = 'unknown';
      let errorCode =
        ERROR_MAP.KC_GENERIC_ERROR as (typeof ERROR_MAP)[keyof typeof ERROR_MAP];

      try {
        const parsed = JSON.parse(errorText) as { error?: string };
        keycloakError = parsed.error ?? 'unknown';
        if (parsed.error === 'invalid_grant')
          errorCode = ERROR_MAP.KC_INVALID_CREDENTIALS;
        else if (parsed.error === 'account_not_fully_setup')
          errorCode = ERROR_MAP.KC_ACCOUNT_NOT_SETUP;
      } catch {
        /* not JSON */
      }

      throw new KeycloakException(
        `Token exchange failed: ${errorText}`,
        HttpStatus.UNAUTHORIZED,
        errorCode,
        keycloakError,
      );
    }

    return (await res.json()) as TokenResponse;
  }
}
