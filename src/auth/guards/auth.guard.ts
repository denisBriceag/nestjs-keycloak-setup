import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import * as jwt from 'jsonwebtoken';
import { JwksClient } from 'jwks-rsa';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { UsersService } from '@modules/users/services/users.service';
import { UserStatus } from '@modules/users/enums/user-status.enum';

import { RedisService } from '@core/redis/redis.service';
import { keycloakConfig } from '@core/config/configs/keycloak.config';
import { authConfig } from '@core/config/configs/auth.config';

import { TokenDenylistService } from '../services/token-denylist/token-denylist.service';
import { CurrentUserContext } from '../interfaces/current-user-context.interface';
import { KeycloakAccessTokenPayload } from '../interfaces/keycloak-token.interface';
import { AuthenticatedRequest } from '../typings/auth-request.type';

const CONTEXT_CACHE_PREFIX = 'auth:context:';

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly _jwks: JwksClient;
  private readonly _issuer: string;
  private readonly _audience: string;
  private readonly _contextCacheTtlSeconds: number;

  constructor(
    @Inject(keycloakConfig.KEY)
    keycloakCfg: ConfigType<typeof keycloakConfig>,
    @Inject(authConfig.KEY)
    authCfg: ConfigType<typeof authConfig>,
    private readonly _denylist: TokenDenylistService,
    private readonly _usersService: UsersService,
    private readonly _redis: RedisService,
  ) {
    this._jwks = new JwksClient({
      jwksUri: `${keycloakCfg.baseUrl}/realms/${keycloakCfg.realm}/protocol/openid-connect/certs`,
      cache: true,
      rateLimit: true,
      jwksRequestsPerMinute: 10,
    });
    this._issuer = keycloakCfg.issuerUrl;
    this._audience = keycloakCfg.jwtAudience;
    this._contextCacheTtlSeconds = authCfg.userContextCacheTtlSeconds;
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        'Missing access token.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const token = header.slice('Bearer '.length);
    let payload: KeycloakAccessTokenPayload;

    try {
      payload = await this._verifyToken(token);
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError) {
        /**
         * Covers TokenExpiredError and NotBeforeError subclasses too.
         * */
        throw new AppException(
          ErrorCodes.UNAUTHORIZED,
          'Invalid or expired access token.',
          HttpStatus.UNAUTHORIZED,
        );
      }

      /**
       * JWKS fetch / infrastructure failure — not the client's fault.
       * */
      throw new AppException(
        ErrorCodes.AUTH_SERVICE_UNAVAILABLE,
        'Authentication service is temporarily unavailable. Please try again later.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    if (await this._denylist.isDenylisted(payload.jti)) {
      throw new AppException(
        ErrorCodes.TOKEN_REVOKED,
        'Token has been revoked.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    request.currentUser = await this._resolveUserContext(payload);
    request.accessToken = token;
    request.tokenPayload = payload;

    return true;
  }

  private _verifyToken(token: string): Promise<KeycloakAccessTokenPayload> {
    return new Promise((resolve, reject) => {
      let jwksError: Error | undefined;
      jwt.verify(
        token,
        (header, callback) => {
          this._jwks
            .getSigningKey(header.kid)
            .then((key) => callback(null, key.getPublicKey()))
            .catch((err: Error) => {
              jwksError = err;
              callback(err);
            });
        },
        {
          algorithms: ['RS256'],
          issuer: this._issuer,
          audience: this._audience,
        },
        (err, decoded) =>
          err
            ? reject(jwksError ?? err)
            : resolve(decoded as KeycloakAccessTokenPayload),
      );
    });
  }

  private async _resolveUserContext(
    payload: KeycloakAccessTokenPayload,
  ): Promise<CurrentUserContext> {
    const cacheKey = `${CONTEXT_CACHE_PREFIX}${payload.sub}`;

    if (this._contextCacheTtlSeconds > 0) {
      const cached = await this._redis.get(cacheKey);

      if (cached) return JSON.parse(cached) as CurrentUserContext;
    }

    const user = await this._usersService.findByKeycloakSub(payload.sub);

    if (!user) {
      throw new AppException(
        ErrorCodes.APP_USER_NOT_FOUND,
        'This account is not active in RentKeeper.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new AppException(
        ErrorCodes.USER_BLOCKED,
        'This account is not active.',
        HttpStatus.FORBIDDEN,
      );
    }

    const currentUser: CurrentUserContext = {
      keycloakSub: user.keycloakSub,
      userId: user.id,
      email: user.email,
      name: user.name ?? undefined,
      role: user.role,
      keycloakRoles: payload.realm_access?.roles ?? [],
      subscriptionPlan: user.subscriptionPlan,
    };

    if (this._contextCacheTtlSeconds > 0) {
      await this._redis.setex(
        cacheKey,
        this._contextCacheTtlSeconds,
        JSON.stringify(currentUser),
      );
    }

    return currentUser;
  }
}
