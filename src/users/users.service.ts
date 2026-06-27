import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { Role } from '../authentication/enums/role.enum';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly _userRepository: Repository<User>,
  ) {}

  async findOrCreate(
    keycloakId: string,
    email: string,
    username: string,
    role: Role = Role.User,
  ): Promise<User> {
    const existing = await this._userRepository.findOne({
      where: { keycloakId },
    });
    if (existing) return existing;

    try {
      return await this._userRepository.save(
        this._userRepository.create({ keycloakId, email, username, role }),
      );
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23505'
      ) {
        return this._userRepository.findOneOrFail({ where: { keycloakId } });
      }
      throw error;
    }
  }

  findByKeycloakId(keycloakId: string): Promise<User | null> {
    return this._userRepository.findOne({ where: { keycloakId } });
  }

  createUser(data: CreateUserDto): Promise<User> {
    return this._userRepository.save(this._userRepository.create(data));
  }
}
