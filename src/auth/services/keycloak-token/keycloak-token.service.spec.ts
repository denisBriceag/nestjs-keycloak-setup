import { of, throwError } from 'rxjs';
import { AxiosError } from 'axios';
import { KeycloakTokenService } from './keycloak-token.service';
import { AppException } from '../../../common/errors/app.exception';

const keycloakCfg = {
  baseUrl: 'http://localhost:8080',
  realm: 'rentkeeper',
  authClientId: 'rentkeeper-backend-auth',
  authClientSecret: 'secret',
  issuerUrl: 'http://localhost:8080/realms/rentkeeper',
  adminClientId: 'rentkeeper-admin',
  adminClientSecret: 'admin-secret',
  healthUrl: 'http://localhost:9000/health/ready',
  jwtAudience: 'rentkeeper-api',
};

describe('KeycloakTokenService', () => {
  let http: { post: jest.Mock };
  let service: KeycloakTokenService;

  beforeEach(() => {
    http = { post: jest.fn() };
    service = new KeycloakTokenService(http as never, keycloakCfg);
  });

  it('posts a urlencoded password grant and returns the token response', async () => {
    const tokens = { access_token: 'a', refresh_token: 'r', expires_in: 300 };
    http.post.mockReturnValueOnce(of({ data: tokens }));

    await expect(
      service.passwordGrant('user@example.com', 'pw'),
    ).resolves.toEqual(tokens);

    const [url, body, opts] = http.post.mock.calls[0] as [
      string,
      string,
      { headers: Record<string, string> },
    ];
    expect(url).toBe(
      'http://localhost:8080/realms/rentkeeper/protocol/openid-connect/token',
    );
    expect(body).toContain('grant_type=password');
    expect(body).toContain('username=user%40example.com');
    expect(body).toContain('scope=openid');
    expect(opts.headers['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
  });

  it('maps grant failures through the error mapper', async () => {
    http.post.mockReturnValueOnce(throwError(() => new AxiosError('boom')));
    await expect(service.passwordGrant('u', 'p')).rejects.toBeInstanceOf(
      AppException,
    );
  });

  it('logout swallows errors and reports success=false', async () => {
    http.post.mockReturnValueOnce(throwError(() => new AxiosError('boom')));
    await expect(service.logout('rt')).resolves.toBe(false);
  });
});
