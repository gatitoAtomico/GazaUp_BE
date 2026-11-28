import 'dotenv/config';

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? 'development',
  PORT: Number(process.env.PORT ?? 3000),
  // MongoDB Atlas connection string, set in .env
  MONGODB_URI: process.env.MONGODB_URI ?? '',
  // Secret used to sign JWTs, set in .env
  SECRET: process.env.SECRET ?? '',
} as const;
