import { registerAs } from '@nestjs/config';

export const DATABASE_CONFIG_KEY = 'database';

export const databaseConfig = registerAs(DATABASE_CONFIG_KEY, () => ({
  url: process.env.DATABASE_URL as string,
}));
