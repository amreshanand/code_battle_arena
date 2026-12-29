import type {
  AiAdminCopilotInput,
  AiCodeReviewInput,
  AiGenerateProblemInput,
  AiTutorInput,
} from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { prisma } from '../../config/prisma.js';
import { getAiProvider } from '../../services/ai/ai.service.js';
import { AppError } from '../../utils/errors.js';

export const aiTutorHandler: RequestHandler = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    // Competitive integrity: block AI Tutor while the user is in a LIVE 1v1 match.
    const liveMatch = await prisma.match.findFirst({
      where: {
        status: 'LIVE',
        players: { some: { userId: req.user.id } },
      },
      select: { id: true },
    });
    if (liveMatch) {
      throw new AppError(
        403,
        'AI_DISABLED_DURING_LIVE_MATCH',
        'AI Tutor is disabled during live 1v1 matches for fairness.',
      );
    }

    const input = req.body as AiTutorInput;
    let problemTitle: string | undefined;
    let problemDifficulty: 'EASY' | 'MEDIUM' | 'HARD' | undefined;
    let problemStatement: string | undefined;

    if (input.problemSlug) {
      const problem = await prisma.problem.findUnique({
        where: { slug: input.problemSlug },
        select: {
          title: true,
          difficulty: true,
          statement: true,
        },
      });
      if (problem) {
        problemTitle = problem.title;
        problemDifficulty = problem.difficulty;
        problemStatement = problem.statement;
      }
    }

    const [statsMatches, totalSubs, acceptedSubs] = await Promise.all([
      prisma.match.findMany({
        where: { players: { some: { userId: req.user.id } }, status: 'FINISHED' },
        select: { winnerId: true },
      }),
      prisma.submission.count({ where: { userId: req.user.id } }),
      prisma.submission.count({
        where: { userId: req.user.id, verdict: 'ACCEPTED' },
      }),
    ]);
    const wins = statsMatches.filter((m) => m.winnerId === req.user?.id).length;
    const statsSummary = `${statsMatches.length} finished matches (${wins} wins), ${acceptedSubs}/${totalSubs} accepted submissions.`;

    const result = await getAiProvider().askTutor({
      message: input.message,
      mode: input.mode ?? 'hint',
      username: req.user.username,
      statsSummary,
      problemTitle,
      problemDifficulty,
      problemStatement,
      language: input.language,
      history: input.history ?? [],
    });

    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};

export const aiReviewSubmissionHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const { submissionId } = req.body as AiCodeReviewInput;

    const submission = await prisma.submission.findUnique({
      where: { id: submissionId },
      select: {
        id: true,
        userId: true,
        language: true,
        code: true,
        verdict: true,
        passed: true,
        total: true,
        executionTime: true,
        match: {
          select: {
            status: true,
            problem: {
              select: {
                title: true,
                difficulty: true,
              },
            },
          },
        },
      },
    });

    if (!submission) {
      throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
    }
    if (submission.userId !== req.user.id) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You can only request AI review for your own submissions',
      );
    }
    if (submission.match.status !== 'FINISHED') {
      throw new AppError(
        409,
        'MATCH_NOT_FINISHED',
        'AI code review is only available after the match has finished',
      );
    }

    const review = await getAiProvider().reviewCode({
      problemTitle: submission.match.problem?.title ?? 'Practice Problem',
      problemDifficulty: submission.match.problem?.difficulty ?? 'MEDIUM',
      language: submission.language,
      verdict: submission.verdict,
      code: submission.code,
      passed: submission.passed,
      total: submission.total,
      executionTimeMs: submission.executionTime,
    });

    res.status(200).json({ ok: true, data: { review } });
  } catch (err) {
    next(err);
  }
};

export const aiGenerateProblemHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const input = req.body as AiGenerateProblemInput;
    const draft = await getAiProvider().generateProblem(input);
    res.status(200).json({ ok: true, data: { draft } });
  } catch (err) {
    next(err);
  }
};

export const aiAdminCopilotHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as AiAdminCopilotInput;
    const now = new Date();
    const [
      totalUsers,
      admins,
      suspended,
      verified,
      activeSessions,
      totalProblems,
      easyCount,
      mediumCount,
      hardCount,
      recentProblems,
      totalMatches,
      activeMatches,
      activeMatchList,
      totalSubmissions,
      acceptedSubmissions,
      recentLogs,
      sampleUsers,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'ADMIN' } }),
      prisma.user.count({ where: { isSuspended: true } }),
      prisma.user.count({ where: { emailVerifiedAt: { not: null } } }),
      prisma.refreshSession.count({
        where: { revokedAt: null, expiresAt: { gt: now } },
      }),
      prisma.problem.count(),
      prisma.problem.count({ where: { difficulty: 'EASY' } }),
      prisma.problem.count({ where: { difficulty: 'MEDIUM' } }),
      prisma.problem.count({ where: { difficulty: 'HARD' } }),
      prisma.problem.findMany({
        take: 20,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          slug: true,
          title: true,
          difficulty: true,
          _count: { select: { testCases: true } },
        },
      }),
      prisma.match.count(),
      prisma.match.count({
        where: { status: { in: ['WAITING', 'COUNTDOWN', 'LIVE'] } },
      }),
      prisma.match.findMany({
        where: { status: { in: ['WAITING', 'COUNTDOWN', 'LIVE'] } },
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          roomCode: true,
          status: true,
          problem: { select: { title: true } },
        },
      }),
      prisma.submission.count(),
      prisma.submission.count({ where: { verdict: 'ACCEPTED' } }),
      prisma.adminAuditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
        select: { action: true, targetType: true },
      }),
      prisma.user.findMany({
        take: 12,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          username: true,
          role: true,
          isSuspended: true,
          emailVerifiedAt: true,
        },
      }),
    ]);

    const acceptanceRatePct =
      totalSubmissions > 0
        ? Math.round((acceptedSubmissions / totalSubmissions) * 100)
        : 0;

    const result = await getAiProvider().runAdminCopilot({
      message: input.message,
      history: input.history ?? [],
      snapshot: {
        totalUsers,
        admins,
        suspended,
        unverified: Math.max(0, totalUsers - verified),
        activeSessions,
        totalProblems,
        problemsByDifficulty: {
          easy: easyCount,
          medium: mediumCount,
          hard: hardCount,
        },
        recentProblems: recentProblems.map((p) => ({
          id: p.id,
          slug: p.slug,
          title: p.title,
          difficulty: p.difficulty,
          testCaseCount: p._count.testCases,
        })),
        totalMatches,
        activeMatches,
        activeMatchList: activeMatchList.map((m) => ({
          id: m.id,
          roomCode: m.roomCode,
          status: m.status,
          problemTitle: m.problem?.title ?? null,
        })),
        totalSubmissions,
        acceptedSubmissions,
        acceptanceRatePct,
        sampleUsers: sampleUsers.map((u) => ({
          id: u.id,
          username: u.username,
          role: u.role,
          isSuspended: u.isSuspended,
          emailVerified: u.emailVerifiedAt !== null,
        })),
        judgeProvider: env.JUDGE_PROVIDER,
        emailProvider: env.effectiveEmailProvider,
        recentAuditActions: recentLogs.map((l) =>
          l.targetType ? `${l.action} (${l.targetType})` : l.action,
        ),
      },
    });

    res.status(200).json({ ok: true, data: result });
  } catch (err) {
    next(err);
  }
};
