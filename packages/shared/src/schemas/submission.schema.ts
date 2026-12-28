import { z } from 'zod';
import { LANGUAGES } from '../enums.js';

export const MAX_CODE_BYTES = 65_536;
export const MAX_CUSTOM_INPUT_BYTES = 16_384;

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

export const runCustomInputSchema = z
  .object({
    language: languageSchema,
    code: codeStringSchema,
    stdin: z
      .string()
      .default('')
      .refine(
        (val) => new TextEncoder().encode(val).length <= MAX_CUSTOM_INPUT_BYTES,
        `Custom input must not exceed ${MAX_CUSTOM_INPUT_BYTES} bytes (16 KB)`,
      ),
  })
  .strict();

export type CustomRunStatus =
  | 'EXECUTED'
  | 'COMPILATION_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT_EXCEEDED'
  | 'MEMORY_LIMIT_EXCEEDED'
  | 'JUDGE_ERROR';

export interface CustomRunResponse {
  status: CustomRunStatus;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  executionTime: number | null;
  memoryUsed: number | null;
  errorMessage: string | null;
}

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
export type RunCustomInput = z.infer<typeof runCustomInputSchema>;
export type SubmitCodeInput = z.infer<typeof submitCodeSchema>;
