import type { ApiResponse, UserStatsResponse } from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../../utils/errors.js';
import { getUserStats } from './users.service.js';

export const getMyStatsHandler: RequestHandler = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const stats = await getUserStats(req.user.id);
    const body: ApiResponse<UserStatsResponse> = {
      ok: true,
      data: { stats },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};
