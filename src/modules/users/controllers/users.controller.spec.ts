import { UserRole } from '../enums/user-role.enum';
import { SubscriptionPlan } from '../enums/subscription-plan.enum';
import { UserStatus } from '../enums/user-status.enum';
import { User } from '../entities/user.entity';

// Mock the auth guard and its dependencies before importing the controller
jest.mock('../../../auth/guards/auth.guard', () => ({
  AuthGuard: jest.fn(),
}));

jest.mock('../../../auth/decorators/current-user.decorator', () => ({
  CurrentUser: jest.fn(
    () => (_target: unknown, _key: unknown, _index: unknown) => {},
  ),
}));

import { UsersController } from './users.controller';

const user = {
  id: 'u1',
  keycloakSub: 'kc-sub',
  email: 'user@example.com',
  name: 'Anastasia',
  role: UserRole.LANDLORD,
  status: UserStatus.ACTIVE,
  language: 'en',
  defaultCurrency: 'EUR',
  country: null,
  timezone: null,
  subscriptionPlan: SubscriptionPlan.FREE,
} as User;

const currentUser = {
  keycloakSub: 'kc-sub',
  userId: 'u1',
  email: 'user@example.com',
  role: UserRole.LANDLORD,
  keycloakRoles: ['LANDLORD'],
  subscriptionPlan: SubscriptionPlan.FREE,
};

describe('UsersController', () => {
  let usersService: { getMe: jest.Mock; updatePreferences: jest.Mock };
  let controller: UsersController;

  beforeEach(() => {
    usersService = {
      getMe: jest.fn().mockResolvedValue(user),
      updatePreferences: jest
        .fn()
        .mockResolvedValue({ ...user, language: 'ru' }),
    };
    controller = new UsersController(usersService as never);
  });

  it('getMe returns the mapped profile of the token owner (never a client-supplied id)', async () => {
    const result = await controller.getMe(currentUser);
    expect(usersService.getMe).toHaveBeenCalledWith('u1');
    expect(result).toMatchObject({ id: 'u1', email: 'user@example.com' });
    expect(result).not.toHaveProperty('keycloakSub');
  });

  it('updatePreferences persists and returns the fresh profile', async () => {
    const result = await controller.updatePreferences(currentUser, {
      language: 'ru',
    });
    expect(usersService.updatePreferences).toHaveBeenCalledWith('u1', {
      language: 'ru',
    });
    expect(result.language).toBe('ru');
  });
});
