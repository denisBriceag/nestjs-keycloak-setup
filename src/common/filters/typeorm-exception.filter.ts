import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
  Logger,
} from '@nestjs/common';

import type { Request, Response } from 'express';

import {
  EntityNotFoundError,
  OptimisticLockVersionMismatchError,
  QueryFailedError,
  TypeORMError,
} from 'typeorm';

import { ErrorCode, ErrorCodes } from '../errors/error-codes';

interface PgDriverError {
  code?: string;
  detail?: string;
  constraint?: string;
  table?: string;
  column?: string;
}

@Catch(
  QueryFailedError,
  EntityNotFoundError,
  OptimisticLockVersionMismatchError,
  TypeORMError,
)
export class TypeOrmExceptionFilter implements ExceptionFilter {
  private readonly _logger = new Logger(TypeOrmExceptionFilter.name);

  private _extractUniqueField(detail?: string): string | undefined {
    if (!detail) return undefined;

    const match = /Key \((.+?)\)=\(/.exec(detail);

    return match?.[1];
  }

  catch(exception: TypeORMError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId =
      (request.headers['x-request-id'] as string | undefined) ?? null;

    let statusCode: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ErrorCode = ErrorCodes.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error.';
    let validationMessages: Record<string, string[]> | undefined;

    if (exception instanceof OptimisticLockVersionMismatchError) {
      statusCode = HttpStatus.CONFLICT;
      code = ErrorCodes.VERSION_MISMATCH;
      message =
        'The resource was modified by another request. Please reload and retry.';
      this._logger.warn(
        `${request.method} ${request.url} -> ${statusCode} ${code} requestId=${requestId}`,
      );
    } else if (exception instanceof QueryFailedError) {
      const driverError = exception.driverError as PgDriverError;
      let field: string | undefined;

      switch (driverError.code) {
        case '23505': {
          statusCode = HttpStatus.CONFLICT;
          field = this._extractUniqueField(driverError.detail);

          if (field === 'email') {
            code = ErrorCodes.USER_ALREADY_EXISTS;
            message = 'An account with this email already exists.';
            validationMessages = {
              email: ['An account with this email already exists.'],
            };
          } else {
            code = ErrorCodes.CONFLICT;
            message = 'Resource already exists.';
          }

          break;
        }
        case '23503': {
          statusCode = HttpStatus.CONFLICT;
          code = ErrorCodes.CONFLICT;
          message = 'Related resource constraint failed.';

          break;
        }
        case '23502':
        case '22P02':
        case '23514': {
          statusCode = HttpStatus.BAD_REQUEST;
          code = ErrorCodes.VALIDATION_ERROR;
          message = 'Invalid data.';

          break;
        }
        case '22001': {
          statusCode = HttpStatus.BAD_REQUEST;
          code = ErrorCodes.VALIDATION_ERROR;
          message = 'Value too long.';

          break;
        }
        case '40001':
        case '40P01': {
          statusCode = HttpStatus.CONFLICT;
          code = ErrorCodes.CONFLICT;
          message = 'Concurrent update conflict. Please retry.';

          break;
        }
        case '55P03': {
          statusCode = HttpStatus.CONFLICT;
          code = ErrorCodes.CONFLICT;
          message = 'Resource is busy. Please retry.';

          break;
        }
        case '57014': {
          statusCode = HttpStatus.SERVICE_UNAVAILABLE;
          code = ErrorCodes.DB_TIMEOUT;
          message = 'Database timed out. Please try again later.';

          break;
        }
        case '08006':
        case '08001':
        case '57P01':
        case '57P02':
        case '57P03': {
          statusCode = HttpStatus.SERVICE_UNAVAILABLE;
          code = ErrorCodes.DB_UNAVAILABLE;
          message =
            'Database is temporarily unavailable. Please try again later.';

          break;
        }
        default: {
          statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
          code = ErrorCodes.INTERNAL_SERVER_ERROR;
          message = 'Internal server error.';

          break;
        }
      }

      const logMsg = `${request.method} ${request.url} -> ${statusCode} ${code} pg=${driverError.code ?? 'n/a'} constraint=${driverError.constraint ?? 'n/a'} table=${driverError.table ?? 'n/a'} column=${field ?? driverError.column ?? 'n/a'} requestId=${requestId}`;

      if (statusCode >= 500) {
        this._logger.error(logMsg, exception.stack);
      } else {
        this._logger.warn(logMsg);
      }
    } else if (exception instanceof EntityNotFoundError) {
      statusCode = HttpStatus.NOT_FOUND;
      code = ErrorCodes.NOT_FOUND;
      message = 'Resource not found.';

      this._logger.warn(
        `${request.method} ${request.url} -> ${statusCode} ${code} requestId=${requestId}`,
      );
    } else {
      /**
       * Generic TypeORMError fallback
       * */
      statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
      code = ErrorCodes.INTERNAL_SERVER_ERROR;
      message = 'Internal server error.';

      this._logger.error(
        `${request.method} ${request.url} -> ${statusCode} ${code} requestId=${requestId}`,
        exception.stack,
      );
    }

    const body: Record<string, unknown> = {
      statusCode,
      code,
      message,
      requestId,
    };

    if (validationMessages) body['validationMessages'] = validationMessages;

    response.status(statusCode).json(body);
  }
}
