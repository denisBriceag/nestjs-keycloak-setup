import { Injectable } from '@nestjs/common';

import { UserRole } from '@modules/users/enums/user-role.enum';

import { KeycloakAdminService } from '../keycloak-admin/keycloak-admin.service';

export interface ProvisionUserInput {
  email: string;
  password: string;
  name: string | null;
  role: UserRole;
}

@Injectable()
export class KeycloakUserService {
  constructor(private readonly _keycloakAdmin: KeycloakAdminService) {}

  /** Creates the Keycloak identity and assigns the realm role, rolling back on failure. */
  async provisionUser(input: ProvisionUserInput): Promise<string> {
    const keycloakId = await this._keycloakAdmin.createUser({
      email: input.email,
      password: input.password,
      name: input.name ?? undefined,
    });
    try {
      await this._keycloakAdmin.assignRealmRole(keycloakId, input.role);
    } catch (error) {
      await this._keycloakAdmin.deleteUser(keycloakId);
      throw error;
    }
    return keycloakId;
  }

  deprovisionUser(keycloakId: string): Promise<void> {
    return this._keycloakAdmin.deleteUser(keycloakId);
  }
}
