import { z } from 'zod';

export const matchHistoryOutcomeSchema = z.enum(['WIN', 'LOSS', 'DRAW']);

export const matchHistoryStatusFilterSchema = z.enum([
  'WAITING',
  'COUNTDOWN',
  'LIVE',
  'FINISHED',
  'CANCELLED',
  'EXPIRED',
]);

export const listMatchHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  status: matchHistoryStatusFilterSchema.optional(),
  outcome: matchHistoryOutcomeSchema.optional(),
});

export type ListMatchHistoryQuery = z.infer<typeof listMatchHistoryQuerySchema>;
