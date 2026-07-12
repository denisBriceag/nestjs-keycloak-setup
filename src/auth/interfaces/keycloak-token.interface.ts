export interface KeycloakTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  refresh_expires_in: number;
  token_type: string;
  scope?: string;
}

export interface KeycloakAccessTokenPayload {
  sub: string;
  jti?: string;
  exp?: number;
  email?: string;
  realm_access?: { roles: string[] };
}
