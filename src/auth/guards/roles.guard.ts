import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { UserRole } from '@modules/users/enums/user-role.enum';

import { ROLES_KEY } from '../decorators/roles.decorator';
import { CurrentUserContext } from '../interfaces/current-user-context.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly _reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this._reflector.getAllAndOverride<
      UserRole[] | undefined
    >(ROLES_KEY, [context.getHandler(), context.getClass()]);

    if (!requiredRoles || requiredRoles.length === 0) return true;

    const { currentUser } = context
      .switchToHttp()
      .getRequest<{ currentUser?: CurrentUserContext }>();

    if (!currentUser) {
      throw new AppException(
        ErrorCodes.UNAUTHORIZED,
        'Missing access token.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    /**
     * Authorization uses the local DB role — the app database is the source of truth.
     * */
    if (!requiredRoles.includes(currentUser.role)) {
      throw new AppException(
        ErrorCodes.FORBIDDEN,
        'Insufficient permissions.',
        HttpStatus.FORBIDDEN,
      );
    }

    return true;
  }
}
