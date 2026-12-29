import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../../../..');

dotenv.config({ path: path.join(repoRoot, '.env') });

const booleanFromEnv = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true');

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.string().url('DATABASE_URL must be a valid connection URL'),
    TEST_DATABASE_URL: z.string().url().optional(),
    CORS_ALLOWED_ORIGINS: z.string().min(1).default('http://localhost:5173'),
    JWT_ACCESS_SECRET: z
      .string()
      .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(86400)
      .default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce
      .number()
      .int()
      .min(1)
      .max(90)
      .default(7),
    COOKIE_SECURE: booleanFromEnv.optional(),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_DOMAIN: z.string().optional(),
    BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
    RATE_LIMIT_AUTH_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(900_000),
    RATE_LIMIT_AUTH_MAX: z.coerce.number().int().min(1).default(20),
    RATE_LIMIT_PASSWORD_RESET_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(900_000),
    RATE_LIMIT_PASSWORD_RESET_MAX: z.coerce.number().int().min(1).default(5),
    RATE_LIMIT_EMAIL_VERIFY_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(900_000),
    RATE_LIMIT_EMAIL_VERIFY_MAX: z.coerce.number().int().min(1).default(5),
    EMAIL_PROVIDER: z.enum(['console', 'test', 'unconfigured']).optional(),
    APP_BASE_URL: z.string().url().default('http://localhost:5173'),
    PASSWORD_RESET_TTL_MINUTES: z.coerce
      .number()
      .int()
      .min(5)
      .max(1440)
      .default(30),
    EMAIL_VERIFICATION_TTL_HOURS: z.coerce
      .number()
      .int()
      .min(1)
      .max(168)
      .default(24),
    RATE_LIMIT_ROOM_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(900_000),
    RATE_LIMIT_ROOM_MAX: z.coerce.number().int().min(1).default(60),
    RATE_LIMIT_JUDGE_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(60_000),
    RATE_LIMIT_JUDGE_MAX: z.coerce.number().int().min(1).default(30),
    RATE_LIMIT_AI_WINDOW_MS: z.coerce.number().int().min(1000).default(60_000),
    RATE_LIMIT_AI_MAX: z.coerce.number().int().min(1).default(15),
    AI_PROVIDER: z.enum(['auto', 'gemini', 'mock']).default('auto'),
    GEMINI_API_KEY: z.string().optional(),
    GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
    RATE_LIMIT_SOCKET_WINDOW_MS: z.coerce
      .number()
      .int()
      .min(1000)
      .default(900_000),
    RATE_LIMIT_SOCKET_MAX: z.coerce.number().int().min(1).default(120),
    ROOM_WAITING_TTL_MINUTES: z.coerce.number().int().min(1).max(1440).default(30),
    MATCH_COUNTDOWN_SECONDS: z.coerce.number().int().min(1).max(30).default(5),
    MATCH_DURATION_MINUTES: z.coerce.number().int().min(1).max(180).default(15),
    MATCH_DISCONNECT_GRACE_SECONDS: z.coerce
      .number()
      .int()
      .min(1)
      .max(600)
      .default(60),
    MATCH_TIMER_HEARTBEAT_SECONDS: z.coerce
      .number()
      .int()
      .min(1)
      .max(60)
      .default(15),
    JUDGE_PROVIDER: z.enum(['mock', 'judge0']).default('mock'),
    JUDGE0_BASE_URL: z.string().url().optional(),
    JUDGE0_API_KEY: z.string().optional(),
    JUDGE0_AUTH_HEADER: z.string().default('X-Auth-Token'),
    JUDGE0_PYTHON_LANG_ID: z.coerce.number().int().positive().default(71),
    JUDGE0_CPP_LANG_ID: z.coerce.number().int().positive().default(54),
    JUDGE_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
    JUDGE_MAX_QUEUE_SIZE: z.coerce.number().int().min(1).max(500).default(100),
    JUDGE_TIMEOUT_MS: z.coerce.number().int().min(500).max(120_000).default(30_000),
    FINALIZATION_GRACE_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(120_000)
      .default(30_000),
    MAX_CODE_BYTES: z.coerce.number().int().min(1).max(262_144).default(65_536),
    MAX_SUBMISSIONS_PER_MATCH: z.coerce.number().int().min(1).max(200).default(20),
    RUN_COOLDOWN_MS: z.coerce.number().int().min(0).max(60_000).default(2000),
    SUBMIT_COOLDOWN_MS: z.coerce.number().int().min(0).max(60_000).default(3000),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (data.COOKIE_SECURE === false) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true in production',
        });
      }
      if (data.BCRYPT_ROUNDS < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['BCRYPT_ROUNDS'],
          message: 'BCRYPT_ROUNDS must be at least 10 in production',
        });
      }
      if (data.JUDGE_PROVIDER === 'mock') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JUDGE_PROVIDER'],
          message:
            'JUDGE_PROVIDER cannot be "mock" in production; configure isolated Judge0',
        });
      }
      if (data.EMAIL_PROVIDER === 'console' || data.EMAIL_PROVIDER === 'test') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['EMAIL_PROVIDER'],
          message:
            'EMAIL_PROVIDER cannot be "console" or "test" in production',
        });
      }
    }
    if (data.JUDGE_PROVIDER === 'judge0' && !data.JUDGE0_BASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JUDGE0_BASE_URL'],
        message: 'JUDGE0_BASE_URL is required when JUDGE_PROVIDER=judge0',
      });
    }
    if (data.COOKIE_SAME_SITE === 'none' && data.COOKIE_SECURE === false) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE is none',
      });
    }
    if (data.NODE_ENV === 'test' && !data.TEST_DATABASE_URL && !data.DATABASE_URL.includes('test')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['TEST_DATABASE_URL'],
        message:
          'TEST_DATABASE_URL must be set (or DATABASE_URL must point to a test DB) when NODE_ENV=test',
      });
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  throw new Error(`Invalid environment configuration:\n${issues}`);
}

const raw = parsed.data;

const allowedOrigins = raw.CORS_ALLOWED_ORIGINS.split(',')
  .map((origin) => origin.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (allowedOrigins.length === 0) {
  throw new Error(
    'Invalid environment configuration: CORS_ALLOWED_ORIGINS must contain at least one origin',
  );
}

for (const origin of allowedOrigins) {
  if (origin === '*') {
    throw new Error(
      'Invalid environment configuration: wildcard CORS origin "*" is not allowed',
    );
  }
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new Error(
      `Invalid environment configuration: invalid origin "${origin}" in CORS_ALLOWED_ORIGINS`,
    );
  }
}

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === 'production',
  isTest: raw.NODE_ENV === 'test',
  appBaseUrl: raw.APP_BASE_URL.replace(/\/+$/, ''),
  effectiveEmailProvider:
    raw.EMAIL_PROVIDER ??
    (raw.NODE_ENV === 'production'
      ? 'unconfigured'
      : raw.NODE_ENV === 'test'
        ? 'test'
        : 'console'),
  effectiveAiProvider: (raw.AI_PROVIDER === 'auto'
    ? raw.NODE_ENV === 'test'
      ? 'mock'
      : raw.GEMINI_API_KEY && raw.GEMINI_API_KEY.trim().length > 0
        ? 'gemini'
        : 'mock'
    : raw.AI_PROVIDER) as 'gemini' | 'mock',
  cookieSecure: raw.COOKIE_SECURE ?? raw.NODE_ENV === 'production',
  cookieDomain:
    raw.COOKIE_DOMAIN && raw.COOKIE_DOMAIN.trim().length > 0
      ? raw.COOKIE_DOMAIN.trim()
      : undefined,
  allowedOrigins,
  effectiveDatabaseUrl:
    raw.NODE_ENV === 'test' && raw.TEST_DATABASE_URL
      ? raw.TEST_DATABASE_URL
      : raw.DATABASE_URL,
};

export type AppEnv = typeof env;
