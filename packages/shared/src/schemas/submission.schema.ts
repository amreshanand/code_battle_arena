import { z } from 'zod';
import { LANGUAGES } from '../enums.js';

export const MAX_CODE_BYTES = 65_536;

export const codeStringSchema = z
  .string()
  .min(1, 'Source code cannot be empty')
  .refine((val) => val.trim().length > 0, 'Source code cannot be whitespace only')
  .refine(
    (val) => new TextEncoder().encode(val).length <= MAX_CODE_BYTES,
    `Source code must not exceed ${MAX_CODE_BYTES} bytes (64 KB)`,
  );

export const languageSchema = z.enum(LANGUAGES);

export const runCodeSchema = z.object({
  language: languageSchema,
  code: codeStringSchema,
});

export const submitCodeSchema = z.object({
  language: languageSchema,
  code: codeStringSchema,
  clientRequestId: z
    .string()
    .trim()
    .min(1, 'clientRequestId cannot be empty')
    .max(64, 'clientRequestId must be at most 64 characters')
    .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid clientRequestId format')
    .optional(),
});

export type RunCodeInput = z.infer<typeof runCodeSchema>;
export type SubmitCodeInput = z.infer<typeof submitCodeSchema>;
