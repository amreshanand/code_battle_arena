import { z } from 'zod';
import { DIFFICULTIES, LANGUAGES, MATCH_STATUSES, USER_ROLES } from '../enums.js';

export const adminPaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminUsersQuerySchema = adminPaginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  suspended: z.enum(['true', 'false']).optional(),
});

export const adminMatchesQuerySchema = adminPaginationQuerySchema.extend({
  status: z.enum(MATCH_STATUSES).optional(),
});

export const adminUpdateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
});

export const adminUpdateUserSuspensionSchema = z.object({
  isSuspended: z.boolean(),
  reason: z.string().trim().max(255).optional(),
});

const problemExampleSchema = z.object({
  input: z.string(),
  output: z.string(),
  explanation: z.string().optional(),
});

const starterCodeSchema = z.object({
  PYTHON3: z.string().max(16_384),
  CPP17: z.string().max(16_384),
});

export const adminCreateProblemSchema = z.object({
  title: z.string().trim().min(3).max(120),
  slug: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case'),
  statement: z.string().trim().min(10).max(50_000),
  inputFormat: z.string().trim().min(1).max(10_000),
  outputFormat: z.string().trim().min(1).max(10_000),
  constraints: z.string().trim().min(1).max(10_000),
  difficulty: z.enum(DIFFICULTIES),
  timeLimitMs: z.coerce.number().int().min(500).max(10_000).default(2000),
  memoryLimitMb: z.coerce.number().int().min(32).max(512).default(256),
  supportedLanguages: z.array(z.enum(LANGUAGES)).min(1).default(['PYTHON3', 'CPP17']),
  starterCode: starterCodeSchema,
  examples: z.array(problemExampleSchema).min(1).max(10),
});

export const adminUpdateProblemSchema = adminCreateProblemSchema.partial();

export const adminCreateTestCaseSchema = z.object({
  orderIndex: z.coerce.number().int().min(0).max(500),
  input: z.string().max(100_000),
  expectedOutput: z.string().max(100_000),
  isHidden: z.boolean().default(true),
  points: z.coerce.number().int().min(1).max(100).default(1),
});

export const adminUpdateTestCaseSchema = adminCreateTestCaseSchema.partial();

export const adminIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminMatchesQuery = z.infer<typeof adminMatchesQuerySchema>;
export type AdminCreateProblemInput = z.infer<typeof adminCreateProblemSchema>;
export type AdminUpdateProblemInput = z.infer<typeof adminUpdateProblemSchema>;
export type AdminCreateTestCaseInput = z.infer<typeof adminCreateTestCaseSchema>;
export type AdminUpdateTestCaseInput = z.infer<typeof adminUpdateTestCaseSchema>;
