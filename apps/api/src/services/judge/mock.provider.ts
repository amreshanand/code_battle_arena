import type { Verdict } from '@code-battle-arena/shared';
import {
  JudgeProviderError,
  type JudgeBatchRequest,
  type JudgeBatchResult,
  type JudgeCaseResult,
  type JudgeProvider,
} from './judge.interface.js';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseDelayMs(code: string): number {
  const match = code.match(/__MOCK:DELAY:(\d+)__/);
  if (!match || !match[1]) return 0;
  const parsed = Number.parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(parsed, 15_000);
}

function parsePartialPass(code: string): number | null {
  const match = code.match(/__MOCK:PARTIAL:(\d+)__/);
  if (!match || !match[1]) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Deterministic in-memory JudgeProvider for local development and automated
 * testing. NEVER executes submitted code or spawns OS subprocesses.
 *
 * Supported comment/code markers:
 * - __MOCK:DELAY:<ms>__     (optional artificial latency, capped at 15s)
 * - __MOCK:OUTAGE__         (throws retryable JudgeProviderError)
 * - __MOCK:OUTAGE_ONCE__    (fails first call per marker, succeeds on retry — handled via hook)
 * - __MOCK:CE__             (COMPILATION_ERROR)
 * - __MOCK:RE__             (RUNTIME_ERROR)
 * - __MOCK:TLE__            (TIME_LIMIT_EXCEEDED)
 * - __MOCK:MLE__            (MEMORY_LIMIT_EXCEEDED)
 * - __MOCK:WA__             (WRONG_ANSWER on all cases)
 * - __MOCK:PARTIAL:<k>__    (passes first k cases, WA on the rest)
 * - __MOCK:AC__ or default  (passes all cases if code contains AC; otherwise WA)
 */
export class MockJudgeProvider implements JudgeProvider {
  public readonly name = 'mock';

  async executeBatch(request: JudgeBatchRequest): Promise<JudgeBatchResult> {
    const delayMs = parseDelayMs(request.code);
    if (delayMs > 0) {
      if (delayMs > request.timeoutMs) {
        await delay(request.timeoutMs + 20);
        throw new JudgeProviderError(
          'Execution timed out at judge service',
          false,
        );
      }
      await delay(delayMs);
    }

    if (request.code.includes('__MOCK:OUTAGE__')) {
      throw new JudgeProviderError('Mock judge provider outage', true);
    }

    const total = request.testCases.length;

    if (request.code.includes('__MOCK:CE__')) {
      return {
        verdict: 'COMPILATION_ERROR',
        passed: 0,
        total,
        cases: request.testCases.map((tc) => ({
          orderIndex: tc.orderIndex,
          passed: false,
          verdict: 'COMPILATION_ERROR',
          stdout: null,
          stderr: null,
          compileOutput: 'Mock compilation error: syntax error near token',
          executionTimeMs: null,
          memoryKb: null,
        })),
        executionTimeMs: null,
        memoryKb: null,
        errorMessage: 'Mock compilation error: syntax error near token',
      };
    }

    let forcedVerdict: Verdict | null = null;
    if (request.code.includes('__MOCK:RE__')) forcedVerdict = 'RUNTIME_ERROR';
    else if (request.code.includes('__MOCK:TLE__'))
      forcedVerdict = 'TIME_LIMIT_EXCEEDED';
    else if (request.code.includes('__MOCK:MLE__'))
      forcedVerdict = 'MEMORY_LIMIT_EXCEEDED';
    else if (request.code.includes('__MOCK:WA__'))
      forcedVerdict = 'WRONG_ANSWER';

    if (forcedVerdict) {
      const errorMessage =
        forcedVerdict === 'RUNTIME_ERROR'
          ? 'Mock runtime error: division by zero'
          : forcedVerdict === 'TIME_LIMIT_EXCEEDED'
            ? 'Time limit exceeded'
            : forcedVerdict === 'MEMORY_LIMIT_EXCEEDED'
              ? 'Memory limit exceeded'
              : null;

      return {
        verdict: forcedVerdict,
        passed: 0,
        total,
        cases: request.testCases.map((tc) => ({
          orderIndex: tc.orderIndex,
          passed: false,
          verdict: forcedVerdict,
          stdout: forcedVerdict === 'WRONG_ANSWER' ? 'wrong output' : null,
          stderr:
            forcedVerdict === 'RUNTIME_ERROR'
              ? 'Mock runtime error: division by zero'
              : null,
          compileOutput: null,
          executionTimeMs:
            forcedVerdict === 'TIME_LIMIT_EXCEEDED'
              ? request.timeLimitMs
              : 15,
          memoryKb:
            forcedVerdict === 'MEMORY_LIMIT_EXCEEDED'
              ? request.memoryLimitMb * 1024
              : 8192,
        })),
        executionTimeMs:
          forcedVerdict === 'TIME_LIMIT_EXCEEDED' ? request.timeLimitMs : 15,
        memoryKb:
          forcedVerdict === 'MEMORY_LIMIT_EXCEEDED'
            ? request.memoryLimitMb * 1024
            : 8192,
        errorMessage,
      };
    }

    const partial = parsePartialPass(request.code);
    if (partial !== null) {
      const cases: JudgeCaseResult[] = request.testCases.map((tc, idx) => {
        const passed = idx < partial;
        return {
          orderIndex: tc.orderIndex,
          passed,
          verdict: passed ? 'ACCEPTED' : 'WRONG_ANSWER',
          stdout: passed ? tc.expectedOutput : 'wrong output',
          stderr: null,
          compileOutput: null,
          executionTimeMs: 12,
          memoryKb: 6144,
        };
      });
      const passedCount = cases.filter((c) => c.passed).length;
      return {
        verdict: passedCount === total ? 'ACCEPTED' : 'WRONG_ANSWER',
        passed: passedCount,
        total,
        cases,
        executionTimeMs: 12,
        memoryKb: 6144,
        errorMessage: null,
      };
    }

    const accepted = request.code.includes('__MOCK:AC__');
    const cases: JudgeCaseResult[] = request.testCases.map((tc) => ({
      orderIndex: tc.orderIndex,
      passed: accepted,
      verdict: accepted ? 'ACCEPTED' : 'WRONG_ANSWER',
      stdout: accepted ? tc.expectedOutput : 'wrong output',
      stderr: null,
      compileOutput: null,
      executionTimeMs: 10,
      memoryKb: 4096,
    }));

    return {
      verdict: accepted ? 'ACCEPTED' : 'WRONG_ANSWER',
      passed: accepted ? total : 0,
      total,
      cases,
      executionTimeMs: 10,
      memoryKb: 4096,
      errorMessage: null,
    };
  }
}
