import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export const authRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
  limit: env.isTest ? 1000 : env.RATE_LIMIT_AUTH_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many authentication attempts. Please try again later.',
    },
  },
});

export const refreshRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS,
  limit: env.isTest ? 1000 : Math.max(env.RATE_LIMIT_AUTH_MAX * 3, 60),
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many session refresh requests. Please try again later.',
    },
  },
});

export const passwordResetRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_PASSWORD_RESET_WINDOW_MS,
  limit: env.isTest ? 1000 : env.RATE_LIMIT_PASSWORD_RESET_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many password reset requests. Please try again later.',
    },
  },
});

export const roomRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_ROOM_WINDOW_MS,
  limit: env.isTest ? 1000 : env.RATE_LIMIT_ROOM_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many room requests. Please try again shortly.',
    },
  },
});

/**
 * Per-user limiter for code execution routes (/run and /submit) so two players
 * sharing the same NAT/office IP do not exhaust each other's quota.
 */
export const judgeRateLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_JUDGE_WINDOW_MS,
  limit: env.isTest ? 1000 : env.RATE_LIMIT_JUDGE_MAX,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) =>
    req.user?.id ? `user:${req.user.id}` : `ip:${req.ip ?? 'unknown'}`,
  message: {
    ok: false,
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many code execution requests. Please slow down.',
    },
  },
});
