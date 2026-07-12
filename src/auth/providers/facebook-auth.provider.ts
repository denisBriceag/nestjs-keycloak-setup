import { Injectable } from '@nestjs/common';

import { NativeAuthProvider } from '../interfaces/native-auth-provider.interface';
import { NormalizedIdentity } from '../interfaces/normalized-identity.interface';

@Injectable()
export class FacebookAuthProvider implements NativeAuthProvider {
  readonly provider = 'facebook' as const;

  authenticate(_input: unknown): Promise<NormalizedIdentity> {
    // Future: validate the Facebook access token via the debug_token Graph API.
    return Promise.reject(new Error('Not implemented yet'));
  }
}
