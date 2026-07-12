import { KeycloakUserService } from './keycloak-user.service';
import { UserRole } from '../../../modules/users/enums/user-role.enum';
import { AppException } from '../../../common/errors/app.exception';
import { ErrorCodes } from '../../../common/errors/error-codes';

describe('KeycloakUserService', () => {
  let admin: {
    createUser: jest.Mock;
    assignRealmRole: jest.Mock;
    deleteUser: jest.Mock;
  };
  let service: KeycloakUserService;

  beforeEach(() => {
    admin = {
      createUser: jest.fn().mockResolvedValue('kc-id'),
      assignRealmRole: jest.fn().mockResolvedValue(undefined),
      deleteUser: jest.fn().mockResolvedValue(undefined),
    };
    service = new KeycloakUserService(admin as never);
  });

  it('creates the user then assigns the realm role', async () => {
    await expect(
      service.provisionUser({
        email: 'u@example.com',
        password: 'pw',
        name: 'A',
        role: UserRole.LANDLORD,
      }),
    ).resolves.toBe('kc-id');
    expect(admin.assignRealmRole).toHaveBeenCalledWith('kc-id', 'LANDLORD');
  });

  it('rolls back the Keycloak user when role assignment fails', async () => {
    admin.assignRealmRole.mockRejectedValueOnce(
      new AppException(ErrorCodes.AUTH_SERVICE_UNAVAILABLE, 'down', 503),
    );
    await expect(
      service.provisionUser({
        email: 'u@example.com',
        password: 'pw',
        name: null,
        role: UserRole.LANDLORD,
      }),
    ).rejects.toBeInstanceOf(AppException);
    expect(admin.deleteUser).toHaveBeenCalledWith('kc-id');
  });
});
