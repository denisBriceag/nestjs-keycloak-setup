import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';

import { AppConfigModule } from '@core/config/app-config.module';
import { DatabaseModule } from '@core/database/database.module';
import { RedisModule } from '@core/redis/redis.module';
import { HealthModule } from '@core/health/health.module';

import { UsersModule } from '@modules/users/users.module';

import { AuthModule } from '@auth/auth.module';

import { AppExceptionFilter } from '@common/filters/app-exception.filter';
import { TypeOrmExceptionFilter } from '@common/filters/typeorm-exception.filter';
import { RequestIdMiddleware } from '@common/middleware/request-id.middleware';

@Module({
  imports: [
    AppConfigModule,
    ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 100 }]),
    DatabaseModule,
    RedisModule,
    UsersModule,
    AuthModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AppExceptionFilter },
    /**
     * TypeOrmExceptionFilter must stay AFTER AppExceptionFilter: Nest collects
     * global filters in registration order and then calls filters.reverse().
     *
     * so the LAST-registered
     * filter is checked FIRST. AppExceptionFilter is @Catch() (catch-all), so the
     * TypeORM filter must be last here to win for TypeORM errors.
     * */
    { provide: APP_FILTER, useClass: TypeOrmExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
