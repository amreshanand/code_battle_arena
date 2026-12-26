import { env } from '../config/env.js';

export interface SocketRateLimitConfig {
  windowMs: number;
  max: number;
}

interface WindowState {
  count: number;
  resetAt: number;
}

export function defaultSocketRateLimitConfig(): SocketRateLimitConfig {
  return {
    windowMs: env.RATE_LIMIT_SOCKET_WINDOW_MS,
    max: env.isTest ? 1000 : env.RATE_LIMIT_SOCKET_MAX,
  };
}

/**
 * In-memory fixed-window limiter for authenticated Socket.IO control events.
 * Single-instance V1 design; no Redis dependency.
 */
export function createSocketRateLimiter(config: SocketRateLimitConfig) {
  const buckets = new Map<string, WindowState>();

  return function consume(userId: string): {
    allowed: boolean;
    retryAfterMs: number;
  } {
    const now = Date.now();
    let state = buckets.get(userId);

    if (!state || state.resetAt <= now) {
      // Bound memory if many distinct users connect over time.
      if (buckets.size > 1000) {
        for (const [key, value] of buckets) {
          if (value.resetAt <= now) buckets.delete(key);
        }
      }
      state = { count: 0, resetAt: now + config.windowMs };
      buckets.set(userId, state);
    }

    if (state.count >= config.max) {
      return { allowed: false, retryAfterMs: Math.max(state.resetAt - now, 1000) };
    }

    state.count++;
    return { allowed: true, retryAfterMs: 0 };
  };
}
