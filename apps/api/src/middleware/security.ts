import cors from 'cors';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../utils/tokens.js';

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export const securityHeaders = helmet({
  contentSecurityPolicy: env.isProduction
    ? {
        directives: {
          defaultSrc: ["'self'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
          objectSrc: ["'none'"],
        },
      }
    : false,
  crossOriginEmbedderPolicy: false,
});

export const corsMiddleware = cors({
  origin(origin, callback) {
    // Allow non-browser requests without an Origin header (e.g. curl/health checks/tests)
    if (!origin) {
      callback(null, true);
      return;
    }
    const normalized = origin.replace(/\/+$/, '');
    if (env.allowedOrigins.includes(normalized)) {
      callback(null, true);
      return;
    }
    callback(
      new AppError(403, 'CORS_ORIGIN_DENIED', 'Origin is not allowed by CORS'),
    );
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

export const csrfOriginProtection: RequestHandler = (req, _res, next) => {
  if (!STATE_CHANGING_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  if (originHeader) {
    const normalizedOrigin = originHeader.replace(/\/+$/, '');
    if (!env.allowedOrigins.includes(normalizedOrigin)) {
      next(
        new AppError(
          403,
          'CSRF_ORIGIN_DENIED',
          'Cross-site request origin is not allowed',
        ),
      );
      return;
    }
    next();
    return;
  }

  if (refererHeader) {
    try {
      const refererOrigin = new URL(refererHeader).origin;
      if (!env.allowedOrigins.includes(refererOrigin)) {
        next(
          new AppError(
            403,
            'CSRF_ORIGIN_DENIED',
            'Cross-site request referer is not allowed',
          ),
        );
        return;
      }
      next();
      return;
    } catch {
      next(
        new AppError(403, 'CSRF_ORIGIN_DENIED', 'Invalid request referer'),
      );
      return;
    }
  }

  const hasAuthCookie = Boolean(
    req.cookies?.[ACCESS_COOKIE_NAME] || req.cookies?.[REFRESH_COOKIE_NAME],
  );
  if (env.isProduction && hasAuthCookie) {
    next(
      new AppError(
        403,
        'CSRF_ORIGIN_REQUIRED',
        'Origin header is required for authenticated cookie requests',
      ),
    );
    return;
  }

  next();
};
