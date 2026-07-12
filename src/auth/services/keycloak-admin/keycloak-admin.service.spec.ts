import { of, throwError } from 'rxjs';
import { AxiosError, AxiosHeaders } from 'axios';
import { KeycloakAdminService } from './keycloak-admin.service';
import { ErrorCodes } from '../../../common/errors/error-codes';

const keycloakCfg = {
  baseUrl: 'http://localhost:8080',
  realm: 'rentkeeper',
  authClientId: 'rentkeeper-backend-auth',
  authClientSecret: 'auth-secret',
  adminClientId: 'rentkeeper-admin',
  adminClientSecret: 'secret',
  issuerUrl: 'http://localhost:8080/realms/rentkeeper',
  healthUrl: 'http://localhost:9000/health/ready',
  jwtAudience: 'rentkeeper-api',
};

function conflictError(): AxiosError {
  const err = new AxiosError('conflict');
  err.response = {
    status: 409,
    data: {},
    statusText: '',
    headers: new AxiosHeaders(),
    config: { headers: new AxiosHeaders() },
  };
  return err;
}

describe('KeycloakAdminService', () => {
  let http: {
    post: jest.Mock;
    put: jest.Mock;
    get: jest.Mock;
    delete: jest.Mock;
  };
  let redis: { get: jest.Mock; setex: jest.Mock };
  let service: KeycloakAdminService;

  beforeEach(() => {
    http = {
      post: jest.fn(),
      put: jest.fn(),
      get: jest.fn(),
      delete: jest.fn(),
    };
    redis = { get: jest.fn().mockResolvedValue(null), setex: jest.fn() };
    service = new KeycloakAdminService(
      http as never,
      keycloakCfg,
      redis as never,
    );
  });

  it('fetches and caches the admin token', async () => {
    http.post.mockReturnValueOnce(
      of({ data: { access_token: 'admin-token', expires_in: 60 } }),
    );
    await expect(service.getAdminToken()).resolves.toBe('admin-token');
    expect(redis.setex).toHaveBeenCalledWith(
      'auth:kc:admin-token',
      30,
      'admin-token',
    );
  });

  it('returns the cached admin token without an HTTP call', async () => {
    redis.get.mockResolvedValueOnce('cached');
    await expect(service.getAdminToken()).resolves.toBe('cached');
    expect(http.post).not.toHaveBeenCalled();
  });

  it('creates a user and extracts the id from the Location header', async () => {
    redis.get.mockResolvedValue('admin-token');
    http.post.mockReturnValueOnce(
      of({
        headers: {
          location: 'http://kc/admin/realms/rentkeeper/users/abc-123',
        },
        data: '',
      }),
    );
    await expect(
      service.createUser({ email: 'u@example.com', password: 'pw' }),
    ).resolves.toBe('abc-123');
  });

  it('maps 409 to USER_ALREADY_EXISTS', async () => {
    redis.get.mockResolvedValue('admin-token');
    http.post.mockReturnValueOnce(throwError(() => conflictError()));
    await expect(
      service.createUser({ email: 'u@example.com', password: 'pw' }),
    ).rejects.toMatchObject({ code: ErrorCodes.USER_ALREADY_EXISTS });
  });

  it('deleteUser never throws', async () => {
    redis.get.mockResolvedValue('admin-token');
    http.delete.mockReturnValueOnce(throwError(() => new AxiosError('boom')));
    await expect(service.deleteUser('abc')).resolves.toBeUndefined();
  });
});
