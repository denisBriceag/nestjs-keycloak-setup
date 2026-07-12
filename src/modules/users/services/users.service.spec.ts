import { UsersService } from './users.service';
import { UserRole } from '../enums/user-role.enum';
import type { CreateUserInput } from './users.service';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

describe('UsersService', () => {
  let repo: {
    create: jest.Mock;
    save: jest.Mock;
    findOne: jest.Mock;
    update: jest.Mock;
    findOneBy: jest.Mock;
  };
  let service: UsersService;

  const input = {
    keycloakSub: 'kc-sub-1',
    email: 'user@example.com',
    name: 'Anastasia',
    role: UserRole.LANDLORD,
    language: 'en',
    defaultCurrency: 'EUR',
    country: null,
    timezone: null,
  };

  beforeEach(() => {
    repo = {
      create: jest.fn((x: CreateUserInput) => x),
      save: jest.fn((x: CreateUserInput) =>
        Promise.resolve({ id: 'u1', ...x }),
      ),
      findOne: jest.fn(),
      update: jest.fn(),
      findOneBy: jest.fn(),
    };
    service = new UsersService(repo as never);
  });

  it('creates a user from input', async () => {
    const user = await service.create(input);
    expect(repo.save).toHaveBeenCalledWith(
      expect.objectContaining({ keycloakSub: 'kc-sub-1' }),
    );
    expect(user.id).toBe('u1');
  });

  it('finds by keycloakSub', async () => {
    repo.findOne.mockResolvedValueOnce({ id: 'u1' });
    await expect(service.findByKeycloakSub('kc-sub-1')).resolves.toEqual({
      id: 'u1',
    });
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { keycloakSub: 'kc-sub-1' },
    });
  });

  it('getMe throws AppException NOT_FOUND for a missing user', async () => {
    repo.findOneBy.mockResolvedValueOnce(null);
    const err = await service.getMe('missing').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AppException);
    expect((err as AppException).code).toBe(ErrorCodes.NOT_FOUND);
    expect((err as AppException).getStatus()).toBe(404);
  });

  it('updatePreferences persists and returns the fresh user', async () => {
    repo.findOneBy.mockResolvedValueOnce({ id: 'u1', language: 'ru' });
    const user = await service.updatePreferences('u1', { language: 'ru' });
    expect(repo.update).toHaveBeenCalledWith({ id: 'u1' }, { language: 'ru' });
    expect(user.language).toBe('ru');
  });

  it('updateLastLogin stamps the current time', async () => {
    await service.updateLastLogin('u1');
    const anyDate = expect.any(Date) as Date;
    expect(repo.update).toHaveBeenCalledWith(
      { id: 'u1' },
      { lastLoginAt: anyDate },
    );
  });

  it('finds by email', async () => {
    repo.findOne.mockResolvedValueOnce({ id: 'u1' });
    await expect(service.findByEmail('user@example.com')).resolves.toEqual({
      id: 'u1',
    });
    expect(repo.findOne).toHaveBeenCalledWith({
      where: { email: 'user@example.com' },
    });
  });
});
