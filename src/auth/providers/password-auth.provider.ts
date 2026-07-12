import { Injectable } from '@nestjs/common';

import { KeycloakTokenService } from '../services/keycloak-token/keycloak-token.service';
import { NativeAuthProvider } from '../interfaces/native-auth-provider.interface';
import { NormalizedIdentity } from '../interfaces/normalized-identity.interface';
import { decodeJwtPayload } from '../utils/jwt.util';

export interface PasswordAuthInput {
  email: string;
  password: string;
}

@Injectable()
export class PasswordAuthProvider implements NativeAuthProvider {
  readonly provider = 'password' as const;

  constructor(private readonly _keycloakTokens: KeycloakTokenService) {}

  async authenticate(input: PasswordAuthInput): Promise<NormalizedIdentity> {
    const tokens = await this._keycloakTokens.passwordGrant(
      input.email,
      input.password,
    );
    const payload = decodeJwtPayload(tokens.access_token) as {
      sub: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    return {
      provider: this.provider,
      providerSubject: payload.sub,
      email: payload.email ?? input.email,
      emailVerified: payload.email_verified ?? false,
      ...(payload.name ? { name: payload.name } : {}),
    };
  }
}
