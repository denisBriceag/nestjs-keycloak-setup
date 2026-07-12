import { RedisService } from './redis.service';

describe('RedisService', () => {
  let client: {
    get: jest.Mock;
    setex: jest.Mock;
    del: jest.Mock;
    exists: jest.Mock;
    ping: jest.Mock;
    incr: jest.Mock;
    expire: jest.Mock;
    quit: jest.Mock;
  };
  let service: RedisService;

  beforeEach(() => {
    client = {
      get: jest.fn(),
      setex: jest.fn(),
      del: jest.fn(),
      exists: jest.fn(),
      ping: jest.fn().mockResolvedValue('PONG'),
      incr: jest.fn(),
      expire: jest.fn(),
      quit: jest.fn(),
    };
    service = new RedisService(client as never);
  });

  it('always calls expire with NX so the window is set atomically', async () => {
    client.incr.mockResolvedValueOnce(1);
    await expect(service.incrWithWindow('k', 60)).resolves.toBe(1);
    expect(client.expire).toHaveBeenCalledWith('k', 60, 'NX');

    client.expire.mockClear();
    client.incr.mockResolvedValueOnce(2);
    await expect(service.incrWithWindow('k', 60)).resolves.toBe(2);
    expect(client.expire).toHaveBeenCalledWith('k', 60, 'NX');
  });

  it('maps exists to a boolean', async () => {
    client.exists.mockResolvedValueOnce(1);
    await expect(service.exists('k')).resolves.toBe(true);
    client.exists.mockResolvedValueOnce(0);
    await expect(service.exists('k')).resolves.toBe(false);
  });

  it('quits the client on module destroy', async () => {
    await service.onModuleDestroy();
    expect(client.quit).toHaveBeenCalled();
  });
});
