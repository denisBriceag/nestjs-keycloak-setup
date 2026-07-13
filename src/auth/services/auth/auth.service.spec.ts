import { AuthService } from './auth.service';

import { UserRole } from '@modules/users/enums/user-role.enum';
import { UserStatus } from '@modules/users/enums/user-status.enum';
import { SubscriptionPlan } from '@modules/users/enums/subscription-plan.enum';
import { User } from '@modules/users/entities/user.entity';

import { ErrorCodes } from '@common/errors/error-codes';
import { AppException } from '@common/errors/app.exception';

export const dbUser = (overrides: Partial<User> = {}): User => ({
  id: 'u1',
  keycloakSub: 'kc-sub',
  email: 'user@example.com',
  name: 'Anastasia',
  role: UserRole.LANDLORD,
  status: UserStatus.ACTIVE,
  language: 'en',
  defaultCurrency: 'EUR',
  country: null,
  timezone: null,
  subscriptionPlan: SubscriptionPlan.FREE,
  lastLoginAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
  ...overrides,
});

const defaultAuthCfg = {
  denylistEnabled: true,
  userContextCacheTtlSeconds: 60,
  allowAdminPublicSignup: false,
  signInMaxFailures: 5,
  signInFailureWindowSeconds: 600,
  lockoutSeconds: 600,
  signInMaxPerIpPerMinute: 10,
  signUpMaxPerIpPerMinute: 3,
  signUpMaxPerIpPerHour: 10,
};

export function makeMocks(
  authCfgOverrides: Partial<typeof defaultAuthCfg> = {},
) {
  return {
    users: {
      create: jest.fn().mockResolvedValue(dbUser()),
      findByEmail: jest.fn().mockResolvedValue(null),
      findByKeycloakSub: jest.fn().mockResolvedValue(dbUser()),
      updateLastLogin: jest.fn(),
    },
    keycloakUsers: {
      provisionUser: jest.fn().mockResolvedValue('kc-sub'),
      deprovisionUser: jest.fn().mockResolvedValue(undefined),
    },
    keycloakTokens: {
      passwordGrant: jest.fn(),
      refreshGrant: jest.fn(),
      logout: jest.fn().mockResolvedValue(true),
    },
    loginAttempts: {
      assertSignInAllowed: jest.fn(),
      assertSignUpAllowed: jest.fn(),
      recordFailedSignIn: jest.fn(),
      resetSignIn: jest.fn(),
    },
    denylist: { denylistAccessToken: jest.fn() },
    redis: { setex: jest.fn(), del: jest.fn() },
    authCfg: { ...defaultAuthCfg, ...authCfgOverrides },
  };
}

export function makeService(mocks = makeMocks()) {
  const service = new AuthService(
    mocks.users as never,
    mocks.keycloakUsers as never,
    mocks.keycloakTokens as never,
    mocks.loginAttempts as never,
    mocks.denylist as never,
    mocks.redis as never,
    mocks.authCfg,
  );
  return { service, mocks };
}

describe('AuthService.signUp', () => {
  const dto = {
    email: 'user@example.com',
    password: 'StrongPassword123!',
    name: 'Anastasia',
  };

  it('provisions Keycloak then creates the local user with LANDLORD default', async () => {
    const { service, mocks } = makeService();
    const result = await service.signUp(dto, '1.2.3.4');
    expect(mocks.loginAttempts.assertSignUpAllowed).toHaveBeenCalledWith(
      '1.2.3.4',
    );
    expect(mocks.keycloakUsers.provisionUser).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.LANDLORD }),
    );
    expect(mocks.users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        keycloakSub: 'kc-sub',
        role: UserRole.LANDLORD,
      }),
    );
    expect(result.user.email).toBe('user@example.com');
    expect(result).not.toHaveProperty('accessToken');
  });

  it('rejects public ADMIN sign-up', async () => {
    const { service, mocks } = makeService();
    await expect(
      service.signUp({ ...dto, role: UserRole.ADMIN }, '1.2.3.4'),
    ).rejects.toMatchObject({ code: ErrorCodes.ADMIN_SIGNUP_NOT_ALLOWED });
    expect(mocks.keycloakUsers.provisionUser).not.toHaveBeenCalled();
  });

  it('rejects duplicate local emails before touching Keycloak', async () => {
    const { service, mocks } = makeService();
    mocks.users.findByEmail.mockResolvedValueOnce(dbUser());
    await expect(service.signUp(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.USER_ALREADY_EXISTS,
    });
    expect(mocks.keycloakUsers.provisionUser).not.toHaveBeenCalled();
  });

  it('deprovisions the Keycloak user when local creation fails (compensating cleanup)', async () => {
    const { service, mocks } = makeService();
    mocks.users.create.mockRejectedValueOnce(new Error('db down'));
    await expect(service.signUp(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.INTERNAL_SERVER_ERROR,
    });
    expect(mocks.keycloakUsers.deprovisionUser).toHaveBeenCalledWith('kc-sub');
  });

  it('still returns the sanitized 500 when deprovision also fails', async () => {
    const { service, mocks } = makeService();
    mocks.users.create.mockRejectedValueOnce(new Error('db down'));
    mocks.keycloakUsers.deprovisionUser.mockRejectedValueOnce(
      new Error('kc down'),
    );
    await expect(service.signUp(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.INTERNAL_SERVER_ERROR,
    });
  });

  it('allows ADMIN sign-up when the config flag is enabled', async () => {
    const mocks = makeMocks({ allowAdminPublicSignup: true });
    mocks.users.create.mockResolvedValueOnce(dbUser({ role: UserRole.ADMIN }));
    const { service } = makeService(mocks);
    const result = await service.signUp(
      { ...dto, role: UserRole.ADMIN },
      '1.2.3.4',
    );
    expect(mocks.keycloakUsers.provisionUser).toHaveBeenCalledWith(
      expect.objectContaining({ role: UserRole.ADMIN }),
    );
    expect(result.user.role).toBe(UserRole.ADMIN);
  });
});

describe('AuthService.signIn', () => {
  const dto = {
    email: 'user@example.com',
    password: 'StrongPassword123!',
    deviceId: 'device-1',
    deviceName: 'iPhone 15',
  };

  const tokenPayload = { sub: 'kc-sub', jti: 'jti-1' };
  const accessToken = `h.${Buffer.from(JSON.stringify(tokenPayload)).toString('base64url')}.s`;
  const tokens = {
    access_token: accessToken,
    refresh_token: 'refresh',
    expires_in: 300,
    refresh_expires_in: 1800,
    token_type: 'Bearer',
  };

  it('returns tokens + user and resets counters on success', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockResolvedValueOnce(tokens);

    const result = await service.signIn(dto, '1.2.3.4');

    expect(mocks.loginAttempts.assertSignInAllowed).toHaveBeenCalledWith(
      'user@example.com',
      '1.2.3.4',
      'device-1',
    );
    expect(result.accessToken).toBe(accessToken);
    expect(result.expiresIn).toBe(300);
    expect(result.user.id).toBe('u1');
    expect(mocks.users.updateLastLogin).toHaveBeenCalledWith('u1');
    expect(mocks.loginAttempts.resetSignIn).toHaveBeenCalledWith(
      'user@example.com',
    );
    expect(mocks.redis.setex).toHaveBeenCalledWith(
      'auth:session:u1:device-1',
      1800,
      expect.any(String),
    );
  });

  it('records the failure on invalid credentials and rethrows', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockRejectedValueOnce(
      new AppException(
        ErrorCodes.INVALID_CREDENTIALS,
        'Invalid email or password.',
        401,
      ),
    );
    await expect(service.signIn(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.INVALID_CREDENTIALS,
    });
    expect(mocks.loginAttempts.recordFailedSignIn).toHaveBeenCalledWith(
      'user@example.com',
    );
  });

  it('rejects Keycloak-authenticated users missing locally with APP_USER_NOT_FOUND', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockResolvedValueOnce(tokens);
    mocks.users.findByKeycloakSub.mockResolvedValueOnce(null);
    await expect(service.signIn(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.APP_USER_NOT_FOUND,
    });
    expect(mocks.keycloakTokens.logout).toHaveBeenCalledWith('refresh');
  });

  it('rejects non-ACTIVE users with USER_BLOCKED', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockResolvedValueOnce(tokens);
    mocks.users.findByKeycloakSub.mockResolvedValueOnce(
      dbUser({ status: UserStatus.BLOCKED }),
    );
    await expect(service.signIn(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.USER_BLOCKED,
    });
    expect(mocks.users.updateLastLogin).not.toHaveBeenCalled();
    expect(mocks.loginAttempts.resetSignIn).not.toHaveBeenCalled();
    expect(mocks.keycloakTokens.logout).toHaveBeenCalledWith('refresh');
  });

  it('does not write session metadata when no deviceId is provided', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockResolvedValueOnce(tokens);
    const { deviceId: _d, deviceName: _n, ...noDevice } = dto;
    await service.signIn(noDevice, '1.2.3.4');
    expect(mocks.redis.setex).not.toHaveBeenCalled();
  });

  it('does not count non-credential failures against the lockout counter', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.passwordGrant.mockRejectedValueOnce(
      new AppException(ErrorCodes.AUTH_SERVICE_UNAVAILABLE, 'down', 503),
    );
    await expect(service.signIn(dto, '1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.AUTH_SERVICE_UNAVAILABLE,
    });
    expect(mocks.loginAttempts.recordFailedSignIn).not.toHaveBeenCalled();
  });
});

describe('AuthService.logout', () => {
  const currentUser = {
    keycloakSub: 'kc-sub',
    userId: 'u1',
    email: 'user@example.com',
    role: UserRole.LANDLORD,
    keycloakRoles: ['LANDLORD'],
    subscriptionPlan: SubscriptionPlan.FREE,
  };

  it('denylists the access token, revokes the refresh token, clears session + context cache', async () => {
    const { service, mocks } = makeService();
    await expect(
      service.logout(currentUser, 'access-token', {
        refreshToken: 'refresh-token',
        deviceId: 'device-1',
      }),
    ).resolves.toEqual({ success: true });
    expect(mocks.denylist.denylistAccessToken).toHaveBeenCalledWith(
      'access-token',
    );
    expect(mocks.keycloakTokens.logout).toHaveBeenCalledWith('refresh-token');
    expect(mocks.redis.del).toHaveBeenCalledWith(
      'auth:session:u1:device-1',
      'auth:context:kc-sub',
    );
  });

  it('still succeeds when Keycloak rejects the refresh token (idempotent)', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.logout.mockResolvedValueOnce(false);
    await expect(
      service.logout(currentUser, 'access-token', { refreshToken: 'stale' }),
    ).resolves.toEqual({ success: true });
    expect(mocks.denylist.denylistAccessToken).toHaveBeenCalledWith(
      'access-token',
    );
  });

  it('works without a refresh token or device id', async () => {
    const { service, mocks } = makeService();
    await expect(
      service.logout(currentUser, 'access-token', {}),
    ).resolves.toEqual({
      success: true,
    });
    expect(mocks.keycloakTokens.logout).not.toHaveBeenCalled();
    expect(mocks.redis.del).toHaveBeenCalledWith('auth:context:kc-sub');
  });
});

describe('AuthService.refresh', () => {
  const tokenPayload = { sub: 'kc-sub', jti: 'jti-refresh' };
  const accessToken = `h.${Buffer.from(JSON.stringify(tokenPayload)).toString('base64url')}.s`;
  const refreshTokens = {
    access_token: accessToken,
    refresh_token: 'new-refresh',
    expires_in: 300,
    refresh_expires_in: 1800,
    token_type: 'Bearer',
  };
  const dto = { refreshToken: 'old-refresh' };

  it('returns camelCase tokens + user on success', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.refreshGrant.mockResolvedValueOnce(refreshTokens);

    const result = await service.refresh(dto);

    expect(mocks.keycloakTokens.refreshGrant).toHaveBeenCalledWith(
      'old-refresh',
    );
    expect(result.accessToken).toBe(accessToken);
    expect(result.refreshToken).toBe('new-refresh');
    expect(result.expiresIn).toBe(300);
    expect(result.refreshExpiresIn).toBe(1800);
    expect(result.tokenType).toBe('Bearer');
    expect(result.user.id).toBe('u1');
  });

  it('does NOT call updateLastLogin, resetSignIn, or redis.setex (refresh is not a login)', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.refreshGrant.mockResolvedValueOnce(refreshTokens);

    await service.refresh(dto);

    expect(mocks.users.updateLastLogin).not.toHaveBeenCalled();
    expect(mocks.loginAttempts.resetSignIn).not.toHaveBeenCalled();
    expect(mocks.redis.setex).not.toHaveBeenCalled();
  });

  it('revokes and throws APP_USER_NOT_FOUND when the local user is missing', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.refreshGrant.mockResolvedValueOnce(refreshTokens);
    mocks.users.findByKeycloakSub.mockResolvedValueOnce(null);

    await expect(service.refresh(dto)).rejects.toMatchObject({
      code: ErrorCodes.APP_USER_NOT_FOUND,
      message: 'This account is not active in RentKeeper.',
    });
    expect(mocks.keycloakTokens.logout).toHaveBeenCalledWith('new-refresh');
  });

  it('revokes and throws USER_BLOCKED when the user is not ACTIVE', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.refreshGrant.mockResolvedValueOnce(refreshTokens);
    mocks.users.findByKeycloakSub.mockResolvedValueOnce(
      dbUser({ status: UserStatus.BLOCKED }),
    );

    await expect(service.refresh(dto)).rejects.toMatchObject({
      code: ErrorCodes.USER_BLOCKED,
      message: 'This account is not active.',
    });
    expect(mocks.keycloakTokens.logout).toHaveBeenCalledWith('new-refresh');
  });

  it('propagates the UNAUTHORIZED error from refreshGrant on invalid refresh token', async () => {
    const { service, mocks } = makeService();
    mocks.keycloakTokens.refreshGrant.mockRejectedValueOnce(
      new AppException(
        ErrorCodes.UNAUTHORIZED,
        'Invalid or expired refresh token.',
        401,
      ),
    );

    await expect(service.refresh(dto)).rejects.toMatchObject({
      code: ErrorCodes.UNAUTHORIZED,
    });
    expect(mocks.keycloakTokens.logout).not.toHaveBeenCalled();
  });
});
