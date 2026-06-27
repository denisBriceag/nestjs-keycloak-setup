import { ExceptionFilter, Catch, ArgumentsHost, Logger } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';
import { KeycloakException } from './keycloak.exception';
import { ErrorResponse } from '../types/error-response';
import { ErrorCause } from '../enums/error-cause.enum';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

@Catch(KeycloakException)
export class KeycloakExceptionFilter implements ExceptionFilter {
  private readonly _logger = new Logger(KeycloakExceptionFilter.name);

  constructor(private readonly _httpAdapter: HttpAdapterHost) {}

  catch(exception: KeycloakException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const statusCode = exception.getStatus();
    const domain = request.path.split('/')[1] ?? 'unknown';
    const requestId = request.headers[REQUEST_ID_HEADER] as string | undefined;

    const body = new ErrorResponse({
      domain,
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      errorCode: exception.errorCode,
      message: exception.message,
      cause: ErrorCause.KEYCLOAK,
      requestId,
    });

    this._logger.warn(
      `[Keycloak] ${statusCode} ${request.method} ${request.url} requestId=${requestId} keycloakError=${exception.keycloakError ?? 'n/a'} — ${exception.message}`,
    );

    this._httpAdapter.httpAdapter.reply(response, body, statusCode);
  }
}
