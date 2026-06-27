import { registerAs } from '@nestjs/config';

export const KEYCLOAK_CONFIG_KEY = 'keycloak';

function requireEnv(key: string): string {
  const value = process.env[key];

  if (!value) throw new Error(`Missing required environment variable: ${key}`);

  return value;
}

export const keycloakConfig = registerAs(KEYCLOAK_CONFIG_KEY, () => ({
  baseUrl: process.env.KEYCLOAK_BASE_URL ?? 'http://localhost:8080',
  realm: requireEnv('KEYCLOAK_REALM'),
  clientId: requireEnv('KEYCLOAK_CLIENT_ID'),
  clientSecret: requireEnv('KEYCLOAK_CLIENT_SECRET'),
}));
