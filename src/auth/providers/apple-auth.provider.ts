import { Injectable } from '@nestjs/common';

import { NativeAuthProvider } from '../interfaces/native-auth-provider.interface';
import { NormalizedIdentity } from '../interfaces/normalized-identity.interface';

@Injectable()
export class AppleAuthProvider implements NativeAuthProvider {
  readonly provider = 'apple' as const;

  authenticate(_input: unknown): Promise<NormalizedIdentity> {
    // Future: validate the Apple identity token server-side (JWKS at appleid.apple.com).
    return Promise.reject(new Error('Not implemented yet'));
  }
}
