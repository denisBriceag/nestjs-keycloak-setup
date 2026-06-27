import { Controller, Get, HttpStatus, Inject, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { Redis } from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS_CLIENT } from '../core/redis/redis.module';

const HEALTH_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      AbortSignal.timeout(HEALTH_TIMEOUT_MS).addEventListener('abort', () =>
        reject(new Error('timeout')),
      ),
    ),
  ]);
}

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(
    @InjectDataSource() private readonly _dataSource: DataSource,
    @Inject(REDIS_CLIENT) private readonly _redis: Redis,
    private readonly _configService: ConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Check service health (DB, Redis, Keycloak)' })
  async check(@Res() res: Response) {
    const keycloakBaseUrl: string = this._configService.get(
      'KEYCLOAK_BASE_URL',
      'http://localhost:8080',
    );

    const [db, redis, keycloak] = await Promise.allSettled([
      withTimeout(this._dataSource.query('SELECT 1')),
      withTimeout(this._redis.ping()),
      withTimeout(fetch(`${keycloakBaseUrl}/health/ready`).then((r) => r.ok)),
    ]);

    const services = {
      database: db.status === 'fulfilled' ? 'up' : 'down',
      redis: redis.status === 'fulfilled' ? 'up' : 'down',
      keycloak:
        keycloak.status === 'fulfilled' && keycloak.value ? 'up' : 'down',
    };

    const healthy = Object.values(services).every((s) => s === 'up');

    return res
      .status(healthy ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
      .json({
        status: healthy ? 'ok' : 'degraded',
        services,
        timestamp: new Date().toISOString(),
      });
  }
}
