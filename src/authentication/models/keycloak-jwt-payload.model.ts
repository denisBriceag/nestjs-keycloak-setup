export interface KeycloakJwtPayload {
  sub: string;
  jti?: string;
  email?: string;
  preferred_username?: string;
  realm_access?: { roles: string[] };
  resource_access?: Record<string, { roles: string[] }>;
  iat: number;
  exp: number;
}
