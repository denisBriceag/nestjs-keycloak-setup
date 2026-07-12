import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';

import { Repository } from 'typeorm';

import { AppException } from '@common/errors/app.exception';
import { ErrorCodes } from '@common/errors/error-codes';

import { User } from '../entities/user.entity';
import { UserRole } from '../enums/user-role.enum';

export interface CreateUserInput {
  keycloakSub: string;
  email: string;
  name: string | null;
  role: UserRole;
  language: string;
  defaultCurrency: string;
  country: string | null;
  timezone: string | null;
}

export type UpdatePreferencesInput = Partial<
  Pick<User, 'language' | 'defaultCurrency' | 'country' | 'timezone'>
>;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly _userRepository: Repository<User>,
  ) {}

  create(input: CreateUserInput): Promise<User> {
    return this._userRepository.save(this._userRepository.create(input));
  }

  findByKeycloakSub(keycloakSub: string): Promise<User | null> {
    return this._userRepository.findOne({ where: { keycloakSub } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this._userRepository.findOne({ where: { email } });
  }

  async updateLastLogin(id: string): Promise<void> {
    await this._userRepository.update({ id }, { lastLoginAt: new Date() });
  }

  async updatePreferences(
    id: string,
    prefs: UpdatePreferencesInput,
  ): Promise<User> {
    await this._userRepository.update({ id }, prefs);

    return this.getMe(id);
  }

  async getMe(id: string): Promise<User> {
    const user = await this._userRepository.findOneBy({ id });

    if (!user)
      throw new AppException(
        ErrorCodes.NOT_FOUND,
        'User not found.',
        HttpStatus.NOT_FOUND,
      );

    return user;
  }
}
