import { PrismaClient } from '@prisma/client';
import { env } from './env.js';

const globalForPrisma = globalThis as typeof globalThis & {
  __cbaPrisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.__cbaPrisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: env.effectiveDatabaseUrl,
      },
    },
    log: env.isProduction ? ['error', 'warn'] : ['error'],
  });

if (!env.isProduction) {
  globalForPrisma.__cbaPrisma = prisma;
}
