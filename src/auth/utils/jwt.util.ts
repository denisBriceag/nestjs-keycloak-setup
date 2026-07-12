import { HttpStatus } from '@nestjs/common';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { KeycloakAccessTokenPayload } from '../interfaces/keycloak-token.interface';

export function decodeJwtPayload(token: string): KeycloakAccessTokenPayload {
  try {
    const payload = token.split('.')[1];
    return JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as KeycloakAccessTokenPayload;
  } catch {
    throw new AppException(
      ErrorCodes.UNAUTHORIZED,
      'Malformed token.',
      HttpStatus.UNAUTHORIZED,
    );
  }
}
