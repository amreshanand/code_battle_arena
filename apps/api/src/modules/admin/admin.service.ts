import type {
  AdminAnalyticsDTO,
  AdminAuditLogDTO,
  AdminAuditLogsQuery,
  AdminBulkTestCasesInput,
  AdminBulkUserActionInput,
  AdminCloneProblemInput,
  AdminCreateProblemInput,
  AdminCreateTestCaseInput,
  AdminDryRunInput,
  AdminDryRunResultDTO,
  AdminMatchDetailDTO,
  AdminMatchesQuery,
  AdminMatchItemDTO,
  AdminOverviewDTO,
  AdminPagination,
  AdminProblemDetailDTO,
  AdminProblemListItemDTO,
  AdminSubmissionInspectDTO,
  AdminSubmissionListItemDTO,
  AdminSubmissionsQuery,
  AdminTestCaseDTO,
  AdminTokenCleanupResultDTO,
  AdminUpdateProblemInput,
  AdminUpdateTestCaseInput,
  AdminUserDetailDTO,
  AdminUserDTO,
  AdminUserSessionDTO,
  AdminUsersQuery,
  Language,
  ProblemExampleDTO,
  RoomPlayerDTO,
  RoomStateDTO,
  UserRole,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { requestPasswordReset } from '../auth/auth.service.js';
import {
  getActiveJudgeProvider,
  getJudgeQueue,
  processSubmissionJob,
} from '../../services/judge/judge.service.js';
import { reconcileMatches } from '../../services/match-engine/matchEngine.js';
import { emitMatchEnd } from '../../sockets/emitters.js';
import { disconnectUserSockets } from '../../sockets/socketSessions.js';
import { AppError } from '../../utils/errors.js';

function makePagination(page: number, limit: number, total: number): AdminPagination {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

async function logAdminAction(
  adminId: string,
  action: string,
  targetType: string,
  targetId: string,
  details?: Prisma.InputJsonValue,
): Promise<void> {
  await prisma.adminAuditLog.create({
    data: {
      adminId,
      action,
      targetType,
      targetId,
      details,
    },
  });
}

export async function getAdminOverview(): Promise<AdminOverviewDTO> {
  const now = new Date();
  const [
    totalUsers,
    admins,
    suspended,
    verified,
    activeSessions,
    totalProblems,
    totalTestCases,
    hiddenTestCases,
    totalSubmissions,
    acceptedSubmissions,
    matchGroups,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { role: 'ADMIN' } }),
    prisma.user.count({ where: { isSuspended: true } }),
    prisma.user.count({ where: { emailVerifiedAt: { not: null } } }),
    prisma.refreshSession.count({
      where: { revokedAt: null, expiresAt: { gt: now } },
    }),
    prisma.problem.count(),
    prisma.testCase.count(),
    prisma.testCase.count({ where: { isHidden: true } }),
    prisma.submission.count(),
    prisma.submission.count({ where: { verdict: 'ACCEPTED' } }),
    prisma.match.groupBy({
      by: ['status'],
      _count: { status: true },
    }),
  ]);

  const byStatus: Record<string, number> = {};
  let totalMatches = 0;
  for (const g of matchGroups) {
    byStatus[g.status] = g._count.status;
    totalMatches += g._count.status;
  }

  return {
    users: {
      total: totalUsers,
      admins,
      suspended,
      verified,
      unverified: Math.max(0, totalUsers - verified),
    },
    sessions: {
      active: activeSessions,
    },
    problems: {
      total: totalProblems,
      testCases: totalTestCases,
      hiddenTestCases,
    },
    matches: {
      total: totalMatches,
      waiting: byStatus['WAITING'] ?? 0,
      countdown: byStatus['COUNTDOWN'] ?? 0,
      live: byStatus['LIVE'] ?? 0,
      finished: byStatus['FINISHED'] ?? 0,
      cancelled: byStatus['CANCELLED'] ?? 0,
      expired: byStatus['EXPIRED'] ?? 0,
    },
    submissions: {
      total: totalSubmissions,
      accepted: acceptedSubmissions,
    },
    runtime: {
      nodeEnv: env.NODE_ENV,
      database: 'connected',
      judgeProvider: env.JUDGE_PROVIDER,
      emailProvider: env.effectiveEmailProvider,
      matchDurationMinutes: env.MATCH_DURATION_MINUTES,
      countdownSeconds: env.MATCH_COUNTDOWN_SECONDS,
      disconnectGraceSeconds: env.MATCH_DISCONNECT_GRACE_SECONDS,
      rateLimitAuthMax: env.RATE_LIMIT_AUTH_MAX,
      rateLimitJudgeMax: env.RATE_LIMIT_JUDGE_MAX,
    },
  };
}

export async function listAdminUsers(query: AdminUsersQuery): Promise<{
  users: AdminUserDTO[];
  pagination: AdminPagination;
}> {
  const where: Prisma.UserWhereInput = {};
  if (query.role) where.role = query.role;
  if (query.suspended === 'true') where.isSuspended = true;
  if (query.suspended === 'false') where.isSuspended = false;
  if (query.verified === 'true') where.emailVerifiedAt = { not: null };
  if (query.verified === 'false') where.emailVerifiedAt = null;
  if (query.search) {
    where.OR = [
      { username: { contains: query.search, mode: 'insensitive' } },
      { email: { contains: query.search, mode: 'insensitive' } },
    ];
  }

  const orderBy: Prisma.UserOrderByWithRelationInput =
    query.sort === 'matches'
      ? { matchPlayers: { _count: 'desc' } }
      : query.sort === 'submissions'
        ? { submissions: { _count: 'desc' } }
        : { createdAt: 'desc' };

  const now = new Date();
  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      skip,
      take: query.limit,
      orderBy,
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isSuspended: true,
        emailVerifiedAt: true,
        createdAt: true,
        _count: {
          select: {
            matchPlayers: true,
            submissions: true,
          },
        },
        refreshSessions: {
          where: { revokedAt: null, expiresAt: { gt: now } },
          select: { id: true },
        },
      },
    }),
  ]);

  return {
    users: rows.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role,
      isSuspended: u.isSuspended,
      emailVerifiedAt: u.emailVerifiedAt
        ? u.emailVerifiedAt.toISOString()
        : null,
      activeSessionCount: u.refreshSessions.length,
      createdAt: u.createdAt.toISOString(),
      matchCount: u._count.matchPlayers,
      submissionCount: u._count.submissions,
    })),
    pagination: makePagination(query.page, query.limit, total),
  };
}

export async function getAdminUserDetail(
  userId: string,
): Promise<AdminUserDetailDTO> {
  const now = new Date();
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      email: true,
      role: true,
      isSuspended: true,
      emailVerifiedAt: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          matchPlayers: true,
          submissions: true,
        },
      },
      refreshSessions: {
        where: { revokedAt: null, expiresAt: { gt: now } },
        select: { id: true },
      },
      matchPlayers: {
        take: 10,
        orderBy: { joinedAt: 'desc' },
        select: {
          match: {
            select: {
              id: true,
              roomCode: true,
              status: true,
              endReason: true,
              winnerId: true,
              createdAt: true,
              problem: { select: { title: true } },
            },
          },
        },
      },
      submissions: {
        take: 10,
        orderBy: { receivedAt: 'desc' },
        select: {
          id: true,
          matchId: true,
          language: true,
          verdict: true,
          passed: true,
          total: true,
          executionTime: true,
          receivedAt: true,
          match: { select: { problem: { select: { title: true } } } },
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    isSuspended: user.isSuspended,
    emailVerifiedAt: user.emailVerifiedAt
      ? user.emailVerifiedAt.toISOString()
      : null,
    activeSessionCount: user.refreshSessions.length,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
    matchCount: user._count.matchPlayers,
    submissionCount: user._count.submissions,
    recentMatches: user.matchPlayers.map((mp) => ({
      id: mp.match.id,
      roomCode: mp.match.roomCode,
      status: mp.match.status,
      endReason: mp.match.endReason,
      problemTitle: mp.match.problem?.title ?? null,
      isWinner: mp.match.winnerId === user.id,
      createdAt: mp.match.createdAt.toISOString(),
    })),
    recentSubmissions: user.submissions.map((s) => ({
      id: s.id,
      matchId: s.matchId,
      problemTitle: s.match.problem?.title ?? null,
      language: s.language,
      verdict: s.verdict,
      passed: s.passed,
      total: s.total,
      executionTime: s.executionTime,
      receivedAt: s.receivedAt.toISOString(),
    })),
  };
}

export async function revokeAdminUserSessions(
  adminId: string,
  targetUserId: string,
): Promise<{ revokedCount: number }> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, username: true },
  });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const now = new Date();
  const revoked = await prisma.refreshSession.updateMany({
    where: { userId: targetUserId, revokedAt: null },
    data: { revokedAt: now },
  });

  disconnectUserSockets(targetUserId);

  await logAdminAction(adminId, 'USER_SESSIONS_REVOKED', 'User', targetUserId, {
    revokedCount: revoked.count,
  });

  return { revokedCount: revoked.count };
}

export async function adminVerifyUserEmail(
  adminId: string,
  targetUserId: string,
): Promise<AdminUserDTO> {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, emailVerifiedAt: true },
    });
    if (!existing) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }

    await tx.emailVerificationToken.updateMany({
      where: { userId: targetUserId, usedAt: null },
      data: { usedAt: now },
    });

    return tx.user.update({
      where: { id: targetUserId },
      data: { emailVerifiedAt: existing.emailVerifiedAt ?? now },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isSuspended: true,
        emailVerifiedAt: true,
        createdAt: true,
        _count: {
          select: {
            matchPlayers: true,
            submissions: true,
          },
        },
        refreshSessions: {
          where: { revokedAt: null, expiresAt: { gt: now } },
          select: { id: true },
        },
      },
    });
  });

  await logAdminAction(
    adminId,
    'USER_EMAIL_VERIFIED_BY_ADMIN',
    'User',
    targetUserId,
  );

  return {
    id: updated.id,
    username: updated.username,
    email: updated.email,
    role: updated.role,
    isSuspended: updated.isSuspended,
    emailVerifiedAt: updated.emailVerifiedAt
      ? updated.emailVerifiedAt.toISOString()
      : null,
    activeSessionCount: updated.refreshSessions.length,
    createdAt: updated.createdAt.toISOString(),
    matchCount: updated._count.matchPlayers,
    submissionCount: updated._count.submissions,
  };
}

export async function updateAdminUserRole(
  adminId: string,
  targetUserId: string,
  role: UserRole,
): Promise<AdminUserDTO> {
  if (adminId === targetUserId && role !== 'ADMIN') {
    throw new AppError(
      400,
      'CANNOT_DEMOTE_SELF',
      'You cannot remove your own administrator role',
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Serialize admin role/suspension mutations so concurrent requests cannot remove the last active admin.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('code_battle_arena:last_admin'))`;
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, isSuspended: true },
    });
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    if (target.role === 'ADMIN' && role !== 'ADMIN' && !target.isSuspended) {
      const activeAdmins = await tx.user.count({
        where: { role: 'ADMIN', isSuspended: false },
      });
      if (activeAdmins <= 1) {
        throw new AppError(
          409,
          'LAST_ADMIN_PROTECTED',
          'Cannot demote the last active administrator',
        );
      }
    }
    return tx.user.update({
      where: { id: targetUserId },
      data: { role },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isSuspended: true,
        createdAt: true,
        _count: { select: { matchPlayers: true, submissions: true } },
      },
    });
  });

  await logAdminAction(adminId, 'USER_ROLE_UPDATED', 'USER', targetUserId, {
    role,
  });

  return {
    id: updated.id,
    username: updated.username,
    email: updated.email,
    role: updated.role,
    isSuspended: updated.isSuspended,
    createdAt: updated.createdAt.toISOString(),
    matchCount: updated._count.matchPlayers,
    submissionCount: updated._count.submissions,
  };
}

export async function updateAdminUserSuspension(
  adminId: string,
  targetUserId: string,
  isSuspended: boolean,
  reason?: string,
): Promise<AdminUserDTO> {
  if (adminId === targetUserId && isSuspended) {
    throw new AppError(
      400,
      'CANNOT_SUSPEND_SELF',
      'You cannot suspend your own account',
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    // Serialize admin role/suspension mutations so concurrent requests cannot remove the last active admin.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('code_battle_arena:last_admin'))`;
    const target = await tx.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true, isSuspended: true },
    });
    if (!target) {
      throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
    }
    if (target.role === 'ADMIN' && isSuspended && !target.isSuspended) {
      const activeAdmins = await tx.user.count({
        where: { role: 'ADMIN', isSuspended: false },
      });
      if (activeAdmins <= 1) {
        throw new AppError(
          409,
          'LAST_ADMIN_PROTECTED',
          'Cannot suspend the last active administrator',
        );
      }
    }
    return tx.user.update({
      where: { id: targetUserId },
      data: { isSuspended },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isSuspended: true,
        createdAt: true,
        _count: { select: { matchPlayers: true, submissions: true } },
      },
    });
  });

  if (isSuspended) {
    await prisma.refreshSession.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    disconnectUserSockets(targetUserId);
  }

  await logAdminAction(
    adminId,
    isSuspended ? 'USER_SUSPENDED' : 'USER_UNSUSPENDED',
    'USER',
    targetUserId,
    reason ? { reason } : undefined,
  );

  return {
    id: updated.id,
    username: updated.username,
    email: updated.email,
    role: updated.role,
    isSuspended: updated.isSuspended,
    createdAt: updated.createdAt.toISOString(),
    matchCount: updated._count.matchPlayers,
    submissionCount: updated._count.submissions,
  };
}

export async function listAdminProblems(): Promise<AdminProblemListItemDTO[]> {
  const rows = await prisma.problem.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      slug: true,
      title: true,
      difficulty: true,
      timeLimitMs: true,
      memoryLimitMb: true,
      supportedLanguages: true,
      updatedAt: true,
      testCases: { select: { isHidden: true } },
      _count: { select: { matches: true } },
    },
  });

  return rows.map((p) => {
    const hiddenCount = p.testCases.filter((tc) => tc.isHidden).length;
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      difficulty: p.difficulty,
      timeLimitMs: p.timeLimitMs,
      memoryLimitMb: p.memoryLimitMb,
      supportedLanguages: p.supportedLanguages,
      publicTestCases: p.testCases.length - hiddenCount,
      hiddenTestCases: hiddenCount,
      matchCount: p._count.matches,
      updatedAt: p.updatedAt.toISOString(),
    };
  });
}

function toAdminTestCaseDTO(tc: {
  id: string;
  problemId: string;
  orderIndex: number;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
  createdAt: Date;
}): AdminTestCaseDTO {
  return {
    id: tc.id,
    problemId: tc.problemId,
    orderIndex: tc.orderIndex,
    input: tc.input,
    expectedOutput: tc.expectedOutput,
    isHidden: tc.isHidden,
    points: tc.points,
    createdAt: tc.createdAt.toISOString(),
  };
}

function toAdminProblemDetailDTO(p: {
  id: string;
  slug: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  timeLimitMs: number;
  memoryLimitMb: number;
  supportedLanguages: Language[];
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  starterCode: Prisma.JsonValue;
  examples: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
  testCases: Array<{
    id: string;
    problemId: string;
    orderIndex: number;
    input: string;
    expectedOutput: string;
    isHidden: boolean;
    points: number;
    createdAt: Date;
  }>;
}): AdminProblemDetailDTO {
  return {
    id: p.id,
    slug: p.slug,
    title: p.title,
    difficulty: p.difficulty,
    timeLimitMs: p.timeLimitMs,
    memoryLimitMb: p.memoryLimitMb,
    supportedLanguages: p.supportedLanguages,
    statement: p.statement,
    inputFormat: p.inputFormat,
    outputFormat: p.outputFormat,
    constraints: p.constraints,
    starterCode: p.starterCode as Record<Language, string>,
    examples: p.examples as unknown as ProblemExampleDTO[],
    testCases: p.testCases.map(toAdminTestCaseDTO),
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

export async function getAdminProblemById(
  problemId: string,
): Promise<AdminProblemDetailDTO> {
  const problem = await prisma.problem.findUnique({
    where: { id: problemId },
    include: {
      testCases: { orderBy: { orderIndex: 'asc' } },
    },
  });
  if (!problem) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }
  return toAdminProblemDetailDTO(problem);
}

export async function createAdminProblem(
  adminId: string,
  input: AdminCreateProblemInput,
): Promise<AdminProblemDetailDTO> {
  const created = await prisma.problem
    .create({
      data: {
        title: input.title,
        slug: input.slug,
        statement: input.statement,
        inputFormat: input.inputFormat,
        outputFormat: input.outputFormat,
        constraints: input.constraints,
        difficulty: input.difficulty,
        timeLimitMs: input.timeLimitMs,
        memoryLimitMb: input.memoryLimitMb,
        supportedLanguages: input.supportedLanguages,
        starterCode: input.starterCode as Prisma.InputJsonValue,
        examples: input.examples as unknown as Prisma.InputJsonValue,
      },
      include: { testCases: { orderBy: { orderIndex: 'asc' } } },
    })
    .catch((err: unknown) => {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new AppError(
          409,
          'PROBLEM_SLUG_EXISTS',
          'A problem with this slug already exists',
        );
      }
      throw err;
    });

  await logAdminAction(adminId, 'PROBLEM_CREATED', 'PROBLEM', created.id, {
    slug: created.slug,
    title: created.title,
  });

  return toAdminProblemDetailDTO(created);
}

export async function updateAdminProblem(
  adminId: string,
  problemId: string,
  input: AdminUpdateProblemInput,
): Promise<AdminProblemDetailDTO> {
  const data: Prisma.ProblemUpdateInput = {};
  if (input.title !== undefined) data.title = input.title;
  if (input.slug !== undefined) data.slug = input.slug;
  if (input.statement !== undefined) data.statement = input.statement;
  if (input.inputFormat !== undefined) data.inputFormat = input.inputFormat;
  if (input.outputFormat !== undefined) data.outputFormat = input.outputFormat;
  if (input.constraints !== undefined) data.constraints = input.constraints;
  if (input.difficulty !== undefined) data.difficulty = input.difficulty;
  if (input.timeLimitMs !== undefined) data.timeLimitMs = input.timeLimitMs;
  if (input.memoryLimitMb !== undefined)
    data.memoryLimitMb = input.memoryLimitMb;
  if (input.supportedLanguages !== undefined)
    data.supportedLanguages = input.supportedLanguages;
  if (input.starterCode !== undefined)
    data.starterCode = input.starterCode as Prisma.InputJsonValue;
  if (input.examples !== undefined)
    data.examples = input.examples as unknown as Prisma.InputJsonValue;

  const updated = await prisma.problem
    .update({
      where: { id: problemId },
      data,
      include: { testCases: { orderBy: { orderIndex: 'asc' } } },
    })
    .catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2025') {
          throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
        }
        if (err.code === 'P2002') {
          throw new AppError(
            409,
            'PROBLEM_SLUG_EXISTS',
            'A problem with this slug already exists',
          );
        }
      }
      throw err;
    });

  await logAdminAction(adminId, 'PROBLEM_UPDATED', 'PROBLEM', updated.id, {
    slug: updated.slug,
  });

  return toAdminProblemDetailDTO(updated);
}

export async function deleteAdminProblem(
  adminId: string,
  problemId: string,
): Promise<void> {
  const matchCount = await prisma.match.count({ where: { problemId } });
  if (matchCount > 0) {
    throw new AppError(
      409,
      'PROBLEM_IN_USE',
      'Cannot delete a problem that is referenced by existing matches',
    );
  }

  const deleted = await prisma.problem
    .delete({ where: { id: problemId }, select: { id: true, slug: true } })
    .catch((err: unknown) => {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
      }
      throw err;
    });

  await logAdminAction(adminId, 'PROBLEM_DELETED', 'PROBLEM', deleted.id, {
    slug: deleted.slug,
  });
}

export async function createAdminTestCase(
  adminId: string,
  problemId: string,
  input: AdminCreateTestCaseInput,
): Promise<AdminTestCaseDTO> {
  const exists = await prisma.problem.findUnique({
    where: { id: problemId },
    select: { id: true },
  });
  if (!exists) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }

  const created = await prisma.testCase
    .create({
      data: {
        problemId,
        orderIndex: input.orderIndex,
        input: input.input,
        expectedOutput: input.expectedOutput,
        isHidden: input.isHidden,
        points: input.points,
      },
    })
    .catch((err: unknown) => {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new AppError(
          409,
          'TEST_CASE_ORDER_CONFLICT',
          'A test case with this orderIndex already exists for this problem',
        );
      }
      throw err;
    });

  await logAdminAction(adminId, 'TEST_CASE_CREATED', 'TEST_CASE', created.id, {
    problemId,
    isHidden: created.isHidden,
    orderIndex: created.orderIndex,
  });

  return toAdminTestCaseDTO(created);
}

export async function updateAdminTestCase(
  adminId: string,
  testCaseId: string,
  input: AdminUpdateTestCaseInput,
): Promise<AdminTestCaseDTO> {
  const updated = await prisma.testCase
    .update({
      where: { id: testCaseId },
      data: input,
    })
    .catch((err: unknown) => {
      if (err instanceof Prisma.PrismaClientKnownRequestError) {
        if (err.code === 'P2025') {
          throw new AppError(404, 'TEST_CASE_NOT_FOUND', 'Test case not found');
        }
        if (err.code === 'P2002') {
          throw new AppError(
            409,
            'TEST_CASE_ORDER_CONFLICT',
            'A test case with this orderIndex already exists for this problem',
          );
        }
      }
      throw err;
    });

  await logAdminAction(adminId, 'TEST_CASE_UPDATED', 'TEST_CASE', updated.id, {
    problemId: updated.problemId,
    isHidden: updated.isHidden,
  });

  return toAdminTestCaseDTO(updated);
}

export async function deleteAdminTestCase(
  adminId: string,
  testCaseId: string,
): Promise<void> {
  const deleted = await prisma.testCase
    .delete({
      where: { id: testCaseId },
      select: { id: true, problemId: true },
    })
    .catch((err: unknown) => {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2025'
      ) {
        throw new AppError(404, 'TEST_CASE_NOT_FOUND', 'Test case not found');
      }
      throw err;
    });

  await logAdminAction(adminId, 'TEST_CASE_DELETED', 'TEST_CASE', deleted.id, {
    problemId: deleted.problemId,
  });
}

export async function listAdminMatches(query: AdminMatchesQuery): Promise<{
  matches: AdminMatchItemDTO[];
  pagination: AdminPagination;
}> {
  const where: Prisma.MatchWhereInput = {};
  if (query.status) where.status = query.status;
  if (query.search) {
    where.OR = [
      { roomCode: { contains: query.search, mode: 'insensitive' } },
      { problem: { title: { contains: query.search, mode: 'insensitive' } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.match.count({ where }),
    prisma.match.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        roomCode: true,
        status: true,
        endReason: true,
        winnerId: true,
        createdAt: true,
        startedAt: true,
        finishedAt: true,
        problem: { select: { title: true } },
        players: {
          select: {
            userId: true,
            user: { select: { username: true } },
          },
        },
        _count: { select: { submissions: true } },
      },
    }),
  ]);

  return {
    matches: rows.map((m) => ({
      id: m.id,
      roomCode: m.roomCode,
      status: m.status,
      endReason: m.endReason,
      winnerId: m.winnerId,
      problemTitle: m.problem?.title ?? null,
      players: m.players.map((p) => ({
        userId: p.userId,
        username: p.user.username,
      })),
      submissionCount: m._count.submissions,
      createdAt: m.createdAt.toISOString(),
      startedAt: m.startedAt ? m.startedAt.toISOString() : null,
      finishedAt: m.finishedAt ? m.finishedAt.toISOString() : null,
    })),
    pagination: makePagination(query.page, query.limit, total),
  };
}

export async function forceCancelAdminMatch(
  adminId: string,
  matchId: string,
): Promise<AdminMatchItemDTO> {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.match.findUnique({
      where: { id: matchId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    }

    // Conditional update prevents overwriting a concurrent FINISHED/EXPIRED/CANCELLED transition.
    const changed = await tx.match.updateMany({
      where: {
        id: matchId,
        status: { in: ['WAITING', 'COUNTDOWN', 'LIVE'] },
      },
      data: {
        status: 'CANCELLED',
        endReason: 'CANCELLED',
        finishedAt: now,
      },
    });
    if (changed.count !== 1) {
      throw new AppError(
        409,
        'MATCH_ALREADY_TERMINAL',
        'Match is already in a terminal state',
      );
    }

    return tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: {
        problem: { select: { title: true } },
        players: {
          include: { user: { select: { id: true, username: true } } },
          orderBy: { joinedAt: 'asc' },
        },
        _count: { select: { submissions: true } },
      },
    });
  });

  const players: RoomPlayerDTO[] = updated.players.map((p) => ({
    userId: p.userId,
    username: p.user.username,
    role: p.userId === updated.hostId ? 'HOST' : 'GUEST',
    isReady: p.isReady,
    bestPassed: p.bestPassed,
    bestTotal: p.bestTotal,
    connectionStatus: p.connectionStatus,
    disconnectedAt: p.disconnectedAt ? p.disconnectedAt.toISOString() : null,
    joinedAt: p.joinedAt.toISOString(),
  }));

  const state: RoomStateDTO = {
    id: updated.id,
    roomCode: updated.roomCode,
    status: updated.status,
    endReason: updated.endReason,
    hostId: updated.hostId,
    problemId: updated.problemId,
    waitingExpiresAt: updated.waitingExpiresAt.toISOString(),
    countdownEndsAt: updated.countdownEndsAt
      ? updated.countdownEndsAt.toISOString()
      : null,
    startedAt: updated.startedAt ? updated.startedAt.toISOString() : null,
    endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
    finishedAt: updated.finishedAt ? updated.finishedAt.toISOString() : null,
    winnerId: updated.winnerId,
    createdAt: updated.createdAt.toISOString(),
    serverNow: now.toISOString(),
    maxPlayers: 2,
    bothReady: false,
    players,
  };

  emitMatchEnd(state);
  await logAdminAction(adminId, 'MATCH_FORCE_CANCELLED', 'MATCH', updated.id, {
    roomCode: updated.roomCode,
  });

  return {
    id: updated.id,
    roomCode: updated.roomCode,
    status: updated.status,
    endReason: updated.endReason,
    winnerId: updated.winnerId,
    problemTitle: updated.problem?.title ?? null,
    players: updated.players.map((p) => ({
      userId: p.userId,
      username: p.user.username,
    })),
    submissionCount: updated._count.submissions,
    createdAt: updated.createdAt.toISOString(),
    startedAt: updated.startedAt ? updated.startedAt.toISOString() : null,
    finishedAt: updated.finishedAt ? updated.finishedAt.toISOString() : null,
  };
}

export async function getAdminMatchDetail(
  matchId: string,
): Promise<AdminMatchDetailDTO> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      roomCode: true,
      status: true,
      endReason: true,
      winnerId: true,
      createdAt: true,
      startedAt: true,
      finishedAt: true,
      problem: { select: { title: true } },
      players: {
        select: {
          userId: true,
          user: { select: { username: true } },
        },
        orderBy: { joinedAt: 'asc' },
      },
      submissions: {
        orderBy: { sequenceNumber: 'desc' },
        select: {
          id: true,
          userId: true,
          language: true,
          code: true,
          verdict: true,
          passed: true,
          total: true,
          sequenceNumber: true,
          executionTime: true,
          memoryUsed: true,
          errorMessage: true,
          receivedAt: true,
          judgedAt: true,
          user: { select: { username: true } },
        },
      },
    },
  });

  if (!match) {
    throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
  }

  return {
    id: match.id,
    roomCode: match.roomCode,
    status: match.status,
    endReason: match.endReason,
    winnerId: match.winnerId,
    problemTitle: match.problem?.title ?? null,
    players: match.players.map((p) => ({
      userId: p.userId,
      username: p.user.username,
    })),
    submissionCount: match.submissions.length,
    createdAt: match.createdAt.toISOString(),
    startedAt: match.startedAt ? match.startedAt.toISOString() : null,
    finishedAt: match.finishedAt ? match.finishedAt.toISOString() : null,
    submissions: match.submissions.map((s) => ({
      id: s.id,
      userId: s.userId,
      username: s.user.username,
      language: s.language,
      code: s.code,
      verdict: s.verdict,
      passed: s.passed,
      total: s.total,
      sequenceNumber: s.sequenceNumber,
      executionTime: s.executionTime,
      memoryUsed: s.memoryUsed,
      errorMessage: s.errorMessage,
      receivedAt: s.receivedAt.toISOString(),
      judgedAt: s.judgedAt ? s.judgedAt.toISOString() : null,
    })),
  };
}

export async function listAdminSubmissions(
  query: AdminSubmissionsQuery,
): Promise<{
  submissions: AdminSubmissionListItemDTO[];
  pagination: AdminPagination;
}> {
  const where: Prisma.SubmissionWhereInput = {};
  if (query.verdict) where.verdict = query.verdict;
  if (query.language) where.language = query.language;
  if (query.search) {
    where.OR = [
      { user: { username: { contains: query.search, mode: 'insensitive' } } },
      {
        match: {
          problem: { title: { contains: query.search, mode: 'insensitive' } },
        },
      },
      {
        match: {
          roomCode: { contains: query.search, mode: 'insensitive' },
        },
      },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.submission.count({ where }),
    prisma.submission.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { receivedAt: 'desc' },
      select: {
        id: true,
        matchId: true,
        userId: true,
        language: true,
        verdict: true,
        passed: true,
        total: true,
        sequenceNumber: true,
        executionTime: true,
        memoryUsed: true,
        receivedAt: true,
        judgedAt: true,
        user: { select: { username: true } },
        match: {
          select: {
            roomCode: true,
            problem: { select: { title: true } },
          },
        },
      },
    }),
  ]);

  return {
    submissions: rows.map((s) => ({
      id: s.id,
      matchId: s.matchId,
      roomCode: s.match.roomCode,
      problemTitle: s.match.problem?.title ?? null,
      userId: s.userId,
      username: s.user.username,
      language: s.language,
      verdict: s.verdict,
      passed: s.passed,
      total: s.total,
      sequenceNumber: s.sequenceNumber,
      executionTime: s.executionTime,
      memoryUsed: s.memoryUsed,
      receivedAt: s.receivedAt.toISOString(),
      judgedAt: s.judgedAt ? s.judgedAt.toISOString() : null,
    })),
    pagination: makePagination(query.page, query.limit, total),
  };
}

export async function getAdminSubmissionById(
  adminId: string,
  submissionId: string,
): Promise<AdminSubmissionInspectDTO> {
  const s = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      matchId: true,
      userId: true,
      language: true,
      code: true,
      verdict: true,
      passed: true,
      total: true,
      sequenceNumber: true,
      executionTime: true,
      memoryUsed: true,
      errorMessage: true,
      receivedAt: true,
      judgedAt: true,
      user: { select: { username: true } },
      match: {
        select: {
          roomCode: true,
          problem: { select: { title: true } },
        },
      },
    },
  });

  if (!s) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  }

  await logAdminAction(adminId, 'SUBMISSION_INSPECTED', 'Submission', s.id, {
    matchId: s.matchId,
    ownerUserId: s.userId,
  });

  return {
    id: s.id,
    matchId: s.matchId,
    roomCode: s.match.roomCode,
    problemTitle: s.match.problem?.title ?? null,
    userId: s.userId,
    username: s.user.username,
    language: s.language,
    code: s.code,
    verdict: s.verdict,
    passed: s.passed,
    total: s.total,
    sequenceNumber: s.sequenceNumber,
    executionTime: s.executionTime,
    memoryUsed: s.memoryUsed,
    errorMessage: s.errorMessage,
    receivedAt: s.receivedAt.toISOString(),
    judgedAt: s.judgedAt ? s.judgedAt.toISOString() : null,
  };
}

export async function cleanupExpiredTokens(
  adminId: string,
): Promise<AdminTokenCleanupResultDTO> {
  const now = new Date();
  const [refreshDeleted, resetDeleted, verifyDeleted] = await Promise.all([
    prisma.refreshSession.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: now } }, { revokedAt: { not: null } }],
      },
    }),
    prisma.passwordResetToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
      },
    }),
    prisma.emailVerificationToken.deleteMany({
      where: {
        OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }],
      },
    }),
  ]);

  const result: AdminTokenCleanupResultDTO = {
    revokedOrExpiredRefreshSessions: refreshDeleted.count,
    expiredOrUsedPasswordResetTokens: resetDeleted.count,
    expiredOrUsedEmailVerificationTokens: verifyDeleted.count,
  };

  await logAdminAction(
    adminId,
    'MAINTENANCE_TOKENS_CLEANED',
    'System',
    'tokens',
    result as unknown as Prisma.InputJsonValue,
  );

  return result;
}

export async function listAdminAuditLogs(
  query: AdminAuditLogsQuery,
): Promise<{
  logs: AdminAuditLogDTO[];
  pagination: AdminPagination;
}> {
  const where: Prisma.AdminAuditLogWhereInput = {};
  if (query.action) {
    where.action = query.action;
  }
  if (query.targetType) {
    where.targetType = { equals: query.targetType, mode: 'insensitive' };
  }
  if (query.search) {
    where.OR = [
      { action: { contains: query.search, mode: 'insensitive' } },
      { targetId: { contains: query.search, mode: 'insensitive' } },
      { admin: { username: { contains: query.search, mode: 'insensitive' } } },
    ];
  }
  if (query.from || query.to) {
    const createdAt: Prisma.DateTimeFilter = {};
    if (query.from) {
      const d = new Date(query.from);
      if (!Number.isNaN(d.getTime())) createdAt.gte = d;
    }
    if (query.to) {
      const d = new Date(query.to);
      if (!Number.isNaN(d.getTime())) {
        // Include the whole end day if a YYYY-MM-DD date is passed.
        if (query.to.length === 10) d.setUTCHours(23, 59, 59, 999);
        createdAt.lte = d;
      }
    }
    if (Object.keys(createdAt).length > 0) where.createdAt = createdAt;
  }

  const skip = (query.page - 1) * query.limit;
  const [total, rows] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        admin: { select: { username: true } },
      },
    }),
  ]);

  return {
    logs: rows.map((l) => ({
      id: l.id,
      adminId: l.adminId,
      adminUsername: l.admin.username,
      action: l.action,
      targetType: l.targetType,
      targetId: l.targetId,
      details: l.details,
      createdAt: l.createdAt.toISOString(),
    })),
    pagination: makePagination(query.page, query.limit, total),
  };
}

export async function getAdminAnalytics(): Promise<AdminAnalyticsDTO> {
  const now = Date.now();
  const since7d = new Date(now - 7 * 24 * 60 * 60 * 1000);
  const since30d = new Date(now - 30 * 24 * 60 * 60 * 1000);

  const [
    users7d,
    matches7d,
    subs7d,
    ac7d,
    users30d,
    matches30d,
    subs30d,
    ac30d,
    verdictGroups,
    languageGroups,
    problems,
  ] = await Promise.all([
    prisma.user.count({ where: { createdAt: { gte: since7d } } }),
    prisma.match.count({ where: { createdAt: { gte: since7d } } }),
    prisma.submission.count({ where: { receivedAt: { gte: since7d } } }),
    prisma.submission.count({
      where: { receivedAt: { gte: since7d }, verdict: 'ACCEPTED' },
    }),
    prisma.user.count({ where: { createdAt: { gte: since30d } } }),
    prisma.match.count({ where: { createdAt: { gte: since30d } } }),
    prisma.submission.count({ where: { receivedAt: { gte: since30d } } }),
    prisma.submission.count({
      where: { receivedAt: { gte: since30d }, verdict: 'ACCEPTED' },
    }),
    prisma.submission.groupBy({
      by: ['verdict'],
      _count: { verdict: true },
    }),
    prisma.submission.groupBy({
      by: ['language'],
      _count: { language: true },
    }),
    prisma.problem.findMany({
      orderBy: { title: 'asc' },
      select: {
        id: true,
        title: true,
        slug: true,
        difficulty: true,
        _count: { select: { matches: true } },
        matches: {
          select: {
            submissions: {
              select: { verdict: true },
            },
          },
        },
      },
    }),
  ]);

  const problemStats = problems.map((p) => {
    let submissionCount = 0;
    let acceptedCount = 0;
    for (const m of p.matches) {
      for (const s of m.submissions) {
        submissionCount++;
        if (s.verdict === 'ACCEPTED') acceptedCount++;
      }
    }
    return {
      problemId: p.id,
      title: p.title,
      slug: p.slug,
      difficulty: p.difficulty,
      matchCount: p._count.matches,
      submissionCount,
      acceptedCount,
      acceptanceRate:
        submissionCount > 0
          ? Math.round((acceptedCount / submissionCount) * 100)
          : 0,
    };
  });

  return {
    window7d: {
      newUsers: users7d,
      matches: matches7d,
      submissions: subs7d,
      acceptedSubmissions: ac7d,
    },
    window30d: {
      newUsers: users30d,
      matches: matches30d,
      submissions: subs30d,
      acceptedSubmissions: ac30d,
    },
    verdictBreakdown: verdictGroups
      .map((g) => ({ verdict: g.verdict, count: g._count.verdict }))
      .sort((a, b) => b.count - a.count),
    languageBreakdown: languageGroups
      .map((g) => ({ language: g.language, count: g._count.language }))
      .sort((a, b) => b.count - a.count),
    problemStats,
  };
}

export async function cloneAdminProblem(
  adminId: string,
  problemId: string,
  input: AdminCloneProblemInput,
): Promise<AdminProblemDetailDTO> {
  const source = await prisma.problem.findUnique({
    where: { id: problemId },
    include: { testCases: { orderBy: { orderIndex: 'asc' } } },
  });
  if (!source) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }

  const suffix = Date.now().toString(36).slice(-4);
  const newSlug = input.slug ?? `${source.slug}-copy-${suffix}`.slice(0, 120);
  const newTitle = input.title ?? `${source.title} (Copy)`.slice(0, 120);

  const cloned = await prisma.problem
    .create({
      data: {
        title: newTitle,
        slug: newSlug,
        statement: source.statement,
        inputFormat: source.inputFormat,
        outputFormat: source.outputFormat,
        constraints: source.constraints,
        difficulty: source.difficulty,
        timeLimitMs: source.timeLimitMs,
        memoryLimitMb: source.memoryLimitMb,
        supportedLanguages: source.supportedLanguages,
        starterCode: source.starterCode as Prisma.InputJsonValue,
        examples: source.examples as Prisma.InputJsonValue,
        testCases: {
          create: source.testCases.map((tc) => ({
            orderIndex: tc.orderIndex,
            input: tc.input,
            expectedOutput: tc.expectedOutput,
            isHidden: tc.isHidden,
            points: tc.points,
          })),
        },
      },
      include: { testCases: { orderBy: { orderIndex: 'asc' } } },
    })
    .catch((err: unknown) => {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new AppError(
          409,
          'PROBLEM_SLUG_EXISTS',
          'A problem with that slug already exists',
        );
      }
      throw err;
    });

  await logAdminAction(adminId, 'PROBLEM_CLONED', 'PROBLEM', cloned.id, {
    sourceProblemId: source.id,
    slug: cloned.slug,
    copiedTestCases: source.testCases.length,
  });

  return getAdminProblemById(cloned.id);
}

export async function bulkImportAdminTestCases(
  adminId: string,
  problemId: string,
  input: AdminBulkTestCasesInput,
): Promise<{ importedCount: number; testCases: AdminTestCaseDTO[] }> {
  const exists = await prisma.problem.findUnique({
    where: { id: problemId },
    select: { id: true },
  });
  if (!exists) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }

  const saved = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const tc of input.testCases) {
      const row = await tx.testCase.upsert({
        where: {
          problemId_orderIndex: {
            problemId,
            orderIndex: tc.orderIndex,
          },
        },
        create: {
          problemId,
          orderIndex: tc.orderIndex,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden,
          points: tc.points,
        },
        update: {
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden,
          points: tc.points,
        },
      });
      out.push(row);
    }
    return out;
  });

  await logAdminAction(
    adminId,
    'TEST_CASES_BULK_IMPORTED',
    'PROBLEM',
    problemId,
    { importedCount: saved.length },
  );

  return {
    importedCount: saved.length,
    testCases: saved.map(toAdminTestCaseDTO),
  };
}

export async function dryRunAdminProblem(
  adminId: string,
  problemId: string,
  input: AdminDryRunInput,
): Promise<AdminDryRunResultDTO> {
  if (Buffer.byteLength(input.code, 'utf8') > env.MAX_CODE_BYTES) {
    throw new AppError(400, 'CODE_TOO_LARGE', 'Code exceeds maximum size limit');
  }

  const problem = await prisma.problem.findUnique({
    where: { id: problemId },
    include: { testCases: { orderBy: { orderIndex: 'asc' } } },
  });
  if (!problem) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }
  if (problem.testCases.length === 0) {
    throw new AppError(
      400,
      'NO_TEST_CASES',
      'Add at least one test case before running a dry run',
    );
  }

  const provider = getActiveJudgeProvider();
  const batch = await provider.executeBatch({
    language: input.language,
    code: input.code,
    timeLimitMs: problem.timeLimitMs,
    memoryLimitMb: problem.memoryLimitMb,
    timeoutMs: env.JUDGE_TIMEOUT_MS,
    testCases: problem.testCases.map((tc) => ({
      orderIndex: tc.orderIndex,
      input: tc.input,
      expectedOutput: tc.expectedOutput,
      isHidden: tc.isHidden,
    })),
  });

  const byIndex = new Map(problem.testCases.map((tc) => [tc.orderIndex, tc]));

  await logAdminAction(adminId, 'PROBLEM_DRY_RUN', 'PROBLEM', problemId, {
    language: input.language,
    verdict: batch.verdict,
    passed: batch.passed,
    total: batch.total,
  });

  return {
    verdict: batch.verdict,
    passed: batch.passed,
    total: batch.total,
    executionTimeMs: batch.executionTimeMs,
    memoryKb: batch.memoryKb,
    errorMessage: batch.errorMessage,
    cases: batch.cases.map((c) => {
      const tc = byIndex.get(c.orderIndex);
      return {
        orderIndex: c.orderIndex,
        isHidden: tc?.isHidden ?? true,
        passed: c.passed,
        verdict: c.verdict,
        stdout: c.stdout,
        expectedOutput: tc?.expectedOutput ?? '',
        stderr: c.stderr,
        compileOutput: c.compileOutput,
        executionTimeMs: c.executionTimeMs,
        memoryKb: c.memoryKb,
      };
    }),
  };
}

export async function listAdminUserSessions(
  userId: string,
): Promise<AdminUserSessionDTO[]> {
  const now = new Date();
  const rows = await prisma.refreshSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      expiresAt: true,
    },
  });
  return rows.map((r) => ({
    id: r.id,
    userAgent: r.userAgent,
    ipAddress: r.ipAddress,
    createdAt: r.createdAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
  }));
}

export async function revokeSingleAdminUserSession(
  adminId: string,
  targetUserId: string,
  sessionId: string,
): Promise<{ revoked: boolean }> {
  const now = new Date();
  const updated = await prisma.refreshSession.updateMany({
    where: { id: sessionId, userId: targetUserId, revokedAt: null },
    data: { revokedAt: now },
  });
  if (updated.count === 0) {
    throw new AppError(404, 'SESSION_NOT_FOUND', 'Active session not found');
  }
  await logAdminAction(adminId, 'USER_SESSION_REVOKED', 'User', targetUserId, {
    sessionId,
  });
  return { revoked: true };
}

export async function sendAdminUserPasswordReset(
  adminId: string,
  targetUserId: string,
  ipAddress?: string,
): Promise<{ message: string }> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, email: true },
  });
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }
  const result = await requestPasswordReset(
    { email: user.email },
    { ipAddress },
  );
  await logAdminAction(
    adminId,
    'USER_PASSWORD_RESET_SENT',
    'User',
    targetUserId,
  );
  return result;
}

export async function reconcileOverdueMatchesAdmin(
  adminId: string,
): Promise<{
  started: number;
  timedOut: number;
  forfeited: number;
  expiredWaiting: number;
}> {
  const result = await reconcileMatches(new Date());
  await logAdminAction(
    adminId,
    'MAINTENANCE_MATCHES_RECONCILED',
    'System',
    'matches',
    result as unknown as Prisma.InputJsonValue,
  );
  return result;
}

export async function bulkUserActionAdmin(
  adminId: string,
  input: AdminBulkUserActionInput,
): Promise<{ affectedCount: number; skippedIds: string[] }> {
  const uniqueIds = Array.from(new Set(input.userIds));
  const skippedIds: string[] = [];
  let affectedCount = 0;

  if (input.action === 'REVOKE_SESSIONS') {
    const now = new Date();
    const res = await prisma.refreshSession.updateMany({
      where: { userId: { in: uniqueIds }, revokedAt: null },
      data: { revokedAt: now },
    });
    for (const uid of uniqueIds) disconnectUserSockets(uid);
    affectedCount = res.count;
  } else {
    const suspend = input.action === 'SUSPEND';
    await prisma.$transaction(async (tx) => {
      if (suspend) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('code_battle_arena:last_admin'))`;
      }
      for (const targetId of uniqueIds) {
        if (suspend && targetId === adminId) {
          skippedIds.push(targetId);
          continue;
        }
        const target = await tx.user.findUnique({
          where: { id: targetId },
          select: { id: true, role: true, isSuspended: true },
        });
        if (!target) {
          skippedIds.push(targetId);
          continue;
        }
        if (suspend && target.role === 'ADMIN' && !target.isSuspended) {
          const activeAdmins = await tx.user.count({
            where: { role: 'ADMIN', isSuspended: false },
          });
          if (activeAdmins <= 1) {
            skippedIds.push(targetId);
            continue;
          }
        }
        await tx.user.update({
          where: { id: targetId },
          data: { isSuspended: suspend },
        });
        if (suspend) {
          await tx.refreshSession.updateMany({
            where: { userId: targetId, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        affectedCount++;
      }
    });
    if (suspend) {
      for (const uid of uniqueIds) {
        if (!skippedIds.includes(uid)) disconnectUserSockets(uid);
      }
    }
  }

  await logAdminAction(adminId, 'USERS_BULK_ACTION', 'User', 'bulk', {
    action: input.action,
    requestedCount: uniqueIds.length,
    affectedCount,
    skippedCount: skippedIds.length,
    ...(input.reason ? { reason: input.reason } : {}),
  });

  return { affectedCount, skippedIds };
}

export async function forceDrawAdminMatch(
  adminId: string,
  matchId: string,
  reason?: string,
): Promise<AdminMatchItemDTO> {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.match.findUnique({
      where: { id: matchId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new AppError(404, 'MATCH_NOT_FOUND', 'Match not found');
    }
    if (
      existing.status !== 'WAITING' &&
      existing.status !== 'COUNTDOWN' &&
      existing.status !== 'LIVE'
    ) {
      throw new AppError(
        409,
        'MATCH_NOT_ACTIVE',
        'Only WAITING, COUNTDOWN, or LIVE matches can be forced to draw',
      );
    }

    const res = await tx.match.updateMany({
      where: {
        id: matchId,
        status: { in: ['WAITING', 'COUNTDOWN', 'LIVE'] },
      },
      data: {
        status: 'FINISHED',
        endReason: 'TIMEOUT_DRAW',
        winnerId: null,
        finishedAt: now,
      },
    });
    if (res.count !== 1) {
      throw new AppError(
        409,
        'MATCH_NOT_ACTIVE',
        'Match is no longer active',
      );
    }

    return tx.match.findUniqueOrThrow({
      where: { id: matchId },
      select: {
        id: true,
        roomCode: true,
        status: true,
        endReason: true,
        hostId: true,
        problemId: true,
        waitingExpiresAt: true,
        countdownEndsAt: true,
        startedAt: true,
        endsAt: true,
        finishedAt: true,
        winnerId: true,
        createdAt: true,
        problem: { select: { title: true } },
        players: {
          orderBy: { joinedAt: 'asc' },
          select: {
            userId: true,
            isReady: true,
            bestPassed: true,
            bestTotal: true,
            connectionStatus: true,
            disconnectedAt: true,
            joinedAt: true,
            user: { select: { username: true } },
          },
        },
        _count: { select: { submissions: true } },
      },
    });
  });

  const players: RoomPlayerDTO[] = updated.players.map((p) => ({
    userId: p.userId,
    username: p.user.username,
    role: p.userId === updated.hostId ? 'HOST' : 'GUEST',
    isHost: p.userId === updated.hostId,
    isReady: p.isReady,
    bestPassed: p.bestPassed,
    bestTotal: p.bestTotal,
    connectionStatus: p.connectionStatus,
    disconnectedAt: p.disconnectedAt ? p.disconnectedAt.toISOString() : null,
    joinedAt: p.joinedAt.toISOString(),
  }));

  const state: RoomStateDTO = {
    id: updated.id,
    roomCode: updated.roomCode,
    status: updated.status,
    endReason: updated.endReason,
    hostId: updated.hostId,
    problemId: updated.problemId,
    waitingExpiresAt: updated.waitingExpiresAt.toISOString(),
    countdownEndsAt: updated.countdownEndsAt
      ? updated.countdownEndsAt.toISOString()
      : null,
    startedAt: updated.startedAt ? updated.startedAt.toISOString() : null,
    endsAt: updated.endsAt ? updated.endsAt.toISOString() : null,
    finishedAt: updated.finishedAt ? updated.finishedAt.toISOString() : null,
    winnerId: updated.winnerId,
    createdAt: updated.createdAt.toISOString(),
    serverNow: now.toISOString(),
    maxPlayers: 2,
    bothReady: false,
    players,
  };

  emitMatchEnd(state);

  await logAdminAction(adminId, 'MATCH_FORCE_DRAW', 'MATCH', matchId, {
    ...(reason ? { reason } : {}),
  });

  return {
    id: updated.id,
    roomCode: updated.roomCode,
    status: updated.status,
    endReason: updated.endReason,
    winnerId: updated.winnerId,
    problemTitle: updated.problem?.title ?? null,
    players: updated.players.map((p) => ({
      userId: p.userId,
      username: p.user.username,
    })),
    submissionCount: updated._count.submissions,
    createdAt: updated.createdAt.toISOString(),
    startedAt: updated.startedAt ? updated.startedAt.toISOString() : null,
    finishedAt: updated.finishedAt ? updated.finishedAt.toISOString() : null,
  };
}

export async function rejudgeAdminSubmission(
  adminId: string,
  submissionId: string,
): Promise<{ queued: boolean; submissionId: string }> {
  const existing = await prisma.submission.findUnique({
    where: { id: submissionId },
    select: { id: true, matchId: true, verdict: true },
  });
  if (!existing) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  }
  if (existing.verdict !== 'JUDGE_ERROR') {
    throw new AppError(
      409,
      'SUBMISSION_NOT_REJUDGABLE',
      'Only JUDGE_ERROR submissions can be re-queued for judging',
    );
  }

  await prisma.submission.update({
    where: { id: submissionId },
    data: { verdict: 'QUEUED', errorMessage: null },
  });

  getJudgeQueue().enqueue(submissionId, () =>
    processSubmissionJob(submissionId),
  );

  await logAdminAction(adminId, 'SUBMISSION_REJUDGED', 'Submission', submissionId, {
    matchId: existing.matchId,
  });

  return { queued: true, submissionId };
}
