import {
  AuthProviderName,
  NormalizedIdentity,
} from './normalized-identity.interface';

/**
 * Contract for native auth methods. Future flow for social providers:
 * 1. Mobile app obtains an Apple/Google/Facebook identity token natively.
 * 2. Mobile app POSTs it to NestJS.
 * 3. The provider validates the identity token server-side and returns a NormalizedIdentity.
 * 4. AuthService finds-or-creates the local user, links/creates the Keycloak user,
 *    and establishes a Keycloak-compatible session. Keycloak tokens are never faked.
 */
export interface NativeAuthProvider {
  readonly provider: AuthProviderName;
  authenticate(input: unknown): Promise<NormalizedIdentity>;
}
