import type {
  CustomRunResponse,
  CustomRunStatus,
  Language,
  MatchStatus,
  RunCaseResultDTO,
  RunCodeInput,
  RunCodeResponse,
  RunCustomInput,
  SubmissionSummaryDTO,
  SubmitCodeInput,
  SubmitCodeResponse,
  Verdict,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import {
  emitMatchEnd,
  emitMatchProgress,
  emitSubmissionQueuedToUser,
  emitSubmissionResultToUser,
} from '../../sockets/emitters.js';
import { AppError } from '../../utils/errors.js';
import {
  JudgeProviderError,
  truncateOutput,
  type JudgeBatchResult,
  type JudgeProvider,
} from './judge.interface.js';
import { JudgeQueue } from './judge.queue.js';
import { Judge0Provider } from './judge0.provider.js';
import { MockJudgeProvider } from './mock.provider.js';

const MAX_PLAYERS = 2;
const MAX_JUDGE_ATTEMPTS = 2;
const RETRY_BASE_DELAY_MS = 250;

function createDefaultProvider(): JudgeProvider {
  if (env.JUDGE_PROVIDER === 'judge0') {
    if (!env.JUDGE0_BASE_URL) {
      throw new Error(
        'JUDGE0_BASE_URL is required when JUDGE_PROVIDER=judge0',
      );
    }
    return new Judge0Provider({
      baseUrl: env.JUDGE0_BASE_URL,
      apiKey: env.JUDGE0_API_KEY,
      authHeader: env.JUDGE0_AUTH_HEADER,
      pythonLangId: env.JUDGE0_PYTHON_LANG_ID,
      cppLangId: env.JUDGE0_CPP_LANG_ID,
    });
  }
  return new MockJudgeProvider();
}

let activeProvider: JudgeProvider = createDefaultProvider();
let activeQueue = new JudgeQueue({
  concurrency: env.JUDGE_CONCURRENCY,
  maxQueueSize: env.JUDGE_MAX_QUEUE_SIZE,
});

const runCooldowns = new Map<string, number>();
const submitCooldowns = new Map<string, number>();

export function setJudgeProvider(provider: JudgeProvider): void {
  activeProvider = provider;
}

export function getActiveJudgeProvider(): JudgeProvider {
  return activeProvider;
}

export function resetJudgeProvider(): void {
  activeProvider = createDefaultProvider();
}

export function getJudgeQueue(): JudgeQueue {
  return activeQueue;
}

export function resetJudgeQueue(config?: {
  concurrency: number;
  maxQueueSize: number;
}): void {
  activeQueue.clear();
  activeQueue = new JudgeQueue({
    concurrency: config?.concurrency ?? env.JUDGE_CONCURRENCY,
    maxQueueSize: config?.maxQueueSize ?? env.JUDGE_MAX_QUEUE_SIZE,
  });
}

export function clearJudgeCooldowns(): void {
  runCooldowns.clear();
  submitCooldowns.clear();
}

const COOLDOWN_PRUNE_THRESHOLD = 250;

function pruneExpiredCooldowns(
  map: Map<string, number>,
  cooldownMs: number,
  now: number,
): void {
  for (const [key, lastAt] of map.entries()) {
    if (now - lastAt >= cooldownMs) {
      map.delete(key);
    }
  }
}

function enforceCooldown(
  map: Map<string, number>,
  userId: string,
  cooldownMs: number,
  code: string,
  label: string,
): void {
  if (cooldownMs <= 0) return;
  const now = Date.now();
  if (map.size >= COOLDOWN_PRUNE_THRESHOLD) {
    pruneExpiredCooldowns(map, cooldownMs, now);
  }
  const lastAt = map.get(userId);
  if (lastAt !== undefined && now - lastAt < cooldownMs) {
    throw new AppError(
      429,
      code,
      `Please wait before sending another ${label} request`,
    );
  }
  map.set(userId, now);
}

function toSubmissionSummaryDTO(row: {
  id: string;
  matchId: string;
  userId: string;
  language: Language;
  verdict: Verdict;
  passed: number;
  total: number;
  sequenceNumber: number;
  receivedAt: Date;
  judgedAt: Date | null;
  executionTime: number | null;
  memoryUsed: number | null;
  errorMessage: string | null;
  isEligible: boolean;
}): SubmissionSummaryDTO {
  return {
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    language: row.language,
    verdict: row.verdict,
    passed: row.passed,
    total: row.total,
    sequenceNumber: row.sequenceNumber,
    receivedAt: row.receivedAt.toISOString(),
    judgedAt: row.judgedAt ? row.judgedAt.toISOString() : null,
    executionTime: row.executionTime,
    memoryUsed: row.memoryUsed,
    errorMessage: row.errorMessage,
    isEligible: row.isEligible,
  };
}

const MATCH_INCLUDE = {
  host: { select: { id: true, username: true } },
  players: {
    include: { user: { select: { id: true, username: true } } },
    orderBy: { joinedAt: 'asc' as const },
  },
};

type LockedMatchForSubmit = {
  id: string;
  status: MatchStatus;
  problemId: string | null;
  endsAt: Date | null;
  nextSubmissionSeq: number;
};

export async function runCustomInputCode(
  matchId: string,
  userId: string,
  input: RunCustomInput,
): Promise<CustomRunResponse> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      problemId: true,
      endsAt: true,
      players: { select: { userId: true } },
      problem: {
        select: {
          timeLimitMs: true,
          memoryLimitMb: true,
          supportedLanguages: true,
        },
      },
    },
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
  }
  if (!match.players.some((p) => p.userId === userId)) {
    throw new AppError(
      403,
      'NOT_ROOM_MEMBER',
      'You are not a member of this match',
    );
  }
  if (
    match.status !== 'LIVE' ||
    !match.endsAt ||
    match.endsAt.getTime() < Date.now()
  ) {
    throw new AppError(
      409,
      'MATCH_NOT_LIVE',
      'Custom input can only be run while the match is live',
    );
  }
  if (
    !match.problem ||
    !match.problem.supportedLanguages.includes(input.language)
  ) {
    throw new AppError(
      400,
      'LANGUAGE_NOT_SUPPORTED',
      'Selected language is not supported for this problem',
    );
  }

  // Share the per-(match, user) run cooldown so custom runs cannot bypass abuse limits.
  enforceCooldown(
    runCooldowns,
    `${matchId}:${userId}`,
    env.RUN_COOLDOWN_MS,
    'RUN_COOLDOWN',
    'run',
  );

  let batchResult: JudgeBatchResult;
  try {
    batchResult = await activeProvider.executeBatch({
      language: input.language,
      code: input.code,
      timeLimitMs: match.problem.timeLimitMs,
      memoryLimitMb: match.problem.memoryLimitMb,
      testCases: [
        {
          orderIndex: 0,
          input: input.stdin,
          expectedOutput: '',
          isHidden: false,
        },
      ],
      timeoutMs: env.JUDGE_TIMEOUT_MS,
    });
  } catch (err) {
    logger.warn(
      {
        matchId,
        userId,
        provider: activeProvider.name,
        err: err instanceof Error ? err.message : String(err),
      },
      'Custom input execution failed at judge provider',
    );
    return {
      status: 'JUDGE_ERROR',
      stdout: null,
      stderr: null,
      compileOutput: null,
      executionTime: null,
      memoryUsed: null,
      errorMessage:
        'Execution service temporarily unavailable. Please try again.',
    };
  }

  const single = batchResult.cases[0];
  const verdict = single?.verdict ?? batchResult.verdict;

  let status: CustomRunStatus = 'EXECUTED';
  if (verdict === 'COMPILATION_ERROR') status = 'COMPILATION_ERROR';
  else if (verdict === 'RUNTIME_ERROR') status = 'RUNTIME_ERROR';
  else if (verdict === 'TIME_LIMIT_EXCEEDED') status = 'TIME_LIMIT_EXCEEDED';
  else if (verdict === 'MEMORY_LIMIT_EXCEEDED')
    status = 'MEMORY_LIMIT_EXCEEDED';
  else if (verdict === 'JUDGE_ERROR') status = 'JUDGE_ERROR';

  return {
    status,
    stdout: truncateOutput(single?.stdout ?? null),
    stderr: truncateOutput(single?.stderr ?? null),
    compileOutput: truncateOutput(single?.compileOutput ?? null),
    executionTime:
      single?.executionTimeMs ?? batchResult.executionTimeMs ?? null,
    memoryUsed: single?.memoryKb ?? batchResult.memoryKb ?? null,
    errorMessage: truncateOutput(batchResult.errorMessage),
  };
}

export async function runSampleCode(
  matchId: string,
  userId: string,
  input: RunCodeInput,
): Promise<RunCodeResponse> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      problemId: true,
      endsAt: true,
      players: { select: { userId: true } },
      problem: {
        select: {
          timeLimitMs: true,
          memoryLimitMb: true,
          supportedLanguages: true,
          testCases: {
            where: { isHidden: false },
            orderBy: { orderIndex: 'asc' },
            select: {
              orderIndex: true,
              input: true,
              expectedOutput: true,
            },
          },
        },
      },
    },
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
  }
  if (!match.players.some((p) => p.userId === userId)) {
    throw new AppError(403, 'NOT_ROOM_MEMBER', 'You are not a member of this match');
  }
  if (match.status !== 'LIVE' || !match.endsAt || match.endsAt.getTime() < Date.now()) {
    throw new AppError(409, 'MATCH_NOT_LIVE', 'Code can only be run while the match is live');
  }
  if (!match.problem || !match.problem.supportedLanguages.includes(input.language)) {
    throw new AppError(400, 'LANGUAGE_NOT_SUPPORTED', 'Selected language is not supported for this problem');
  }
  if (match.problem.testCases.length === 0) {
    throw new AppError(503, 'NO_SAMPLE_CASES', 'No sample test cases available');
  }

  enforceCooldown(
    runCooldowns,
    `${matchId}:${userId}`,
    env.RUN_COOLDOWN_MS,
    'RUN_COOLDOWN',
    'run',
  );

  let batchResult: JudgeBatchResult;
  try {
    batchResult = await activeProvider.executeBatch({
      language: input.language,
      code: input.code,
      timeLimitMs: match.problem.timeLimitMs,
      memoryLimitMb: match.problem.memoryLimitMb,
      testCases: match.problem.testCases.map((tc) => ({
        orderIndex: tc.orderIndex,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        isHidden: false,
      })),
      timeoutMs: env.JUDGE_TIMEOUT_MS,
    });
  } catch (err) {
    logger.warn(
      { matchId, userId, provider: activeProvider.name, err: err instanceof Error ? err.message : String(err) },
      'Run execution failed at judge provider',
    );
    return {
      verdict: 'JUDGE_ERROR',
      passed: 0,
      total: match.problem.testCases.length,
      cases: [],
      executionTime: null,
      memoryUsed: null,
      errorMessage: 'Execution service temporarily unavailable. Please try again.',
    };
  }

  const cases: RunCaseResultDTO[] = match.problem.testCases.map((tc, idx) => {
    const res = batchResult.cases[idx];
    return {
      orderIndex: tc.orderIndex,
      passed: res?.passed ?? false,
      verdict: res?.verdict ?? 'JUDGE_ERROR',
      stdout: res?.stdout ?? null,
      expectedOutput: tc.expectedOutput,
      stderr: res?.stderr ?? null,
      executionTime: res?.executionTimeMs ?? null,
      memoryUsed: res?.memoryKb ?? null,
    };
  });

  return {
    verdict: batchResult.verdict,
    passed: batchResult.passed,
    total: batchResult.total,
    cases,
    executionTime: batchResult.executionTimeMs,
    memoryUsed: batchResult.memoryKb,
    errorMessage: truncateOutput(batchResult.errorMessage),
  };
}

export async function submitSolution(
  matchId: string,
  userId: string,
  input: SubmitCodeInput,
): Promise<SubmitCodeResponse> {
  // Check idempotency BEFORE enforcing cooldown so network retries with the
  // same clientRequestId always succeed idempotently.
  if (input.clientRequestId) {
    const existing = await prisma.submission.findUnique({
      where: {
        matchId_userId_clientRequestId: {
          matchId,
          userId,
          clientRequestId: input.clientRequestId,
        },
      },
    });
    if (existing) {
      return {
        submission: toSubmissionSummaryDTO(existing),
        deduplicated: true,
      };
    }
  }

  const now = new Date();
  const txResult = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedMatchForSubmit[]>`
      SELECT id, status, "problemId", "endsAt", "nextSubmissionSeq"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked) {
      return { outcome: 'NOT_FOUND' as const };
    }

    const membership = await tx.matchPlayer.findUnique({
      where: { matchId_userId: { matchId, userId } },
      select: { id: true },
    });
    if (!membership) {
      return { outcome: 'NOT_MEMBER' as const };
    }

    if (input.clientRequestId) {
      const existing = await tx.submission.findUnique({
        where: {
          matchId_userId_clientRequestId: {
            matchId,
            userId,
            clientRequestId: input.clientRequestId,
          },
        },
      });
      if (existing) {
        return { outcome: 'DEDUPLICATED' as const, submission: existing };
      }
    }

    if (
      locked.status !== 'LIVE' ||
      !locked.endsAt ||
      locked.endsAt.getTime() < now.getTime()
    ) {
      return { outcome: 'NOT_LIVE' as const };
    }

    if (!locked.problemId) {
      return { outcome: 'NO_PROBLEM' as const };
    }

    const problem = await tx.problem.findUnique({
      where: { id: locked.problemId },
      select: {
        supportedLanguages: true,
        _count: { select: { testCases: true } },
      },
    });
    if (!problem || !problem.supportedLanguages.includes(input.language)) {
      return { outcome: 'LANGUAGE_NOT_SUPPORTED' as const };
    }

    const userCount = await tx.submission.count({
      where: { matchId, userId },
    });
    if (userCount >= env.MAX_SUBMISSIONS_PER_MATCH) {
      return { outcome: 'LIMIT_REACHED' as const };
    }

    // Cooldown checked right before inserting a brand-new submission.
    enforceCooldown(
      submitCooldowns,
      `${matchId}:${userId}`,
      env.SUBMIT_COOLDOWN_MS,
      'SUBMIT_COOLDOWN',
      'submit',
    );

    const sequenceNumber = locked.nextSubmissionSeq;
    await tx.match.update({
      where: { id: matchId },
      data: { nextSubmissionSeq: sequenceNumber + 1 },
    });

    const created = await tx.submission.create({
      data: {
        matchId,
        userId,
        language: input.language,
        code: input.code,
        verdict: 'QUEUED',
        passed: 0,
        total: problem._count.testCases,
        sequenceNumber,
        receivedAt: now,
        isEligible: true,
        clientRequestId: input.clientRequestId ?? null,
      },
    });

    return { outcome: 'CREATED' as const, submission: created };
  });

  switch (txResult.outcome) {
    case 'NOT_FOUND':
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
    case 'NOT_MEMBER':
      throw new AppError(403, 'NOT_ROOM_MEMBER', 'You are not a member of this match');
    case 'NOT_LIVE':
      throw new AppError(409, 'MATCH_NOT_LIVE', 'Submissions are only accepted while the match is live');
    case 'NO_PROBLEM':
      throw new AppError(503, 'NO_PROBLEMS_AVAILABLE', 'No problem assigned to this match');
    case 'LANGUAGE_NOT_SUPPORTED':
      throw new AppError(400, 'LANGUAGE_NOT_SUPPORTED', 'Selected language is not supported for this problem');
    case 'LIMIT_REACHED':
      throw new AppError(
        429,
        'SUBMISSION_LIMIT_REACHED',
        `Maximum of ${env.MAX_SUBMISSIONS_PER_MATCH} submissions per match reached`,
      );
    case 'DEDUPLICATED':
      return {
        submission: toSubmissionSummaryDTO(txResult.submission),
        deduplicated: true,
      };
    case 'CREATED': {
      const dto = toSubmissionSummaryDTO(txResult.submission);
      emitSubmissionQueuedToUser(userId, matchId, dto);

      try {
        activeQueue.enqueue(txResult.submission.id, () =>
          processSubmissionJob(txResult.submission.id),
        );
      } catch (err) {
        // Avoid leaving an orphaned QUEUED submission if the queue is saturated.
        await prisma.submission.updateMany({
          where: { id: txResult.submission.id, verdict: 'QUEUED' },
          data: {
            verdict: 'JUDGE_ERROR',
            judgedAt: new Date(),
            errorMessage: 'Judging queue is temporarily full. Please retry.',
          },
        });
        submitCooldowns.delete(`${matchId}:${userId}`);
        throw err;
      }

      return { submission: dto, deduplicated: false };
    }
  }
}

export async function listMySubmissions(
  matchId: string,
  userId: string,
): Promise<SubmissionSummaryDTO[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      players: { select: { userId: true } },
    },
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
  }
  if (!match.players.some((p) => p.userId === userId)) {
    throw new AppError(403, 'NOT_ROOM_MEMBER', 'You are not a member of this match');
  }

  const rows = await prisma.submission.findMany({
    where: { matchId, userId },
    orderBy: { sequenceNumber: 'desc' },
    select: {
      id: true,
      matchId: true,
      userId: true,
      language: true,
      verdict: true,
      passed: true,
      total: true,
      sequenceNumber: true,
      receivedAt: true,
      judgedAt: true,
      executionTime: true,
      memoryUsed: true,
      errorMessage: true,
      isEligible: true,
    },
  });

  return rows.map(toSubmissionSummaryDTO);
}

/**
 * Evaluates winner strictly in ascending sequenceNumber order inside a
 * FOR UPDATE transaction on Match.
 *
 * - Never awards a win based on judge callback arrival order.
 * - Holds later ACCEPTED submissions while an earlier eligible submission is
 *   still QUEUED/JUDGING within JUDGE_TIMEOUT_MS.
 * - Unblocks head-of-line stalls once age >= JUDGE_TIMEOUT_MS (or drain grace
 *   expires) by marking the stalled row JUDGE_ERROR and advancing.
 */
export async function evaluateMatchWinner(
  matchId: string,
  now = new Date(),
): Promise<{ finalized: boolean; winnerId: string | null }> {
  const finalizedState = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        status: MatchStatus;
        endsAt: Date | null;
        finalizingAt: Date | null;
      }>
    >`
      SELECT id, status, "endsAt", "finalizingAt"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked || locked.status !== 'LIVE') {
      return null;
    }

    const submissions = await tx.submission.findMany({
      where: {
        matchId,
        isEligible: true,
        ...(locked.endsAt ? { receivedAt: { lte: locked.endsAt } } : {}),
      },
      orderBy: { sequenceNumber: 'asc' },
      select: {
        id: true,
        userId: true,
        verdict: true,
        sequenceNumber: true,
        receivedAt: true,
        dispatchedAt: true,
      },
    });

    const graceExpired =
      locked.finalizingAt !== null &&
      now.getTime() - locked.finalizingAt.getTime() >= env.FINALIZATION_GRACE_MS;

    for (const sub of submissions) {
      if (sub.verdict === 'QUEUED' || sub.verdict === 'JUDGING') {
        const refTime = sub.dispatchedAt ?? sub.receivedAt;
        const stalled = now.getTime() - refTime.getTime() >= env.JUDGE_TIMEOUT_MS;
        if (stalled || graceExpired) {
          await tx.submission.updateMany({
            where: { id: sub.id, verdict: { in: ['QUEUED', 'JUDGING'] } },
            data: {
              verdict: 'JUDGE_ERROR',
              judgedAt: now,
              errorMessage: 'Execution timed out at judge service. Please retry.',
            },
          });
          continue;
        }
        // Earlier eligible submission is still actively judging: hold!
        return null;
      }

      if (sub.verdict === 'ACCEPTED') {
        const updatedCount = await tx.match.updateMany({
          where: { id: matchId, status: 'LIVE' },
          data: {
            status: 'FINISHED',
            winnerId: sub.userId,
            endReason: 'ACCEPTED_SOLUTION',
            finishedAt: now,
          },
        });
        if (updatedCount.count !== 1) {
          return null;
        }

        const updatedMatch = await tx.match.findUniqueOrThrow({
          where: { id: matchId },
          include: MATCH_INCLUDE,
        });
        const players = updatedMatch.players.map((p) => ({
          userId: p.userId,
          username: p.user.username,
          role: (p.userId === updatedMatch.hostId ? 'HOST' : 'GUEST') as
            | 'HOST'
            | 'GUEST',
          isReady: p.isReady,
          bestPassed: p.bestPassed,
          bestTotal: p.bestTotal,
          connectionStatus: p.connectionStatus,
          disconnectedAt: p.disconnectedAt
            ? p.disconnectedAt.toISOString()
            : null,
          joinedAt: p.joinedAt.toISOString(),
        }));
        return {
          id: updatedMatch.id,
          roomCode: updatedMatch.roomCode,
          status: updatedMatch.status,
          endReason: updatedMatch.endReason,
          hostId: updatedMatch.hostId,
          problemId: updatedMatch.problemId,
          waitingExpiresAt: updatedMatch.waitingExpiresAt.toISOString(),
          countdownEndsAt: updatedMatch.countdownEndsAt
            ? updatedMatch.countdownEndsAt.toISOString()
            : null,
          startedAt: updatedMatch.startedAt
            ? updatedMatch.startedAt.toISOString()
            : null,
          endsAt: updatedMatch.endsAt
            ? updatedMatch.endsAt.toISOString()
            : null,
          finishedAt: updatedMatch.finishedAt
            ? updatedMatch.finishedAt.toISOString()
            : null,
          winnerId: updatedMatch.winnerId,
          createdAt: updatedMatch.createdAt.toISOString(),
          serverNow: now.toISOString(),
          maxPlayers: MAX_PLAYERS as 2,
          bothReady: true,
          players,
        };
      }
    }

    return null;
  });

  if (!finalizedState) {
    return { finalized: false, winnerId: null };
  }

  logger.info(
    {
      matchId: finalizedState.id,
      winnerId: finalizedState.winnerId,
      endReason: finalizedState.endReason,
    },
    'Match finalized by ordered ACCEPTED submission',
  );
  emitMatchEnd(finalizedState);
  return { finalized: true, winnerId: finalizedState.winnerId };
}

export async function processSubmissionJob(submissionId: string): Promise<void> {
  const claimed = await prisma.submission.updateMany({
    where: { id: submissionId, verdict: 'QUEUED' },
    data: {
      verdict: 'JUDGING',
      dispatchedAt: new Date(),
      judgeAttempts: { increment: 1 },
    },
  });

  const sub = await prisma.submission.findUnique({
    where: { id: submissionId },
    include: {
      match: {
        select: {
          problem: {
            select: {
              timeLimitMs: true,
              memoryLimitMb: true,
              testCases: {
                orderBy: { orderIndex: 'asc' },
                select: {
                  orderIndex: true,
                  input: true,
                  expectedOutput: true,
                  isHidden: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!sub || !sub.match.problem) {
    return;
  }
  if (claimed.count === 0 && sub.verdict !== 'JUDGING') {
    return;
  }

  const deadlineMs = Date.now() + env.JUDGE_TIMEOUT_MS;
  let result: JudgeBatchResult | null = null;
  let lastError: string | null = null;

  for (let attempt = 1; attempt <= MAX_JUDGE_ATTEMPTS; attempt++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      lastError = 'Execution timed out at judge service. Please retry.';
      break;
    }

    try {
      result = await activeProvider.executeBatch({
        language: sub.language,
        code: sub.code,
        timeLimitMs: sub.match.problem.timeLimitMs,
        memoryLimitMb: sub.match.problem.memoryLimitMb,
        testCases: sub.match.problem.testCases,
        timeoutMs: remainingMs,
      });
      break;
    } catch (err) {
      const retryable = err instanceof JudgeProviderError && err.retryable;
      lastError =
        err instanceof JudgeProviderError
          ? err.message
          : 'Execution failed at judge service. Please retry.';
      if (!retryable || attempt >= MAX_JUDGE_ATTEMPTS) {
        break;
      }
      const jitter = Math.floor(Math.random() * 150);
      await prisma.submission.updateMany({
        where: { id: sub.id, verdict: 'JUDGING' },
        data: { judgeAttempts: { increment: 1 } },
      });
      await new Promise((resolve) =>
        setTimeout(resolve, Math.min(RETRY_BASE_DELAY_MS + jitter, Math.max(0, deadlineMs - Date.now()))),
      );
    }
  }

  const judgedAt = new Date();
  const verdict: Verdict = result?.verdict ?? 'JUDGE_ERROR';
  const passed = result?.passed ?? 0;
  const total = result?.total ?? sub.match.problem.testCases.length;
  const errorMessage = result
    ? truncateOutput(result.errorMessage)
    : truncateOutput(lastError ?? 'Execution timed out at judge service. Please retry.');

  // Persist terminal verdict conditionally so concurrent SLA timeout sweeps
  // cannot be overwritten.
  const updatedCount = await prisma.submission.updateMany({
    where: { id: sub.id, verdict: { in: ['QUEUED', 'JUDGING'] } },
    data: {
      verdict,
      passed,
      total,
      judgedAt,
      executionTime: result?.executionTimeMs ?? null,
      memoryUsed: result?.memoryKb ?? null,
      errorMessage,
    },
  });

  if (updatedCount.count === 1) {
    const freshSub = await prisma.submission.findUniqueOrThrow({
      where: { id: sub.id },
      select: {
        id: true,
        matchId: true,
        userId: true,
        language: true,
        verdict: true,
        passed: true,
        total: true,
        sequenceNumber: true,
        receivedAt: true,
        judgedAt: true,
        executionTime: true,
        memoryUsed: true,
        errorMessage: true,
        isEligible: true,
      },
    });

    // Conditional monotonic bestPassed update.
    const progressRes = await prisma.$executeRaw(
      Prisma.sql`
        UPDATE "MatchPlayer"
        SET "bestPassed" = ${passed}, "bestTotal" = ${total}, "updatedAt" = NOW()
        WHERE "matchId" = ${sub.matchId}
          AND "userId" = ${sub.userId}
          AND "bestPassed" < ${passed}
      `,
    );
    if (progressRes > 0) {
      emitMatchProgress({
        matchId: sub.matchId,
        userId: sub.userId,
        bestPassed: passed,
        bestTotal: total,
      });
    }

    emitSubmissionResultToUser(
      sub.userId,
      sub.matchId,
      toSubmissionSummaryDTO(freshSub),
    );
  }

  await evaluateMatchWinner(sub.matchId, judgedAt);
}

/**
 * Recovers stalled QUEUED/JUDGING submissions (called by reconcileMatches on
 * boot and periodic sweeps). Marks expired rows JUDGE_ERROR and re-evaluates
 * affected matches so no match can stay blocked indefinitely.
 */
export async function recoverStalledSubmissions(
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - env.JUDGE_TIMEOUT_MS);
  const stalled = await prisma.submission.findMany({
    where: {
      verdict: { in: ['QUEUED', 'JUDGING'] },
      OR: [
        { dispatchedAt: { lte: cutoff } },
        { dispatchedAt: null, receivedAt: { lte: cutoff } },
      ],
    },
    select: { id: true, matchId: true },
  });

  if (stalled.length === 0) return 0;

  const affectedMatches = new Set<string>();
  let recovered = 0;

  for (const sub of stalled) {
    const res = await prisma.submission.updateMany({
      where: { id: sub.id, verdict: { in: ['QUEUED', 'JUDGING'] } },
      data: {
        verdict: 'JUDGE_ERROR',
        judgedAt: now,
        errorMessage: 'Execution timed out at judge service. Please retry.',
      },
    });
    if (res.count === 1) {
      recovered++;
      affectedMatches.add(sub.matchId);
    }
  }

  for (const matchId of affectedMatches) {
    await evaluateMatchWinner(matchId, now);
  }

  return recovered;
}
