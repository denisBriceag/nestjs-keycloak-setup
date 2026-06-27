import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import {
  EntityNotFoundError,
  OptimisticLockVersionMismatchError,
  QueryFailedError,
  TypeORMError,
} from 'typeorm';
import type { Request, Response } from 'express';
import { ErrorResponse, type ErrorResponseOptions } from '../types/error-response';
import { ErrorCause } from '../enums/error-cause.enum';
import { ERROR_MAP } from '../constants/error-map';
import { ERROR_MESSAGES, ErrorsEnum } from '../constants/error-messages';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

interface PgError extends Error {
  code: string;
  detail: string;
  table: string;
  column: string;
  constraint: string;
}

type MappedError = Pick<
  ErrorResponseOptions,
  'statusCode' | 'errorCode' | 'message' | 'validationMessages'
>;

@Catch(QueryFailedError, EntityNotFoundError, OptimisticLockVersionMismatchError, TypeORMError)
export class TypeOrmExceptionFilter implements ExceptionFilter {
  private readonly _logger = new Logger(TypeOrmExceptionFilter.name);

  constructor(private readonly _httpAdapter: HttpAdapterHost) {}

  catch(exception: TypeORMError, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const response = ctx.getResponse<Response>();
    const domain = request.path.split('/')[1] ?? 'unknown';
    const requestId = request.headers[REQUEST_ID_HEADER] as string | undefined;

    const base: ErrorResponseOptions = {
      domain,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      timestamp: new Date().toISOString(),
      path: request.url,
      errorCode: ERROR_MAP.DB_GENERIC_ERROR,
      message: ErrorsEnum.DB_GENERIC_ERROR,
      cause: ErrorCause.DATABASE,
      requestId,
    };

    if (exception instanceof QueryFailedError) {
      const pg = exception as QueryFailedError<PgError>;
      Object.assign(base, this._mapPgCode(pg));

      this._logger.warn({
        filter: 'TypeOrmExceptionFilter',
        pgCode: pg.driverError.code,
        constraint: pg.driverError.constraint,
        table: pg.driverError.table,
        field: this._extractField(pg.driverError.detail),
        requestId,
        url: request.url,
      });

      this._httpAdapter.httpAdapter.reply(
        response,
        new ErrorResponse(base),
        base.statusCode,
      );
      return;
    }

    if (exception instanceof OptimisticLockVersionMismatchError) {
      base.statusCode = HttpStatus.CONFLICT;
      base.errorCode = ERROR_MAP.VERSION_MISMATCH;
      base.message = ErrorsEnum.VERSION_MISMATCH;
    } else if (exception instanceof EntityNotFoundError) {
      base.statusCode = HttpStatus.NOT_FOUND;
      base.errorCode = ERROR_MAP.NOT_FOUND_ERROR;
      base.message = ErrorsEnum.NOT_FOUND;
    }

    this._logger.error(
      `[DB] ${exception.constructor.name}: ${exception.message} | ${request.method} ${request.url} requestId=${requestId}`,
      exception.stack,
    );

    this._httpAdapter.httpAdapter.reply(
      response,
      new ErrorResponse(base),
      base.statusCode,
    );
  }

  private _mapPgCode(exception: QueryFailedError<PgError>): MappedError {
    const { code, detail, column } = exception.driverError;

    switch (code) {
      case '23505': {
        const field = this._extractField(detail);
        return {
          statusCode: HttpStatus.CONFLICT,
          errorCode: ERROR_MAP.DB_UNIQUE_VIOLATION,
          message: ERROR_MESSAGES.uniqueViolation(field),
          validationMessages: field
            ? { [field]: [ERROR_MESSAGES.uniqueViolation(field)] }
            : undefined,
        };
      }
      case '23503':
        return { statusCode: HttpStatus.CONFLICT, errorCode: ERROR_MAP.DB_FOREIGN_KEY_VIOLATION, message: ErrorsEnum.DB_FOREIGN_KEY_VIOLATION };
      case '23502':
        return { statusCode: HttpStatus.BAD_REQUEST, errorCode: ERROR_MAP.DB_NOT_NULL_VIOLATION, message: ERROR_MESSAGES.notNullViolation(column) };
      case '40001':
        return { statusCode: HttpStatus.CONFLICT, errorCode: ERROR_MAP.DB_SERIALIZATION_FAILURE, message: ErrorsEnum.DB_SERIALIZATION_FAILURE };
      case '40P01':
        return { statusCode: HttpStatus.CONFLICT, errorCode: ERROR_MAP.DB_DEADLOCK_DETECTED, message: ErrorsEnum.DB_DEADLOCK_DETECTED };
      case '22P02':
        return { statusCode: HttpStatus.BAD_REQUEST, errorCode: ERROR_MAP.DB_INVALID_INPUT, message: ErrorsEnum.DB_INVALID_INPUT };
      case '22001':
        return { statusCode: HttpStatus.BAD_REQUEST, errorCode: ERROR_MAP.DB_VALUE_TOO_LONG, message: ErrorsEnum.DB_VALUE_TOO_LONG };
      case '23514':
        return { statusCode: HttpStatus.BAD_REQUEST, errorCode: ERROR_MAP.DB_CHECK_VIOLATION, message: ErrorsEnum.DB_CHECK_VIOLATION };
      case '55P03':
        return { statusCode: HttpStatus.CONFLICT, errorCode: ERROR_MAP.DB_LOCK_NOT_AVAILABLE, message: ErrorsEnum.DB_LOCK_NOT_AVAILABLE };
      case '57014':
        return { statusCode: HttpStatus.REQUEST_TIMEOUT, errorCode: ERROR_MAP.DB_TIMEOUT, message: ErrorsEnum.DB_TIMEOUT };
      case '08006': case '08001': case '57P01': case '57P02': case '57P03':
        return { statusCode: HttpStatus.SERVICE_UNAVAILABLE, errorCode: ERROR_MAP.DB_UNAVAILABLE, message: ErrorsEnum.DB_UNAVAILABLE };
      default:
        return { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, errorCode: ERROR_MAP.DB_GENERIC_ERROR, message: ErrorsEnum.DB_GENERIC_ERROR };
    }
  }

  private _extractField(detail?: string): string | undefined {
    return detail?.match(/Key \((.+?)\)=/)?.[1];
  }
}
