import { z } from 'zod';
import {
  DIFFICULTIES,
  LANGUAGES,
  MATCH_STATUSES,
  USER_ROLES,
  VERDICTS,
} from '../enums.js';

export const adminPaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminUsersQuerySchema = adminPaginationQuerySchema.extend({
  search: z.string().trim().max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  suspended: z.enum(['true', 'false']).optional(),
  verified: z.enum(['true', 'false']).optional(),
  sort: z.enum(['createdAt', 'matches', 'submissions']).optional(),
});

export const adminBulkUserActionSchema = z.object({
  userIds: z.array(z.string().trim().min(1).max(64)).min(1).max(50),
  action: z.enum(['SUSPEND', 'UNSUSPEND', 'REVOKE_SESSIONS']),
  reason: z.string().trim().max(255).optional(),
});

export const adminForceDrawSchema = z.object({
  reason: z.string().trim().max(255).optional(),
});

export const adminMatchesQuerySchema = adminPaginationQuerySchema.extend({
  status: z.enum(MATCH_STATUSES).optional(),
  search: z.string().trim().max(32).optional(),
});

export const adminSubmissionsQuerySchema = adminPaginationQuerySchema.extend({
  verdict: z.enum(VERDICTS).optional(),
  language: z.enum(LANGUAGES).optional(),
  search: z.string().trim().max(100).optional(),
});

export const adminAuditLogsQuerySchema = adminPaginationQuerySchema.extend({
  action: z.string().trim().max(80).optional(),
  targetType: z.string().trim().max(40).optional(),
  search: z.string().trim().max(100).optional(),
  from: z.string().trim().max(40).optional(),
  to: z.string().trim().max(40).optional(),
});

export const adminCloneProblemSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Slug must be lowercase kebab-case')
    .optional(),
  title: z.string().trim().min(3).max(120).optional(),
});

export const adminDryRunSchema = z.object({
  language: z.enum(LANGUAGES),
  code: z.string().min(1).max(65_536),
});

export const adminUserSessionParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
  sessionId: z.string().trim().min(1).max(64),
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

export const adminBulkTestCasesSchema = z.object({
  testCases: z.array(adminCreateTestCaseSchema).min(1).max(100),
});

export const adminIdParamSchema = z.object({
  id: z.string().trim().min(1).max(64),
});

export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminMatchesQuery = z.infer<typeof adminMatchesQuerySchema>;
export type AdminSubmissionsQuery = z.infer<typeof adminSubmissionsQuerySchema>;
export type AdminAuditLogsQuery = z.infer<typeof adminAuditLogsQuerySchema>;
export type AdminCreateProblemInput = z.infer<typeof adminCreateProblemSchema>;
export type AdminUpdateProblemInput = z.infer<typeof adminUpdateProblemSchema>;
export type AdminCreateTestCaseInput = z.infer<typeof adminCreateTestCaseSchema>;
export type AdminUpdateTestCaseInput = z.infer<typeof adminUpdateTestCaseSchema>;
export type AdminBulkTestCasesInput = z.infer<typeof adminBulkTestCasesSchema>;
export type AdminCloneProblemInput = z.infer<typeof adminCloneProblemSchema>;
export type AdminDryRunInput = z.infer<typeof adminDryRunSchema>;
export type AdminBulkUserActionInput = z.infer<typeof adminBulkUserActionSchema>;
export type AdminForceDrawInput = z.infer<typeof adminForceDrawSchema>;
