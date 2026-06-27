import {
  HttpStatus,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { passportJwtSecret } from 'jwks-rsa';

import { keycloakConfig } from '../../core/configs/keycloak.config';
import { REDIS_CLIENT } from '../../core/redis/redis.module';
import { KeycloakJwtPayload } from '../models/keycloak-jwt-payload.model';
import { KeycloakException } from '../../core/exceptions/keycloak.exception';
import { ERROR_MAP } from '../../core/constants/error-map';

export interface AuthenticatedUser {
  sub: string;
  email?: string;
  username?: string;
  realmRoles: string[];
  clientRoles: string[];
}

const TOKEN_BLOCKLIST_PREFIX = 'token:blocklist:';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(keycloakConfig.KEY)
    private readonly _kcConfig: ConfigType<typeof keycloakConfig>,
    @Inject(REDIS_CLIENT) private readonly _redis: Redis,
  ) {
    super({
      secretOrKeyProvider: passportJwtSecret({
        cache: true,
        rateLimit: true,
        jwksRequestsPerMinute: 5,
        jwksUri: `${_kcConfig.baseUrl}/realms/${_kcConfig.realm}/protocol/openid-connect/certs`,
      }),
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      issuer: `${_kcConfig.baseUrl}/realms/${_kcConfig.realm}`,
      algorithms: ['RS256'],
    });
  }

  async validate(payload: KeycloakJwtPayload): Promise<AuthenticatedUser> {
    if (payload.jti) {
      try {
        const blocked = await this._redis.exists(
          `${TOKEN_BLOCKLIST_PREFIX}${payload.jti}`,
        );
        if (blocked) throw new UnauthorizedException('Token has been revoked');
      } catch (error) {
        if (error instanceof UnauthorizedException) throw error;
        throw new KeycloakException(
          'Auth service temporarily unavailable',
          HttpStatus.SERVICE_UNAVAILABLE,
          ERROR_MAP.KC_UNAVAILABLE,
          'redis_unavailable',
        );
      }
    }

    return {
      sub: payload.sub,
      email: payload.email,
      username: payload.preferred_username,
      realmRoles: payload.realm_access?.roles ?? [],
      clientRoles:
        payload.resource_access?.[this._kcConfig.clientId]?.roles ?? [],
    };
  }
}
