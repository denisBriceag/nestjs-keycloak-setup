import { ArgumentsHost, BadRequestException } from '@nestjs/common';

import { AppExceptionFilter } from './app-exception.filter';
import { AppException } from '../errors/app.exception';
import { ErrorCodes } from '../errors/error-codes';

function mockHost(requestId = 'test-req-id-12345') {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({
        method: 'POST',
        url: '/api/auth/sign-in',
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
        url: '/api/auth/sign-in',
        headers: {},
      }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('AppExceptionFilter', () => {
  const filter = new AppExceptionFilter();

  it('serializes AppException as { statusCode, code, message, requestId }', () => {
    const { host, status, json } = mockHost();
    filter.catch(
      new AppException(
        ErrorCodes.INVALID_CREDENTIALS,
        'Invalid email or password.',
        401,
      ),
      host,
    );
    expect(status).toHaveBeenCalledWith(401);
    expect(json).toHaveBeenCalledWith({
      statusCode: 401,
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password.',
      requestId: 'test-req-id-12345',
    });
  });

  it('maps class-validator BadRequestException to VALIDATION_ERROR with joined messages', () => {
    const { host, status, json } = mockHost();
    filter.catch(
      new BadRequestException(['email must be an email', 'password too weak']),
      host,
    );
    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'email must be an email; password too weak',
      requestId: 'test-req-id-12345',
    });
  });

  it('hides unknown errors behind a generic 500', () => {
    const { host, status, json } = mockHost();
    filter.catch(new Error('secret internal detail'), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error.',
      requestId: 'test-req-id-12345',
    });
  });

  it('no x-request-id header: requestId is null in response body', () => {
    const { host, status, json } = mockHostNoRequestId();
    filter.catch(new Error('some error'), host);
    expect(status).toHaveBeenCalledWith(500);
    const [[call]] = json.mock.calls as [[Record<string, unknown>]];
    expect(call.requestId).toBeNull();
  });
});
