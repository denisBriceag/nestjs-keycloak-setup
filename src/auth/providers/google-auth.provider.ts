import { Injectable } from '@nestjs/common';

import { NativeAuthProvider } from '../interfaces/native-auth-provider.interface';
import { NormalizedIdentity } from '../interfaces/normalized-identity.interface';

@Injectable()
export class GoogleAuthProvider implements NativeAuthProvider {
  readonly provider = 'google' as const;

  authenticate(_input: unknown): Promise<NormalizedIdentity> {
    // Future: validate the Google ID token server-side (JWKS at googleapis.com).
    return Promise.reject(new Error('Not implemented yet'));
  }
}
