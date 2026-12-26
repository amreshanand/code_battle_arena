import type { Language, Verdict } from '@code-battle-arena/shared';

export interface JudgeCaseInput {
  orderIndex: number;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

export interface JudgeBatchRequest {
  language: Language;
  code: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  testCases: JudgeCaseInput[];
  timeoutMs: number;
}

export interface JudgeCaseResult {
  orderIndex: number;
  passed: boolean;
  verdict: Verdict;
  stdout: string | null;
  stderr: string | null;
  compileOutput: string | null;
  executionTimeMs: number | null;
  memoryKb: number | null;
}

export interface JudgeBatchResult {
  verdict: Verdict;
  passed: number;
  total: number;
  cases: JudgeCaseResult[];
  executionTimeMs: number | null;
  memoryKb: number | null;
  errorMessage: string | null;
}

export interface JudgeProvider {
  readonly name: string;
  executeBatch(request: JudgeBatchRequest): Promise<JudgeBatchResult>;
}

export class JudgeProviderError extends Error {
  public readonly retryable: boolean;

  constructor(message: string, retryable = false) {
    super(message);
    this.name = 'JudgeProviderError';
    this.retryable = retryable;
  }
}

export function truncateOutput(
  value: string | null | undefined,
  maxLength = 2000,
): string | null {
  if (!value) return null;
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength)}\n...[truncated]`;
}
