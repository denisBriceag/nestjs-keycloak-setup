import { Injectable, Inject } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import {
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorResult,
  HealthIndicatorService,
  TypeOrmHealthIndicator,
} from '@nestjs/terminus';

import { firstValueFrom } from 'rxjs';

import { RedisService } from '../redis/redis.service';
import { keycloakConfig } from '../config/configs/keycloak.config';

const PROBE_TIMEOUT_MS = 3000;

@Injectable()
export class HealthService {
  private readonly _keycloakHealthUrl: string;
  private readonly _keycloakFallbackUrl: string;

  constructor(
    private readonly _health: HealthCheckService,
    private readonly _db: TypeOrmHealthIndicator,
    private readonly _redis: RedisService,
    private readonly _httpService: HttpService,
    private readonly _healthIndicatorService: HealthIndicatorService,
    @Inject(keycloakConfig.KEY)
    keycloakCfg: ConfigType<typeof keycloakConfig>,
  ) {
    this._keycloakHealthUrl = keycloakCfg.healthUrl;
    this._keycloakFallbackUrl = `${keycloakCfg.issuerUrl}/.well-known/openid-configuration`;
  }

  live(): Promise<HealthCheckResult> {
    return this._health.check([]);
  }

  ready(): Promise<HealthCheckResult> {
    return this._health.check([
      () => this._db.pingCheck('postgresApp', { timeout: PROBE_TIMEOUT_MS }),
      () => this.checkRedis(),
      () => this.checkKeycloak(),
    ]);
  }

  async checkRedis(): Promise<HealthIndicatorResult> {
    const indicator = this._healthIndicatorService.check('redis');

    try {
      await this._redis.ping();
      return indicator.up();
    } catch {
      return indicator.down();
    }
  }

  async checkKeycloak(): Promise<HealthIndicatorResult> {
    const indicator = this._healthIndicatorService.check('keycloak');

    for (const url of [this._keycloakHealthUrl, this._keycloakFallbackUrl]) {
      try {
        await firstValueFrom(
          this._httpService.get(url, { timeout: PROBE_TIMEOUT_MS }),
        );

        return indicator.up();
      } catch {
        // try the next probe
      }
    }

    return indicator.down();
  }
}
