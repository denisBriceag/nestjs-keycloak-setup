import { registerAs } from '@nestjs/config';

export const REDIS_CONFIG_KEY = 'redis';

export const redisConfig = registerAs(REDIS_CONFIG_KEY, () => ({
  host: process.env.REDIS_HOST as string,
  port: Number(process.env.REDIS_PORT ?? 6379),
  password: process.env.REDIS_PASSWORD || undefined,
}));
