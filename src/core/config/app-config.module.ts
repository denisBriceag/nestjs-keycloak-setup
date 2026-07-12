import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { validateEnv } from './env.validation';
import { databaseConfig } from './configs/database.config';
import { redisConfig } from './configs/redis.config';
import { keycloakConfig } from './configs/keycloak.config';
import { authConfig } from './configs/auth.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      ignoreEnvFile: process.env.NODE_ENV === 'production',
      validate: validateEnv,
      load: [databaseConfig, redisConfig, keycloakConfig, authConfig],
    }),
  ],
})
export class AppConfigModule {}
