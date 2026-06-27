export const ErrorsEnum = {
  TOO_MANY_REQUESTS: 'Too many requests, please slow down.',
  DB_GENERIC_ERROR: 'A database error occurred.',
  DB_FOREIGN_KEY_VIOLATION: 'Operation violates a foreign key constraint.',
  DB_SERIALIZATION_FAILURE: 'Transaction serialization failure, please retry.',
  DB_DEADLOCK_DETECTED: 'Deadlock detected, please retry.',
  DB_INVALID_INPUT: 'Invalid input value.',
  DB_VALUE_TOO_LONG: 'A value exceeds the maximum allowed length.',
  DB_CHECK_VIOLATION: 'A check constraint was violated.',
  DB_LOCK_NOT_AVAILABLE: 'Resource is locked, please retry.',
  DB_TIMEOUT: 'Database operation timed out.',
  DB_UNAVAILABLE: 'Database is currently unavailable.',
  VERSION_MISMATCH: 'The record was modified by another request.',
  NOT_FOUND: 'The requested resource was not found.',
  KC_GENERIC_ERROR: 'An authentication service error occurred.',
  KC_UNAVAILABLE: 'The authentication service is currently unavailable.',
} as const;

export const ERROR_MESSAGES = {
  uniqueViolation: (field?: string) =>
    field ? `${field} is already taken.` : 'This value is already in use.',
  notNullViolation: (column?: string) =>
    column ? `${column} is required.` : 'A required field is missing.',
};
