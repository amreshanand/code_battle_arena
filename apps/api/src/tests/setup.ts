import { beforeAll, afterAll } from 'vitest';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';

beforeAll(async () => {
  if (!env.effectiveDatabaseUrl.includes('code_battle_arena_test')) {
    throw new Error(
      `Refusing to run API tests against non-test database: ${env.effectiveDatabaseUrl}`,
    );
  }
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});
