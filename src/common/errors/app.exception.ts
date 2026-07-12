import { HttpException, HttpStatus } from '@nestjs/common';

import { ErrorCode } from './error-codes';

export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    message: string,
    statusCode: HttpStatus,
  ) {
    super({ statusCode, code, message }, statusCode);
  }
}
