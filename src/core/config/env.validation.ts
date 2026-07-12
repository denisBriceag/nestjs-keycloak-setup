import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export enum NodeEnv {
  Development = 'development',
  Production = 'production',
  Test = 'test',
}

const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
const toBool = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

export class EnvironmentVariables {
  @IsOptional()
  @IsEnum(NodeEnv)
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL: string;

  @IsString()
  @IsNotEmpty()
  REDIS_HOST: string;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(65535)
  REDIS_PORT = 6379;

  @IsOptional()
  @IsString()
  REDIS_PASSWORD?: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_BASE_URL: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_ISSUER_URL: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_REALM: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_AUTH_CLIENT_ID: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_AUTH_CLIENT_SECRET: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_ADMIN_CLIENT_ID: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_ADMIN_CLIENT_SECRET: string;

  @IsString()
  @IsNotEmpty()
  KEYCLOAK_HEALTH_URL: string;

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE: string;

  @Transform(toBool)
  @IsBoolean()
  AUTH_ACCESS_TOKEN_DENYLIST_ENABLED = true;

  @Transform(toInt)
  @IsInt()
  @Min(0)
  AUTH_USER_CONTEXT_CACHE_TTL_SECONDS = 60;

  @Transform(toBool)
  @IsBoolean()
  AUTH_ALLOW_ADMIN_PUBLIC_SIGNUP = false;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_SIGN_IN_MAX_FAILURES = 5;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_SIGN_IN_FAILURE_WINDOW_SECONDS = 600;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_LOCKOUT_SECONDS = 600;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_SIGN_IN_MAX_PER_IP_PER_MINUTE = 10;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_SIGN_UP_MAX_PER_IP_PER_MINUTE = 3;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_SIGN_UP_MAX_PER_IP_PER_HOUR = 10;

  @Transform(toBool)
  @IsBoolean()
  TRUST_PROXY = false;

  @IsOptional()
  @IsString()
  ALLOWED_ORIGINS?: string;
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: false,
    exposeDefaultValues: true,
  });
  const errors = validateSync(validated, {
    skipMissingProperties: false,
    whitelist: true,
  });

  if (errors.length > 0) {
    const details = errors
      .map(
        (e) =>
          `${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`,
      )
      .join('\n');

    throw new Error(`Environment validation failed:\n${details}`);
  }
  return validated;
}
