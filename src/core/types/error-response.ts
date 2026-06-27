import { randomUUID } from 'crypto';
import type { ErrorCause } from '../enums/error-cause.enum';
import type { ErrorCode } from '../constants/error-map';

export interface ErrorResponseOptions {
  domain: string;
  statusCode: number;
  timestamp: string;
  path: string;
  errorCode: ErrorCode;
  message: string;
  cause: ErrorCause;
  requestId?: string;
  validationMessages?: Record<string, string[]>;
}

export class ErrorResponse {
  readonly errorId: string;
  readonly requestId: string;
  readonly domain: string;
  readonly statusCode: number;
  readonly timestamp: string;
  readonly path: string;
  readonly errorCode: string;
  readonly message: string;
  readonly cause: ErrorCause;
  readonly validationMessages?: Record<string, string[]>;

  constructor(options: ErrorResponseOptions) {
    this.errorId = randomUUID();
    this.requestId = options.requestId ?? 'unknown';
    this.domain = options.domain;
    this.statusCode = options.statusCode;
    this.timestamp = options.timestamp;
    this.path = options.path;
    this.errorCode = options.errorCode;
    this.message = options.message;
    this.cause = options.cause;
    this.validationMessages = options.validationMessages;
  }
}
