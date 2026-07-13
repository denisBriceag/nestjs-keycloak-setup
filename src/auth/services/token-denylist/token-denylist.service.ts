import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import { RedisService } from '@core/redis/redis.service';
import { authConfig } from '@core/config/configs/auth.config';

import { decodeJwtPayload } from '../../utils/jwt.util';

const DENYLIST_PREFIX = 'auth:denylist:access:';

@Injectable()
export class TokenDenylistService {
  private readonly _enabled: boolean;

  constructor(
    private readonly _redis: RedisService,
    @Inject(authConfig.KEY)
    config: ConfigType<typeof authConfig>,
  ) {
    this._enabled = config.denylistEnabled;
  }

  /** Denylists a verified access token by jti until its natural expiry. */
  async denylistAccessToken(token: string): Promise<void> {
    if (!this._enabled) return;
    const payload = decodeJwtPayload(token);

    if (!payload.jti || !payload.exp) return;

    const ttlSeconds = payload.exp - Math.floor(Date.now() / 1000);

    if (ttlSeconds <= 0) return;

    await this._redis.setex(
      `${DENYLIST_PREFIX}${payload.jti}`,
      ttlSeconds,
      '1',
    );
  }

  async isDenylisted(jti: string | undefined): Promise<boolean> {
    if (!this._enabled || !jti) return false;

    return this._redis.exists(`${DENYLIST_PREFIX}${jti}`);
  }
}
