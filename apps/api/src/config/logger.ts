import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level: env.isTest ? 'silent' : env.LOG_LEVEL,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'passwordHash',
      'token',
      'refreshToken',
      'accessToken',
      'jwt',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'code-battle-arena-api',
    env: env.NODE_ENV,
  },
});
