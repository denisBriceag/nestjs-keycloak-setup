import { LoginAttemptService } from './login-attempt.service';
import { ErrorCodes } from '../../../common/errors/error-codes';

const authCfg = {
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

describe('LoginAttemptService', () => {
  let redis: {
    exists: jest.Mock;
    incrWithWindow: jest.Mock;
    setex: jest.Mock;
    del: jest.Mock;
  };
  let service: LoginAttemptService;

  beforeEach(() => {
    redis = {
      exists: jest.fn().mockResolvedValue(false),
      incrWithWindow: jest.fn().mockResolvedValue(1),
      setex: jest.fn(),
      del: jest.fn(),
    };
    service = new LoginAttemptService(redis as never, authCfg);
  });

  it('allows sign-in when nothing is locked', async () => {
    await expect(
      service.assertSignInAllowed('a@b.c', '1.2.3.4'),
    ).resolves.toBeUndefined();
  });

  it('rejects with 423 when the email is locked out', async () => {
    redis.exists.mockImplementation((key: string) =>
      Promise.resolve(key === 'auth:lockout:email:a@b.c'),
    );
    await expect(
      service.assertSignInAllowed('a@b.c', '1.2.3.4'),
    ).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED,
    });
  });

  it('locks the IP after too many attempts per minute', async () => {
    redis.incrWithWindow.mockResolvedValueOnce(11);
    await expect(
      service.assertSignInAllowed('a@b.c', '1.2.3.4'),
    ).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED,
    });
    expect(redis.setex).toHaveBeenCalledWith(
      'auth:lockout:ip:1.2.3.4',
      600,
      '1',
    );
  });

  it('locks the email after the 5th failed sign-in', async () => {
    redis.incrWithWindow.mockResolvedValueOnce(5);
    await service.recordFailedSignIn('a@b.c');
    expect(redis.setex).toHaveBeenCalledWith(
      'auth:lockout:email:a@b.c',
      600,
      '1',
    );
  });

  it('reset clears counters and lockout', async () => {
    await service.resetSignIn('a@b.c');
    expect(redis.del).toHaveBeenCalledWith(
      'auth:sign-in:email:a@b.c',
      'auth:lockout:email:a@b.c',
    );
  });

  it('rejects sign-up floods with 429', async () => {
    redis.incrWithWindow.mockResolvedValueOnce(4); // minute counter over limit 3
    await expect(service.assertSignUpAllowed('1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.TOO_MANY_REQUESTS,
    });
  });

  it('rejects with 423 when the IP is locked out and short-circuits counters', async () => {
    redis.exists.mockImplementation((key: string) =>
      Promise.resolve(key === 'auth:lockout:ip:1.2.3.4'),
    );
    await expect(
      service.assertSignInAllowed('a@b.c', '1.2.3.4'),
    ).rejects.toMatchObject({
      code: ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED,
    });
    expect(redis.incrWithWindow).not.toHaveBeenCalled();
  });

  it('rejects a device flood with 429', async () => {
    redis.incrWithWindow.mockImplementation((key: string) =>
      Promise.resolve(key.startsWith('auth:sign-in:device:') ? 21 : 1),
    );
    await expect(
      service.assertSignInAllowed('a@b.c', '1.2.3.4', 'device-1'),
    ).rejects.toMatchObject({ code: ErrorCodes.TOO_MANY_REQUESTS });
    expect(redis.incrWithWindow).toHaveBeenCalledWith(
      'auth:sign-in:device:device-1',
      600,
    );
  });

  it('rejects sign-up floods on the hourly window with 429', async () => {
    redis.incrWithWindow.mockImplementation((key: string) =>
      Promise.resolve(key.endsWith(':hour') ? 11 : 1),
    );
    await expect(service.assertSignUpAllowed('1.2.3.4')).rejects.toMatchObject({
      code: ErrorCodes.TOO_MANY_REQUESTS,
    });
    expect(redis.incrWithWindow).toHaveBeenCalledWith(
      'auth:sign-up:ip:1.2.3.4:hour',
      3600,
    );
  });
});
