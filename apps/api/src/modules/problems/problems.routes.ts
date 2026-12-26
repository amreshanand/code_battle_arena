import { problemSlugParamSchema } from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { validateParams } from '../../middleware/validate.js';
import {
  getProblemBySlugHandler,
  listProblemsHandler,
} from './problems.controller.js';

export const problemsRouter = Router();

problemsRouter.use(requireAuth);

problemsRouter.get('/', listProblemsHandler);

problemsRouter.get(
  '/:slug',
  validateParams(problemSlugParamSchema),
  getProblemBySlugHandler,
);
