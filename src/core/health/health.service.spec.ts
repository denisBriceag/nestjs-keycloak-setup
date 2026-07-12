import { of, throwError } from 'rxjs';
import { HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { HealthService } from './health.service';

const keycloakCfg = {
  baseUrl: 'http://localhost:8080',
  realm: 'rentkeeper',
  issuerUrl: 'http://localhost:8080/realms/rentkeeper',
  authClientId: 'rentkeeper-backend-auth',
  authClientSecret: 'secret',
  adminClientId: 'rentkeeper-admin',
  adminClientSecret: 'admin-secret',
  healthUrl: 'http://localhost:9000/health/ready',
  jwtAudience: 'rentkeeper-api',
};

const mockHealthIndicatorService = {
  check: (key: string) => ({
    up: () => ({ [key]: { status: 'up' } }),
    down: () => ({ [key]: { status: 'down' } }),
  }),
};

describe('HealthService keycloak indicator', () => {
  let http: { get: jest.Mock };
  let service: HealthService;

  beforeEach(() => {
    http = { get: jest.fn() };
    service = new HealthService(
      { check: jest.fn() } as unknown as HealthCheckService,
      {} as TypeOrmHealthIndicator,
      { ping: jest.fn() } as never,
      http as never,
      mockHealthIndicatorService as never,
      keycloakCfg,
    );
  });

  it('reports up via the management health endpoint', async () => {
    http.get.mockReturnValueOnce(of({ status: 200 }));
    await expect(service.checkKeycloak()).resolves.toEqual({
      keycloak: { status: 'up' },
    });
    expect(http.get).toHaveBeenCalledWith(
      'http://localhost:9000/health/ready',
      {
        timeout: 3000,
      },
    );
  });

  it('falls back to the OIDC discovery document', async () => {
    http.get
      .mockReturnValueOnce(throwError(() => new Error('mgmt down')))
      .mockReturnValueOnce(of({ status: 200 }));
    await expect(service.checkKeycloak()).resolves.toEqual({
      keycloak: { status: 'up' },
    });
    expect(http.get).toHaveBeenLastCalledWith(
      'http://localhost:8080/realms/rentkeeper/.well-known/openid-configuration',
      { timeout: 3000 },
    );
  });

  it('returns a down indicator result when both probes fail', async () => {
    http.get
      .mockReturnValueOnce(throwError(() => new Error('down')))
      .mockReturnValueOnce(throwError(() => new Error('down')));
    const result = await service.checkKeycloak();
    expect(result).toEqual({ keycloak: { status: 'down' } });
  });
});
