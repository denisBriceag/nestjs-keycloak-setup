import { ArgumentsHost } from '@nestjs/common';

import {
  EntityNotFoundError,
  OptimisticLockVersionMismatchError,
  QueryFailedError,
  TypeORMError,
} from 'typeorm';

import { TypeOrmExceptionFilter } from './typeorm-exception.filter';

function mockHost(requestId = 'test-request-id-1234') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({
        method: 'POST',
        url: '/api/auth/sign-up',
        headers: { 'x-request-id': requestId },
      }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

function mockHostNoRequestId() {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({
        method: 'POST',
        url: '/api/auth/sign-up',
        headers: {},
      }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('TypeOrmExceptionFilter', () => {
  const filter = new TypeOrmExceptionFilter();

  it('23505 email via detail: 409 USER_ALREADY_EXISTS + validationMessages, no user data in message', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23505',
      detail: 'Key (email)=(a@b.com) already exists.',
      constraint: 'UQ_users_email',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    const [[call]] = json.mock.calls as [[Record<string, unknown>]];
    expect(call.statusCode).toBe(409);
    expect(call.code).toBe('USER_ALREADY_EXISTS');
    expect(call.message).toBe('An account with this email already exists.');
    expect(call.requestId).toBe('test-request-id-1234');
    expect(call.validationMessages).toEqual({
      email: ['An account with this email already exists.'],
    });
    expect(String(call.message)).not.toContain('a@b.com');
  });

  it('23505 non-email field via detail: 409 CONFLICT, no field name in message, no validationMessages', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23505',
      detail: 'Key (keycloakSub)=(xyz) already exists.',
      constraint: 'UQ_users_keycloakSub',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    const [[call]] = json.mock.calls as [[Record<string, unknown>]];
    expect(call.statusCode).toBe(409);
    expect(call.code).toBe('CONFLICT');
    expect(call.requestId).toBe('test-request-id-1234');
    expect(String(call.message)).not.toContain('keycloakSub');
    expect(call.validationMessages).toBeUndefined();
  });

  it('23505 no detail: 409 CONFLICT', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23505',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Resource already exists.',
      requestId: 'test-request-id-1234',
    });
  });

  it('23503: 409 CONFLICT "Related resource constraint failed."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23503',
      constraint: 'FK_some_table',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Related resource constraint failed.',
      requestId: 'test-request-id-1234',
    });
  });

  it('23502: 400 VALIDATION_ERROR "Invalid data."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23502',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid data.',
      requestId: 'test-request-id-1234',
    });
  });

  it('22P02: 400 VALIDATION_ERROR "Invalid data."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '22P02',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid data.',
      requestId: 'test-request-id-1234',
    });
  });

  it('23514: 400 VALIDATION_ERROR "Invalid data."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '23514',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid data.',
      requestId: 'test-request-id-1234',
    });
  });

  it('22001: 400 VALIDATION_ERROR "Value too long."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '22001',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Value too long.',
      requestId: 'test-request-id-1234',
    });
  });

  it('40001: 409 CONFLICT "Concurrent update conflict. Please retry."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '40001',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Concurrent update conflict. Please retry.',
      requestId: 'test-request-id-1234',
    });
  });

  it('40P01: 409 CONFLICT "Concurrent update conflict. Please retry."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '40P01',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Concurrent update conflict. Please retry.',
      requestId: 'test-request-id-1234',
    });
  });

  it('55P03: 409 CONFLICT "Resource is busy. Please retry."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '55P03',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Resource is busy. Please retry.',
      requestId: 'test-request-id-1234',
    });
  });

  it('57014: 503 DB_TIMEOUT "Database timed out. Please try again later."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '57014',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      code: 'DB_TIMEOUT',
      message: 'Database timed out. Please try again later.',
      requestId: 'test-request-id-1234',
    });
  });

  it('08006: 503 DB_UNAVAILABLE "Database is temporarily unavailable. Please try again later."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '08006',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      code: 'DB_UNAVAILABLE',
      message: 'Database is temporarily unavailable. Please try again later.',
      requestId: 'test-request-id-1234',
    });
  });

  it('57P01: 503 DB_UNAVAILABLE "Database is temporarily unavailable. Please try again later."', () => {
    const { host, status, json } = mockHost();
    const err = new QueryFailedError('query', [], {
      code: '57P01',
    } as never);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      code: 'DB_UNAVAILABLE',
      message: 'Database is temporarily unavailable. Please try again later.',
      requestId: 'test-request-id-1234',
    });
  });

  it('OptimisticLockVersionMismatchError: 409 VERSION_MISMATCH', () => {
    const { host, status, json } = mockHost();
    const err = new OptimisticLockVersionMismatchError('User', 1, 2);
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(409);
    expect(json).toHaveBeenCalledWith({
      statusCode: 409,
      code: 'VERSION_MISMATCH',
      message:
        'The resource was modified by another request. Please reload and retry.',
      requestId: 'test-request-id-1234',
    });
  });

  it('EntityNotFoundError: 404 NOT_FOUND "Resource not found."', () => {
    const { host, status, json } = mockHost();
    const err = new EntityNotFoundError('User', { id: '123' });
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Resource not found.',
      requestId: 'test-request-id-1234',
    });
  });

  it('plain TypeORMError: 500 INTERNAL_SERVER_ERROR "Internal server error."', () => {
    const { host, status, json } = mockHost();
    const err = new TypeORMError('some internal detail');
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error.',
      requestId: 'test-request-id-1234',
    });
  });

  it('no x-request-id header: requestId is null in response body', () => {
    const { host, status, json } = mockHostNoRequestId();
    const err = new EntityNotFoundError('User', { id: '456' });
    filter.catch(err, host);
    expect(status).toHaveBeenCalledWith(404);
    const [[call]] = json.mock.calls as [[Record<string, unknown>]];
    expect(call.requestId).toBeNull();
  });
});
