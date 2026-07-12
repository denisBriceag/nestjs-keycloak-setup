import { registerAs } from '@nestjs/config';

export const AUTH_CONFIG_KEY = 'auth';

export const authConfig = registerAs(AUTH_CONFIG_KEY, () => ({
  denylistEnabled: process.env.AUTH_ACCESS_TOKEN_DENYLIST_ENABLED !== 'false',
  userContextCacheTtlSeconds: Number(
    process.env.AUTH_USER_CONTEXT_CACHE_TTL_SECONDS ?? 60,
  ),
  allowAdminPublicSignup: process.env.AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP === 'true',
  signInMaxFailures: Number(process.env.AUTH_SIGN_IN_MAX_FAILURES ?? 5),
  signInFailureWindowSeconds: Number(
    process.env.AUTH_SIGN_IN_FAILURE_WINDOW_SECONDS ?? 600,
  ),
  lockoutSeconds: Number(process.env.AUTH_LOCKOUT_SECONDS ?? 600),
  signInMaxPerIpPerMinute: Number(
    process.env.AUTH_SIGN_IN_MAX_PER_IP_PER_MINUTE ?? 10,
  ),
  signUpMaxPerIpPerMinute: Number(
    process.env.AUTH_SIGN_UP_MAX_PER_IP_PER_MINUTE ?? 3,
  ),
  signUpMaxPerIpPerHour: Number(
    process.env.AUTH_SIGN_UP_MAX_PER_IP_PER_HOUR ?? 10,
  ),
}));
