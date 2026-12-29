import type {
  AiCodeReviewInput,
  AiGenerateProblemInput,
  AiTutorInput,
} from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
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

    const result = await getAiProvider().askTutor({
      message: input.message,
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
