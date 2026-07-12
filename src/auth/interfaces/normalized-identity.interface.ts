export type AuthProviderName = 'password' | 'apple' | 'google' | 'facebook';

export interface NormalizedIdentity {
  provider: AuthProviderName;
  providerSubject: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}
