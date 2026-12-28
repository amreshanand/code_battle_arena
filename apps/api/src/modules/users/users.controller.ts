import type {
  ApiResponse,
  PublicProfileResponse,
  UpdateUserPreferencesInput,
  UserInsightsResponse,
  UserPreferencesResponse,
  UserStatsResponse,
} from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
import { AppError } from '../../utils/errors.js';
import {
  getPublicProfileByUsername,
  getUserInsights,
  getUserPreferences,
  getUserStats,
  resetUserPreferences,
  updateUserPreferences,
} from './users.service.js';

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

export const getMyInsightsHandler: RequestHandler = async (req, res, next) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const insights = await getUserInsights(req.user.id);
    const body: ApiResponse<UserInsightsResponse> = {
      ok: true,
      data: { insights },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getMyPreferencesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const preferences = await getUserPreferences(req.user.id);
    const body: ApiResponse<UserPreferencesResponse> = {
      ok: true,
      data: { preferences },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const updateMyPreferencesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const input = req.body as UpdateUserPreferencesInput;
    const preferences = await updateUserPreferences(req.user.id, input);
    const body: ApiResponse<UserPreferencesResponse> = {
      ok: true,
      data: { preferences },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const resetMyPreferencesHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const preferences = await resetUserPreferences(req.user.id);
    const body: ApiResponse<UserPreferencesResponse> = {
      ok: true,
      data: { preferences },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const getPublicProfileHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    const { username } = req.params as { username: string };
    const profile = await getPublicProfileByUsername(username, req.user.id);
    const body: ApiResponse<PublicProfileResponse> = {
      ok: true,
      data: { profile },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};
