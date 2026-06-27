import { HttpException, HttpStatus } from '@nestjs/common';
import { ERROR_MAP, type ErrorCode } from '../constants/error-map';

export class KeycloakException extends HttpException {
  constructor(
    message: string,
    statusCode: HttpStatus = HttpStatus.UNAUTHORIZED,
    public readonly errorCode: ErrorCode = ERROR_MAP.KC_GENERIC_ERROR,
    public readonly keycloakError?: string,
  ) {
    super({ message, errorCode }, statusCode);
  }
}
