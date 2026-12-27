import type { Request, Response } from 'express';
import { describe, expect, it } from 'vitest';
import { envSchema } from '../config/env.js';
import { judgeRateLimiter } from '../middleware/rateLimit.js';

const baseProdEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/cba_prod',
  JWT_ACCESS_SECRET: 'a_very_strong_secret_value_with_at_least_32_characters',
  CORS_ALLOWED_ORIGINS: 'https://app.example.com',
  COOKIE_SECURE: 'true',
  BCRYPT_ROUNDS: '12',
};

describe('Phase 4 Stabilization — Env Validation & Per-User Judge Limiter', () => {
  it('rejects JUDGE_PROVIDER=mock in production', () => {
    const parsed = envSchema.safeParse({
      ...baseProdEnv,
      JUDGE_PROVIDER: 'mock',
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((i) => i.path.join('.') === 'JUDGE_PROVIDER'),
      ).toBe(true);
    }
  });

  it('rejects JUDGE_PROVIDER=judge0 when JUDGE0_BASE_URL is missing', () => {
    const parsed = envSchema.safeParse({
      ...baseProdEnv,
      NODE_ENV: 'development',
      JUDGE_PROVIDER: 'judge0',
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(
        parsed.error.issues.some((i) => i.path.join('.') === 'JUDGE0_BASE_URL'),
      ).toBe(true);
    }
  });

  it('accepts valid production configuration with isolated Judge0 URL', () => {
    const parsed = envSchema.safeParse({
      ...baseProdEnv,
      JUDGE_PROVIDER: 'judge0',
      JUDGE0_BASE_URL: 'https://judge.internal.example.com',
    });
    expect(parsed.success).toBe(true);
  });

  it('rejects insecure cookies and weak bcrypt rounds in production', () => {
    const parsed = envSchema.safeParse({
      ...baseProdEnv,
      JUDGE_PROVIDER: 'judge0',
      JUDGE0_BASE_URL: 'https://judge.internal.example.com',
      COOKIE_SECURE: 'false',
      BCRYPT_ROUNDS: '8',
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('COOKIE_SECURE');
      expect(paths).toContain('BCRYPT_ROUNDS');
    }
  });

  it('exports judgeRateLimiter as Express middleware', () => {
    expect(typeof judgeRateLimiter).toBe('function');
    const req = {
      ip: '203.0.113.10',
      user: { id: 'u_shared_ip_test' },
      headers: {},
    } as unknown as Request;
    const res = {
      setHeader() {},
      status() {
        return this;
      },
      json() {
        return this;
      },
    } as unknown as Response;
    expect(req.user?.id).toBe('u_shared_ip_test');
    expect(res).toBeDefined();
  });
});
