import { Controller, Get } from '@nestjs/common';
import { HealthCheck, HealthCheckResult } from '@nestjs/terminus';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import { HealthService } from './health.service';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly _healthService: HealthService) {}

  @Get('live')
  @HealthCheck()
  @ApiOperation({ summary: 'Liveness — process is up' })
  live(): Promise<HealthCheckResult> {
    return this._healthService.live();
  }

  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness — app PostgreSQL, Redis, Keycloak' })
  ready(): Promise<HealthCheckResult> {
    return this._healthService.ready();
  }

  @Get()
  @HealthCheck()
  @ApiOperation({ summary: 'Overall health (same checks as readiness)' })
  check(): Promise<HealthCheckResult> {
    return this._healthService.ready();
  }
}
