import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { Request, Response } from 'express';
import { ErrorResponse } from '../types/error-response';
import { ErrorCause } from '../enums/error-cause.enum';
import { ERROR_MAP, type ErrorCode } from '../constants/error-map';
import { ErrorsEnum } from '../constants/error-messages';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

@Catch(HttpException)
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly _logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly _httpAdapter: HttpAdapterHost) {}

  catch(exception: HttpException, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const statusCode = exception.getStatus();
    const exceptionResponse = exception.getResponse() as Record<string, unknown>;

    const domain = request.path.split('/')[1] ?? 'unknown';
    const requestId = request.headers[REQUEST_ID_HEADER] as string | undefined;

    let errorCode: ErrorCode = exceptionResponse['errorCode'] as ErrorCode;
    let validationMessages: Record<string, string[]> | undefined;
    let message = exception.message;

    if (statusCode === HttpStatus.TOO_MANY_REQUESTS) {
      errorCode = ERROR_MAP.TOO_MANY_REQUESTS;
      message = ErrorsEnum.TOO_MANY_REQUESTS;
    } else if (
      statusCode === HttpStatus.BAD_REQUEST &&
      exceptionResponse['errorCode'] === ERROR_MAP.VALIDATION_ERROR
    ) {
      validationMessages = exceptionResponse['errors'] as Record<string, string[]>;
    }

    if (!errorCode) {
      errorCode = this._statusToErrorCode(statusCode);
    }

    const body = new ErrorResponse({
      domain,
      statusCode,
      timestamp: new Date().toISOString(),
      path: request.url,
      errorCode,
      message,
      cause: ErrorCause.HTTP,
      requestId,
      validationMessages,
    });

    this._logger.warn(
      `[HTTP] ${statusCode} ${request.method} ${request.url} requestId=${requestId} — ${message}`,
    );

    this._httpAdapter.httpAdapter.reply(response, body, statusCode);
  }

  private _statusToErrorCode(status: HttpStatus): ErrorCode {
    switch (status) {
      case HttpStatus.UNAUTHORIZED:
        return ERROR_MAP.UNAUTHORIZED;
      case HttpStatus.FORBIDDEN:
        return ERROR_MAP.FORBIDDEN;
      case HttpStatus.NOT_FOUND:
        return ERROR_MAP.NOT_FOUND;
      case HttpStatus.TOO_MANY_REQUESTS:
        return ERROR_MAP.TOO_MANY_REQUESTS;
      default:
        return ERROR_MAP.INTERNAL_SERVER_ERROR;
    }
  }
}
