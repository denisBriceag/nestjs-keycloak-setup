import { Global, Module } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';

import Redis from 'ioredis';

import { REDIS_CLIENT, RedisService } from './redis.service';
import { redisConfig } from '../config/configs/redis.config';

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [redisConfig.KEY],
      useFactory: (config: ConfigType<typeof redisConfig>) =>
        new Redis({
          host: config.host,
          port: config.port,
          password: config.password,
          maxRetriesPerRequest: 2,
        }),
    },
    RedisService,
  ],
  exports: [REDIS_CLIENT, RedisService],
})
export class RedisModule {}
