import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { UserRole } from '@modules/users/enums/user-role.enum';

import { ErrorCodes } from '@common/errors/error-codes';

import { RolesGuard } from './roles.guard';

function contextFor(currentUser: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ currentUser }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: RolesGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    guard = new RolesGuard(reflector as unknown as Reflector);
  });

  it('allows requests when no roles are required', () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);
    expect(guard.canActivate(contextFor(undefined))).toBe(true);
  });

  it('allows a matching local-DB role', () => {
    reflector.getAllAndOverride.mockReturnValueOnce([UserRole.LANDLORD]);
    expect(guard.canActivate(contextFor({ role: UserRole.LANDLORD }))).toBe(
      true,
    );
  });

  it('rejects a tenant on a landlord endpoint with 403', () => {
    reflector.getAllAndOverride.mockReturnValueOnce([UserRole.LANDLORD]);
    const matcher = expect.objectContaining({
      code: ErrorCodes.FORBIDDEN,
    }) as unknown as Error;
    expect(() =>
      guard.canActivate(contextFor({ role: UserRole.TENANT })),
    ).toThrow(matcher);
  });

  it('rejects when the auth guard did not run', () => {
    reflector.getAllAndOverride.mockReturnValueOnce([UserRole.LANDLORD]);
    const matcher = expect.objectContaining({
      code: ErrorCodes.UNAUTHORIZED,
    }) as unknown as Error;
    expect(() => guard.canActivate(contextFor(undefined))).toThrow(matcher);
  });
});
