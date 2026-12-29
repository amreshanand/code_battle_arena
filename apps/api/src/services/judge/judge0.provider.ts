import type { Language, Verdict } from '@code-battle-arena/shared';
import { z } from 'zod';
import {
  JudgeProviderError,
  truncateOutput,
  type JudgeBatchRequest,
  type JudgeBatchResult,
  type JudgeCaseResult,
  type JudgeProvider,
} from './judge.interface.js';
import { outputsMatch } from './outputCompare.js';

export interface Judge0Config {
  baseUrl: string;
  apiKey?: string;
  authHeader: string;
  pythonLangId: number;
  cppLangId: number;
}

const judge0ResultItemSchema = z.object({
  stdout: z.string().nullable().optional(),
  stderr: z.string().nullable().optional(),
  compile_output: z.string().nullable().optional(),
  message: z.string().nullable().optional(),
  time: z.union([z.string(), z.number()]).nullable().optional(),
  memory: z.number().nullable().optional(),
  status: z.object({
    id: z.number(),
    description: z.string().optional(),
  }),
});

const judge0BatchResponseSchema = z.union([
  z.array(judge0ResultItemSchema),
  z.object({ submissions: z.array(judge0ResultItemSchema) }),
]);

function encodeBase64(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64');
}

function decodeBase64(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return Buffer.from(value, 'base64').toString('utf8');
  } catch {
    return value;
  }
}

function mapStatusToVerdict(
  statusId: number,
  stdout: string | null,
  expectedOutput: string,
): Verdict {
  switch (statusId) {
    case 3: // Accepted by Judge0 (we still compare normalized output server-side)
      return outputsMatch(stdout ?? '', expectedOutput)
        ? 'ACCEPTED'
        : 'WRONG_ANSWER';
    case 4:
      return 'WRONG_ANSWER';
    case 5:
      return 'TIME_LIMIT_EXCEEDED';
    case 6:
      return 'COMPILATION_ERROR';
    case 7:
    case 8:
    case 9:
    case 10:
    case 11:
    case 12:
      return 'RUNTIME_ERROR';
    case 13:
    case 14:
      return 'JUDGE_ERROR';
    default:
      return 'JUDGE_ERROR';
  }
}

function parseTimeMs(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const seconds = typeof raw === 'number' ? raw : Number.parseFloat(raw);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  return Math.round(seconds * 1000);
}

/**
 * Judge0 CE HTTP adapter.
 * Uses base64-encoded batch submissions with strict sandbox limits:
 * network disabled, CPU/wall/memory/process/file caps enforced per test case.
 */
export class Judge0Provider implements JudgeProvider {
  public readonly name = 'judge0';
  private readonly config: Judge0Config;

  constructor(config: Judge0Config) {
    this.config = {
      ...config,
      baseUrl: config.baseUrl.replace(/\/+$/, ''),
    };
  }

  private languageId(language: Language): number {
    return language === 'PYTHON3'
      ? this.config.pythonLangId
      : this.config.cppLangId;
  }

  async executeBatch(request: JudgeBatchRequest): Promise<JudgeBatchResult> {
    if (request.testCases.length === 0) {
      throw new JudgeProviderError('No test cases provided for execution', false);
    }

    const langId = this.languageId(request.language);
    const cpuLimitSec = Math.max(0.5, request.timeLimitMs / 1000);
    const wallLimitSec = Math.max(2, cpuLimitSec * 2 + 1);
    const memoryLimitKb = Math.max(16_384, request.memoryLimitMb * 1024);

    const payload = {
      submissions: request.testCases.map((tc) => ({
        language_id: langId,
        source_code: encodeBase64(request.code),
        stdin: encodeBase64(tc.input),
        ...(tc.expectedOutput !== ''
          ? { expected_output: encodeBase64(tc.expectedOutput) }
          : {}),
        cpu_time_limit: cpuLimitSec,
        wall_time_limit: wallLimitSec,
        memory_limit: memoryLimitKb,
        enable_network: false,
        max_processes_and_or_threads: 32,
        max_file_size: 1024,
      })),
    };

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (this.config.apiKey) {
      headers[this.config.authHeader] = this.config.apiKey;
    }

    const url = `${this.config.baseUrl}/submissions/batch?base64_encoded=true&wait=true`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(request.timeoutMs),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Network error';
      throw new JudgeProviderError(`Judge0 request failed: ${msg}`, true);
    }

    if (response.status >= 500 || response.status === 429) {
      throw new JudgeProviderError(
        `Judge0 service returned HTTP ${response.status}`,
        true,
      );
    }
    if (!response.ok) {
      throw new JudgeProviderError(
        `Judge0 rejected request with HTTP ${response.status}`,
        false,
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new JudgeProviderError('Judge0 returned malformed JSON', false);
    }

    const parsed = judge0BatchResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new JudgeProviderError(
        'Judge0 response did not match expected schema',
        false,
      );
    }

    const items = Array.isArray(parsed.data)
      ? parsed.data
      : parsed.data.submissions;

    if (items.length !== request.testCases.length) {
      throw new JudgeProviderError(
        'Judge0 returned mismatched number of results',
        false,
      );
    }

    let maxTimeMs: number | null = null;
    let maxMemoryKb: number | null = null;
    let firstError: string | null = null;
    let overallVerdict: Verdict = 'ACCEPTED';
    let passedCount = 0;

    const cases: JudgeCaseResult[] = request.testCases.map((tc, index) => {
      const item = items[index]!;
      const stdout = decodeBase64(item.stdout);
      const stderr = decodeBase64(item.stderr);
      const compileOutput = decodeBase64(item.compile_output);
      const verdict = mapStatusToVerdict(
        item.status.id,
        stdout,
        tc.expectedOutput,
      );
      const passed = verdict === 'ACCEPTED';
      if (passed) passedCount++;

      const timeMs = parseTimeMs(item.time);
      if (timeMs !== null && (maxTimeMs === null || timeMs > maxTimeMs)) {
        maxTimeMs = timeMs;
      }
      const memKb =
        typeof item.memory === 'number' && Number.isFinite(item.memory)
          ? Math.round(item.memory)
          : null;
      if (memKb !== null && (maxMemoryKb === null || memKb > maxMemoryKb)) {
        maxMemoryKb = memKb;
      }

      if (!passed && overallVerdict === 'ACCEPTED') {
        overallVerdict = verdict;
      }
      if (!firstError && !passed) {
        if (verdict === 'COMPILATION_ERROR') {
          firstError = truncateOutput(compileOutput ?? item.message);
        } else if (verdict === 'RUNTIME_ERROR') {
          firstError = truncateOutput(stderr ?? item.message);
        } else if (verdict === 'TIME_LIMIT_EXCEEDED') {
          firstError = 'Time limit exceeded';
        } else if (verdict === 'JUDGE_ERROR') {
          firstError = truncateOutput(item.message ?? 'Judge execution error');
        }
      }

      return {
        orderIndex: tc.orderIndex,
        passed,
        verdict,
        stdout: truncateOutput(stdout),
        stderr: truncateOutput(stderr),
        compileOutput: truncateOutput(compileOutput),
        executionTimeMs: timeMs,
        memoryKb: memKb,
      };
    });

    return {
      verdict: overallVerdict,
      passed: passedCount,
      total: request.testCases.length,
      cases,
      executionTimeMs: maxTimeMs,
      memoryKb: maxMemoryKb,
      errorMessage: firstError,
    };
  }
}
