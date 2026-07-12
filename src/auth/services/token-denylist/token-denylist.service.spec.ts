import { TokenDenylistService } from './token-denylist.service';

function makeToken(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `header.${body}.sig`;
}

const baseAuthCfg = {
  userContextCacheTtlSeconds: 60,
  allowAdminPublicSignup: false,
  signInMaxFailures: 5,
  signInFailureWindowSeconds: 600,
  lockoutSeconds: 600,
  signInMaxPerIpPerMinute: 10,
  signUpMaxPerIpPerMinute: 3,
  signUpMaxPerIpPerHour: 10,
};

function makeService(
  enabled: boolean,
  redis: { setex: jest.Mock; exists: jest.Mock },
) {
  const cfg = { ...baseAuthCfg, denylistEnabled: enabled };
  return new TokenDenylistService(redis as never, cfg);
}

describe('TokenDenylistService', () => {
  let redis: { setex: jest.Mock; exists: jest.Mock };

  beforeEach(() => {
    redis = { setex: jest.fn(), exists: jest.fn().mockResolvedValue(true) };
  });

  it('denylists by jti until token expiry', async () => {
    const service = makeService(true, redis);
    const exp = Math.floor(Date.now() / 1000) + 120;
    await service.denylistAccessToken(makeToken({ jti: 'jti-1', exp }));
    expect(redis.setex).toHaveBeenCalledWith(
      'auth:denylist:access:jti-1',
      expect.any(Number),
      '1',
    );
    const ttl = (redis.setex.mock.calls[0] as [string, number, string])[1];
    expect(ttl).toBeGreaterThan(100);
    expect(ttl).toBeLessThanOrEqual(120);
  });

  it('skips expired tokens', async () => {
    const service = makeService(true, redis);
    const exp = Math.floor(Date.now() / 1000) - 10;
    await service.denylistAccessToken(makeToken({ jti: 'jti-1', exp }));
    expect(redis.setex).not.toHaveBeenCalled();
  });

  it('is a no-op when disabled', async () => {
    const service = makeService(false, redis);
    await service.denylistAccessToken(
      makeToken({ jti: 'jti-1', exp: 9999999999 }),
    );
    expect(redis.setex).not.toHaveBeenCalled();
    await expect(service.isDenylisted('jti-1')).resolves.toBe(false);
  });

  it('reports denylisted tokens when enabled', async () => {
    const service = makeService(true, redis);
    await expect(service.isDenylisted('jti-1')).resolves.toBe(true);
    expect(redis.exists).toHaveBeenCalledWith('auth:denylist:access:jti-1');
  });
});
