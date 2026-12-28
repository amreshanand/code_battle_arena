import {
  publicProfileUsernameParamSchema,
  updateUserPreferencesSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  getMyInsightsHandler,
  getMyPreferencesHandler,
  getMyStatsHandler,
  getPublicProfileHandler,
  resetMyPreferencesHandler,
  updateMyPreferencesHandler,
} from './users.controller.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.get('/me/stats', getMyStatsHandler);
usersRouter.get('/me/insights', getMyInsightsHandler);
usersRouter.get('/me/preferences', getMyPreferencesHandler);
usersRouter.patch(
  '/me/preferences',
  validateBody(updateUserPreferencesSchema),
  updateMyPreferencesHandler,
);
usersRouter.post('/me/preferences/reset', resetMyPreferencesHandler);
usersRouter.get(
  '/:username/profile',
  validateParams(publicProfileUsernameParamSchema),
  getPublicProfileHandler,
);
