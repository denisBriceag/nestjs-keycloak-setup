jest.mock('jwks-rsa', () => ({
  JwksClient: jest
    .fn()
    .mockImplementation(() => ({ getSigningKey: jest.fn() })),
}));

import * as jwt from 'jsonwebtoken';

import { ExecutionContext } from '@nestjs/common';

import { UserRole } from '@modules/users/enums/user-role.enum';
import { UserStatus } from '@modules/users/enums/user-status.enum';
import { SubscriptionPlan } from '@modules/users/enums/subscription-plan.enum';

import { ErrorCodes } from '@common/errors/error-codes';

import { AuthGuard } from './auth.guard';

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

const authCfgNoCache = {
  denylistEnabled: true,
  userContextCacheTtlSeconds: 0, // cache disabled in unit tests
  allowAdminPublicSignup: false,
  signInMaxFailures: 5,
  signInFailureWindowSeconds: 600,
  lockoutSeconds: 600,
  signInMaxPerIpPerMinute: 10,
  signUpMaxPerIpPerMinute: 3,
  signUpMaxPerIpPerHour: 10,
};

const authCfgWithCache = { ...authCfgNoCache, userContextCacheTtlSeconds: 60 };

const payload = {
  sub: 'kc-sub',
  jti: 'jti-1',
  realm_access: { roles: ['LANDLORD'] },
};

const activeUser = {
  id: 'u1',
  keycloakSub: 'kc-sub',
  email: 'user@example.com',
  name: 'Anastasia',
  role: UserRole.LANDLORD,
  status: UserStatus.ACTIVE,
  subscriptionPlan: SubscriptionPlan.FREE,
};

function contextFor(request: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

describe('AuthGuard', () => {
  let denylist: { isDenylisted: jest.Mock };
  let users: { findByKeycloakSub: jest.Mock };
  let redis: { get: jest.Mock; setex: jest.Mock };
  let guard: AuthGuard;

  beforeEach(() => {
    denylist = { isDenylisted: jest.fn().mockResolvedValue(false) };
    users = { findByKeycloakSub: jest.fn().mockResolvedValue(activeUser) };
    redis = { get: jest.fn().mockResolvedValue(null), setex: jest.fn() };
    guard = new AuthGuard(
      keycloakCfg,
      authCfgNoCache,
      denylist as never,
      users as never,
      redis as never,
    );
    jest
      .spyOn(guard as never, '_verifyToken' as never)
      .mockResolvedValue(payload as never);
  });

  it('rejects requests without a bearer token', async () => {
    await expect(
      guard.canActivate(contextFor({ headers: {} })),
    ).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
  });

  it('rejects denylisted tokens', async () => {
    denylist.isDenylisted.mockResolvedValueOnce(true);
    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer t' } })),
    ).rejects.toMatchObject({ code: ErrorCodes.TOKEN_REVOKED });
  });

  it('rejects tokens whose local user is missing', async () => {
    users.findByKeycloakSub.mockResolvedValueOnce(null);
    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer t' } })),
    ).rejects.toMatchObject({ code: ErrorCodes.APP_USER_NOT_FOUND });
  });

  it('rejects blocked users', async () => {
    users.findByKeycloakSub.mockResolvedValueOnce({
      ...activeUser,
      status: UserStatus.BLOCKED,
    });
    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer t' } })),
    ).rejects.toMatchObject({ code: ErrorCodes.USER_BLOCKED });
  });

  it('attaches currentUser, accessToken and tokenPayload on success', async () => {
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer t' },
    };
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(request.currentUser).toMatchObject({
      keycloakSub: 'kc-sub',
      userId: 'u1',
      role: UserRole.LANDLORD,
      keycloakRoles: ['LANDLORD'],
    });
    expect(request.accessToken).toBe('t');
    expect(request.tokenPayload).toEqual(payload);
  });

  it('maps a JsonWebTokenError (e.g. TokenExpiredError) to 401 UNAUTHORIZED', async () => {
    jest
      .spyOn(guard as never, '_verifyToken' as never)
      .mockRejectedValue(
        new jwt.TokenExpiredError('jwt expired', new Date()) as never,
      );
    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer t' } })),
    ).rejects.toMatchObject({ code: ErrorCodes.UNAUTHORIZED });
  });

  it('maps a JWKS infrastructure failure to 503 AUTH_SERVICE_UNAVAILABLE', async () => {
    jest
      .spyOn(guard as never, '_verifyToken' as never)
      .mockRejectedValue(new Error('getaddrinfo ENOTFOUND keycloak') as never);
    await expect(
      guard.canActivate(contextFor({ headers: { authorization: 'Bearer t' } })),
    ).rejects.toMatchObject({
      code: ErrorCodes.AUTH_SERVICE_UNAVAILABLE,
    });
  });
});

describe('AuthGuard context cache (TTL > 0)', () => {
  let denylist: { isDenylisted: jest.Mock };
  let users: { findByKeycloakSub: jest.Mock };
  let redis: { get: jest.Mock; setex: jest.Mock };
  let guard: AuthGuard;

  beforeEach(() => {
    denylist = { isDenylisted: jest.fn().mockResolvedValue(false) };
    users = { findByKeycloakSub: jest.fn().mockResolvedValue(activeUser) };
    redis = { get: jest.fn().mockResolvedValue(null), setex: jest.fn() };
    guard = new AuthGuard(
      keycloakCfg,
      authCfgWithCache,
      denylist as never,
      users as never,
      redis as never,
    );
    jest
      .spyOn(guard as never, '_verifyToken' as never)
      .mockResolvedValue(payload as never);
  });

  it('serves a cached context without hitting the database', async () => {
    const cached = {
      keycloakSub: 'kc-sub',
      userId: 'u1',
      email: 'user@example.com',
      role: UserRole.LANDLORD,
      keycloakRoles: ['LANDLORD'],
      subscriptionPlan: SubscriptionPlan.FREE,
    };
    redis.get.mockResolvedValueOnce(JSON.stringify(cached));
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer t' },
    };
    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(users.findByKeycloakSub).not.toHaveBeenCalled();
    expect(request.currentUser).toMatchObject({ userId: 'u1' });
  });

  it('populates the cache on a miss', async () => {
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer t' },
    };
    await guard.canActivate(contextFor(request));
    expect(redis.setex).toHaveBeenCalledWith(
      'auth:context:kc-sub',
      60,
      expect.any(String),
    );
  });

  it('never caches a blocked user', async () => {
    users.findByKeycloakSub.mockResolvedValueOnce({
      ...activeUser,
      status: UserStatus.BLOCKED,
    });
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer t' },
    };
    await expect(guard.canActivate(contextFor(request))).rejects.toMatchObject({
      code: ErrorCodes.USER_BLOCKED,
    });
    expect(redis.setex).not.toHaveBeenCalled();
  });
});
