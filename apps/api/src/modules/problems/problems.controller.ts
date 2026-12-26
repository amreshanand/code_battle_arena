import type {
  ApiResponse,
  ProblemDetailResponse,
  ProblemsListResponse,
} from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../../utils/errors.js';
import {
  getPublicProblemBySlug,
  listProblems,
} from './problems.service.js';

export const listProblemsHandler: RequestHandler = async (_req, res, next) => {
  try {
    const problems = await listProblems();
    const body: ApiResponse<ProblemsListResponse> = {
      ok: true,
      data: { problems },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getProblemBySlugHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    const slug = req.params.slug;
    if (typeof slug !== 'string' || slug.length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Missing problem slug');
    }
    const problem = await getPublicProblemBySlug(slug);
    const body: ApiResponse<ProblemDetailResponse> = {
      ok: true,
      data: { problem },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};
