import { z } from 'zod';

export const problemSlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1, 'Problem slug is required')
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'Invalid problem slug format'),
});

export type ProblemSlugParam = z.infer<typeof problemSlugParamSchema>;
