import { registerAs } from '@nestjs/config';

export const KEYCLOAK_CONFIG_KEY = 'keycloak';

export const keycloakConfig = registerAs(KEYCLOAK_CONFIG_KEY, () => ({
  baseUrl: process.env.KEYCLOAK_BASE_URL as string,
  issuerUrl: process.env.KEYCLOAK_ISSUER_URL as string,
  realm: process.env.KEYCLOAK_REALM as string,
  authClientId: process.env.KEYCLOAK_AUTH_CLIENT_ID as string,
  authClientSecret: process.env.KEYCLOAK_AUTH_CLIENT_SECRET as string,
  adminClientId: process.env.KEYCLOAK_ADMIN_CLIENT_ID as string,
  adminClientSecret: process.env.KEYCLOAK_ADMIN_CLIENT_SECRET as string,
  healthUrl: process.env.KEYCLOAK_HEALTH_URL as string,
  jwtAudience: process.env.JWT_AUDIENCE as string,
}));
