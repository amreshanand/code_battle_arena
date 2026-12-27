import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { getMyStatsHandler } from './users.controller.js';

export const usersRouter = Router();

usersRouter.use(requireAuth);
usersRouter.get('/me/stats', getMyStatsHandler);
