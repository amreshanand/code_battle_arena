import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const SAFE_REQUEST_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;

/**
 * Attaches a correlation ID to every HTTP request and echoes it in X-Request-Id.
 * Accepts an inbound X-Request-Id only if it matches a safe bounded format.
 */
export const requestIdMiddleware: RequestHandler = (req, res, next) => {
  const inbound = req.header('x-request-id');
  const id =
    inbound && SAFE_REQUEST_ID_RE.test(inbound) ? inbound : randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
};
