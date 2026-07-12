import { decodeJwtPayload } from './jwt.util';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCodes } from '../../common/errors/error-codes';

describe('decodeJwtPayload', () => {
  it('decodes a valid JWT payload segment', () => {
    const payload = { sub: 'kc-sub', jti: 'jti-1' };
    const token = `h.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.s`;
    expect(decodeJwtPayload(token)).toEqual(payload);
  });

  it.each([
    ['empty string', ''],
    ['no dots', 'not-a-jwt'],
    [
      'non-json payload segment',
      `h.${Buffer.from('not json').toString('base64url')}.s`,
    ],
  ])('throws a 401 AppException for %s', (_label, input) => {
    let caught: unknown;
    try {
      decodeJwtPayload(input);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(AppException);
    expect((caught as AppException).code).toBe(ErrorCodes.UNAUTHORIZED);
    expect((caught as AppException).getStatus()).toBe(401);
  });
});
