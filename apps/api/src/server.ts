import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { reconcileMatches } from './services/match-engine/matchEngine.js';
import { setSocketServer } from './sockets/presence.js';
import { attachSocketServer } from './sockets/socketServer.js';

async function bootstrap() {
  await prisma.$connect();
  logger.info('Connected to PostgreSQL');

  const app = createApp();
  const server = http.createServer(app);
  const { io, stopExpirySweep } = attachSocketServer(server);

  // Startup reconciliation: recover overdue countdowns, live timeouts,
  // disconnect forfeits, and stale waiting rooms left behind by a prior process.
  const reconciled = await reconcileMatches();
  if (
    reconciled.started > 0 ||
    reconciled.timedOut > 0 ||
    reconciled.forfeited > 0 ||
    reconciled.expiredWaiting > 0
  ) {
    logger.info(reconciled, 'Reconciled overdue match lifecycle transitions');
  }

  server.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'API server listening');
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Graceful shutdown initiated');
    stopExpirySweep();
    io.close(() => {
      setSocketServer(null);
    });
    server.close(async (closeErr) => {
      if (closeErr) {
        logger.error({ err: closeErr }, 'Error closing HTTP server');
      }
      await prisma.$disconnect();
      logger.info('Shutdown complete');
      process.exit(closeErr ? 1 : 0);
    });

    setTimeout(() => {
      logger.error('Forced shutdown after timeout');
      process.exit(1);
    }, 10_000).unref();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start API server');
  process.exit(1);
});
