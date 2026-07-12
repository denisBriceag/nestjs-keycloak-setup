import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';

import type { Redis } from 'ioredis';

export const REDIS_CLIENT = 'REDIS_CLIENT';

@Injectable()
export class RedisService implements OnModuleDestroy {
  constructor(@Inject(REDIS_CLIENT) private readonly _client: Redis) {}

  get(key: string): Promise<string | null> {
    return this._client.get(key);
  }

  async setex(key: string, ttlSeconds: number, value: string): Promise<void> {
    await this._client.setex(key, ttlSeconds, value);
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length > 0) await this._client.del(...keys);
  }

  async exists(key: string): Promise<boolean> {
    return (await this._client.exists(key)) === 1;
  }

  ping(): Promise<string> {
    return this._client.ping();
  }

  /**
   * NX: set the TTL only when none exists — atomic against crashes between INCR and EXPIRE.
   * */
  async incrWithWindow(key: string, windowSeconds: number): Promise<number> {
    const value = await this._client.incr(key);

    await this._client.expire(key, windowSeconds, 'NX');

    return value;
  }

  async onModuleDestroy(): Promise<void> {
    await this._client.quit();
  }
}
