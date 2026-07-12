import { createParamDecorator, ExecutionContext } from '@nestjs/common';

import { CurrentUserContext } from '../interfaces/current-user-context.interface';

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CurrentUserContext =>
    context.switchToHttp().getRequest<{ currentUser: CurrentUserContext }>()
      .currentUser,
);
