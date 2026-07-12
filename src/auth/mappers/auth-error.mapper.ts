import { HttpStatus } from '@nestjs/common';

import { isAxiosError } from 'axios';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

const UNAVAILABLE = new AppException(
  ErrorCodes.AUTH_SERVICE_UNAVAILABLE,
  'Authentication service is temporarily unavailable. Please try again later.',
  HttpStatus.SERVICE_UNAVAILABLE,
);

/**
 * Maps Keycloak/axios failures to clean application errors.
 * Messages are fixed strings — Keycloak response bodies are never forwarded.
 */
export function mapKeycloakError(error: unknown): AppException {
  if (error instanceof AppException) return error;

  if (!isAxiosError(error) || !error.response) return UNAVAILABLE;

  const status: number = error.response.status;
  const data: unknown = error.response.data;
  const kcError =
    typeof data === 'object' && data !== null
      ? (data as { error?: string }).error
      : undefined;
  const description =
    typeof data === 'object' && data !== null
      ? ((data as { error_description?: string }).error_description ?? '')
      : '';

  if (kcError === 'invalid_grant') {
    if (/disabled|locked/i.test(description)) {
      return new AppException(
        ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED,
        'Too many failed attempts. Try again later.',
        HttpStatus.LOCKED,
      );
    }
    return new AppException(
      ErrorCodes.INVALID_CREDENTIALS,
      'Invalid email or password.',
      HttpStatus.UNAUTHORIZED,
    );
  }

  if (kcError === 'invalid_client' || kcError === 'unauthorized_client') {
    return new AppException(
      ErrorCodes.AUTH_CONFIGURATION_ERROR,
      'Authentication service is temporarily unavailable.',
      HttpStatus.INTERNAL_SERVER_ERROR,
    );
  }

  if (status >= 500) return UNAVAILABLE;

  return new AppException(
    ErrorCodes.INVALID_CREDENTIALS,
    'Invalid email or password.',
    HttpStatus.UNAUTHORIZED,
  );
}

/** For Keycloak ADMIN API failures (user provisioning) — never credential-flavored. */
export function mapKeycloakAdminError(error: unknown): AppException {
  if (error instanceof AppException) return error;

  if (!isAxiosError(error) || !error.response) return UNAVAILABLE;

  const status: number = error.response.status;
  const rawData: unknown = error.response.data;
  const errorMessage =
    typeof rawData === 'object' && rawData !== null
      ? ((rawData as { errorMessage?: string }).errorMessage ?? '')
      : '';

  if (status === 400 && /invalidPassword/i.test(errorMessage)) {
    return new AppException(
      ErrorCodes.VALIDATION_ERROR,
      'Password does not meet the security requirements.',
      HttpStatus.BAD_REQUEST,
    );
  }

  if (status >= 500) return UNAVAILABLE;

  return new AppException(
    ErrorCodes.INTERNAL_SERVER_ERROR,
    'Sign-up failed. Please try again.',
    HttpStatus.INTERNAL_SERVER_ERROR,
  );
}
