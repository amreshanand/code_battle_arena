import type { ApiResponse, HealthResponse } from '@code-battle-arena/shared';
import { Router } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';

export const healthRouter = Router();

healthRouter.get('/', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    const body: ApiResponse<HealthResponse> = {
      ok: true,
      data: {
        status: 'ok',
        database: 'connected',
        judgeProvider: env.JUDGE_PROVIDER,
        timestamp: new Date().toISOString(),
      },
    };
    res.status(200).json(body);
  } catch {
    const body: ApiResponse<HealthResponse> = {
      ok: true,
      data: {
        status: 'degraded',
        database: 'disconnected',
        judgeProvider: env.JUDGE_PROVIDER,
        timestamp: new Date().toISOString(),
      },
    };
    res.status(503).json(body);
  }
});
