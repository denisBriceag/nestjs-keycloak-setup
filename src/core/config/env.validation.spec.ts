import { validateEnv } from './env.validation';

const validEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  DATABASE_URL: 'postgresql://app_user:app_password@localhost:5433/rentkeeper',
  REDIS_HOST: 'localhost',
  REDIS_PORT: '6379',
  KEYCLOAK_BASE_URL: 'http://localhost:8080',
  KEYCLOAK_ISSUER_URL: 'http://localhost:8080/realms/rentkeeper',
  KEYCLOAK_REALM: 'rentkeeper',
  KEYCLOAK_AUTH_CLIENT_ID: 'rentkeeper-backend-auth',
  KEYCLOAK_AUTH_CLIENT_SECRET: 's1',
  KEYCLOAK_ADMIN_CLIENT_ID: 'rentkeeper-admin',
  KEYCLOAK_ADMIN_CLIENT_SECRET: 's2',
  KEYCLOAK_HEALTH_URL: 'http://localhost:9000/health/ready',
  JWT_AUDIENCE: 'rentkeeper-api',
};

describe('validateEnv', () => {
  it('accepts a valid config and coerces types', () => {
    const env = validateEnv(validEnv);
    expect(env.PORT).toBe(3000);
    expect(env.REDIS_PORT).toBe(6379);
    expect(env.AUTH_ACCESS_TOKEN_DENYLIST_ENABLED).toBe(true);
    expect(env.AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP).toBe(false);
    expect(env.AUTH_SIGN_IN_MAX_FAILURES).toBe(5);
  });

  it('coerces boolean strings', () => {
    const env = validateEnv({
      ...validEnv,
      AUTH_ACCESS_TOKEN_DENYLIST_ENABLED: 'false',
      AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP: 'true',
    });
    expect(env.AUTH_ACCESS_TOKEN_DENYLIST_ENABLED).toBe(false);
    expect(env.AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP).toBe(true);
  });

  it('throws when a required variable is missing', () => {
    const { DATABASE_URL: _omitted, ...rest } = validEnv;
    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('throws on a non-numeric port', () => {
    expect(() => validateEnv({ ...validEnv, PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an out-of-range REDIS_PORT', () => {
    expect(() => validateEnv({ ...validEnv, REDIS_PORT: '99999' })).toThrow(
      /REDIS_PORT/,
    );
  });

  it('TRUST_PROXY defaults false and coerces "true" to true', () => {
    const defaults = validateEnv(validEnv);
    expect(defaults.TRUST_PROXY).toBe(false);
    const withProxy = validateEnv({ ...validEnv, TRUST_PROXY: 'true' });
    expect(withProxy.TRUST_PROXY).toBe(true);
  });
});
