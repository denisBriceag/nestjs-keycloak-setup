import { BadRequestException, ValidationError } from '@nestjs/common';
import { ERROR_MAP } from '../constants/error-map';

export function validationFactory(validationErrors: ValidationError[]) {
  const errors = validationErrors.reduce<Record<string, string[]>>(
    (acc, error) => {
      acc[error.property] = Object.values(error.constraints ?? {});
      return acc;
    },
    {},
  );
  return new BadRequestException({
    errorCode: ERROR_MAP.VALIDATION_ERROR,
    message: 'Validation failed',
    errors,
  });
};