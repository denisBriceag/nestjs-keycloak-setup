import {
  RequestIdMiddleware,
  REQUEST_ID_HEADER,
} from './request-id.middleware';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function makeReqRes(incomingId?: string) {
  const headers: Record<string, string> = {};
  if (incomingId !== undefined) {
    headers[REQUEST_ID_HEADER] = incomingId;
  }
  const req = { headers } as unknown as Parameters<
    RequestIdMiddleware['use']
  >[0];
  const resHeaders: Record<string, string> = {};
  const res = {
    setHeader: (name: string, value: string) => {
      resHeaders[name] = value;
    },
  } as unknown as Parameters<RequestIdMiddleware['use']>[1];
  return { req, res, resHeaders };
}

describe('RequestIdMiddleware', () => {
  const middleware = new RequestIdMiddleware();

  it('generates a UUID when x-request-id is absent and sets request + response headers', () => {
    const { req, res, resHeaders } = makeReqRes();
    const next = jest.fn();
    middleware.use(req, res, next);

    const id = req.headers[REQUEST_ID_HEADER] as string;
    expect(id).toMatch(UUID_REGEX);
    expect(resHeaders[REQUEST_ID_HEADER]).toBe(id);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('preserves a valid incoming x-request-id', () => {
    const validId = 'my-valid-request-id-123';
    const { req, res, resHeaders } = makeReqRes(validId);
    const next = jest.fn();
    middleware.use(req, res, next);

    expect(req.headers[REQUEST_ID_HEADER]).toBe(validId);
    expect(resHeaders[REQUEST_ID_HEADER]).toBe(validId);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('replaces an invalid incoming x-request-id with a fresh UUID', () => {
    const invalidIds = [
      'x',
      'bad\nid-with-newline',
      'bad id with spaces!',
      '<script>alert(1)</script>',
      'a'.repeat(65),
    ];
    for (const invalidId of invalidIds) {
      const { req, res, resHeaders } = makeReqRes(invalidId);
      const next = jest.fn();
      middleware.use(req, res, next);

      const id = req.headers[REQUEST_ID_HEADER] as string;
      expect(id).not.toBe(invalidId);
      expect(id).toMatch(UUID_REGEX);
      expect(resHeaders[REQUEST_ID_HEADER]).toBe(id);
      expect(next).toHaveBeenCalledTimes(1);
    }
  });
});
