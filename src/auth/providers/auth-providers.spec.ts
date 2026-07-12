import { AppleAuthProvider } from './apple-auth.provider';
import { GoogleAuthProvider } from './google-auth.provider';
import { FacebookAuthProvider } from './facebook-auth.provider';
import { PasswordAuthProvider } from './password-auth.provider';

describe('social auth providers (placeholders)', () => {
  it.each([
    ['apple', new AppleAuthProvider()],
    ['google', new GoogleAuthProvider()],
    ['facebook', new FacebookAuthProvider()],
  ])('%s provider throws Not implemented yet', async (name, provider) => {
    expect(provider.provider).toBe(name);
    await expect(provider.authenticate({})).rejects.toThrow(
      'Not implemented yet',
    );
  });
});

describe('PasswordAuthProvider', () => {
  it('authenticates via Keycloak and returns a normalized identity', async () => {
    const payload = {
      sub: 'kc-sub',
      email: 'user@example.com',
      email_verified: true,
    };
    const accessToken = `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
    const tokens = {
      passwordGrant: jest.fn().mockResolvedValue({ access_token: accessToken }),
    };
    const provider = new PasswordAuthProvider(tokens as never);

    const identity = await provider.authenticate({
      email: 'user@example.com',
      password: 'pw',
    });
    expect(identity).toEqual({
      provider: 'password',
      providerSubject: 'kc-sub',
      email: 'user@example.com',
      emailVerified: true,
    });
  });
});
