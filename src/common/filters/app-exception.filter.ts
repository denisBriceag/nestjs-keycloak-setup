import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import { AppException } from '../errors/app.exception';
import { ErrorCode, ErrorCodes } from '../errors/error-codes';

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly _logger = new Logger(AppExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId =
      (request.headers['x-request-id'] as string | undefined) ?? null;

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = ErrorCodes.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error.';

    if (exception instanceof AppException) {
      statusCode = exception.getStatus();
      code = exception.code;
      message = exception.message;
    } else if (exception instanceof HttpException) {
      const httpStatus: HttpStatus = exception.getStatus();

      statusCode = httpStatus;
      message = exception.message;

      const body = exception.getResponse();

      if (httpStatus === HttpStatus.BAD_REQUEST) {
        code = ErrorCodes.VALIDATION_ERROR;

        if (typeof body === 'object' && body !== null) {
          const messages = (body as { message?: unknown }).message;

          if (Array.isArray(messages)) message = messages.join('; ');
        }
      } else if (httpStatus === HttpStatus.UNAUTHORIZED) {
        code = ErrorCodes.UNAUTHORIZED;
      } else if (httpStatus === HttpStatus.FORBIDDEN) {
        code = ErrorCodes.FORBIDDEN;
      } else if (httpStatus === HttpStatus.NOT_FOUND) {
        code = ErrorCodes.NOT_FOUND;
      } else if (httpStatus === HttpStatus.TOO_MANY_REQUESTS) {
        code = ErrorCodes.TOO_MANY_REQUESTS;
        message = 'Too many requests. Try again later.';
      } else if (statusCode >= 500) {
        message = 'Internal server error.';
      }
    }

    if (statusCode >= 500) {
      this._logger.error(
        `${request.method} ${request.url} -> ${statusCode} ${code} requestId=${requestId ?? 'none'}`,
        exception instanceof Error ? exception.stack : undefined,
      );
    } else {
      this._logger.warn(
        `${request.method} ${request.url} -> ${statusCode} ${code} requestId=${requestId ?? 'none'}`,
      );
    }

    response.status(statusCode).json({ statusCode, code, message, requestId });
  }
}
