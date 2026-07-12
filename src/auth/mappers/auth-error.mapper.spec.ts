import { AxiosError, AxiosHeaders } from 'axios';

import { ErrorCodes } from '@common/errors/error-codes';

import { mapKeycloakError, mapKeycloakAdminError } from './auth-error.mapper';

function axiosError(status: number | undefined, data?: unknown): AxiosError {
  const err = new AxiosError('request failed');
  if (status !== undefined) {
    err.response = {
      status,
      data,
      statusText: '',
      headers: new AxiosHeaders(),
      config: { headers: new AxiosHeaders() },
    };
  }
  return err;
}

describe('mapKeycloakError', () => {
  it('maps invalid_grant to 401 INVALID_CREDENTIALS', () => {
    const mapped = mapKeycloakError(
      axiosError(401, {
        error: 'invalid_grant',
        error_description: 'Invalid user credentials',
      }),
    );
    expect(mapped.getStatus()).toBe(401);
    expect(mapped.code).toBe(ErrorCodes.INVALID_CREDENTIALS);
    expect(mapped.message).toBe('Invalid email or password.');
  });

  it('maps brute-force disabled accounts to 423 ACCOUNT_TEMPORARILY_LOCKED', () => {
    const mapped = mapKeycloakError(
      axiosError(400, {
        error: 'invalid_grant',
        error_description: 'Account temporarily disabled',
      }),
    );
    expect(mapped.getStatus()).toBe(423);
    expect(mapped.code).toBe(ErrorCodes.ACCOUNT_TEMPORARILY_LOCKED);
  });

  it('maps client misconfiguration to 500 AUTH_CONFIGURATION_ERROR', () => {
    const mapped = mapKeycloakError(
      axiosError(401, { error: 'invalid_client' }),
    );
    expect(mapped.getStatus()).toBe(500);
    expect(mapped.code).toBe(ErrorCodes.AUTH_CONFIGURATION_ERROR);
  });

  it('maps unauthorized_client to 500 AUTH_CONFIGURATION_ERROR', () => {
    const mapped = mapKeycloakError(
      axiosError(401, { error: 'unauthorized_client' }),
    );
    expect(mapped.getStatus()).toBe(500);
    expect(mapped.code).toBe(ErrorCodes.AUTH_CONFIGURATION_ERROR);
  });

  it('maps network failures and 5xx to 503 AUTH_SERVICE_UNAVAILABLE', () => {
    expect(mapKeycloakError(axiosError(undefined)).getStatus()).toBe(503);
    const mapped = mapKeycloakError(axiosError(502));
    expect(mapped.code).toBe(ErrorCodes.AUTH_SERVICE_UNAVAILABLE);
  });

  it('never leaks Keycloak response bodies into messages', () => {
    const mapped = mapKeycloakError(
      axiosError(400, {
        error: 'invalid_grant',
        error_description: 'internal detail xyz',
      }),
    );
    expect(mapped.message).not.toContain('xyz');
  });
});

describe('mapKeycloakAdminError', () => {
  it('maps 400 with invalidPassword errorMessage to 400 VALIDATION_ERROR', () => {
    const mapped = mapKeycloakAdminError(
      axiosError(400, {
        errorMessage: 'invalidPasswordNotUsernameMessage',
      }),
    );
    expect(mapped.getStatus()).toBe(400);
    expect(mapped.code).toBe(ErrorCodes.VALIDATION_ERROR);
    expect(mapped.message).toBe(
      'Password does not meet the security requirements.',
    );
  });

  it('maps 404 to 500 INTERNAL_SERVER_ERROR without credential wording', () => {
    const mapped = mapKeycloakAdminError(axiosError(404));
    expect(mapped.getStatus()).toBe(500);
    expect(mapped.code).toBe(ErrorCodes.INTERNAL_SERVER_ERROR);
    expect(mapped.message).not.toMatch(/credential|password|invalid/i);
  });

  it('maps network errors to 503 AUTH_SERVICE_UNAVAILABLE', () => {
    const mapped = mapKeycloakAdminError(axiosError(undefined));
    expect(mapped.getStatus()).toBe(503);
    expect(mapped.code).toBe(ErrorCodes.AUTH_SERVICE_UNAVAILABLE);
  });
});
