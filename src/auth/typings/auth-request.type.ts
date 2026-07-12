import type { Request } from 'express';

import { CurrentUserContext } from '../interfaces/current-user-context.interface';
import { KeycloakAccessTokenPayload } from '../interfaces/keycloak-token.interface';

export type AuthenticatedRequest = Request & {
  currentUser: CurrentUserContext;
  accessToken: string;
  tokenPayload: KeycloakAccessTokenPayload;
};
