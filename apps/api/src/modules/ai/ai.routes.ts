import {
  aiCodeReviewSchema,
  aiGenerateProblemSchema,
  aiTutorSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAdmin, requireAuth } from '../../middleware/auth.js';
import { aiRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import {
  aiGenerateProblemHandler,
  aiReviewSubmissionHandler,
  aiTutorHandler,
} from './ai.controller.js';

export const aiRouter = Router();

aiRouter.use(requireAuth);

aiRouter.post(
  '/tutor',
  aiRateLimiter,
  validateBody(aiTutorSchema),
  aiTutorHandler,
);

aiRouter.post(
  '/review-submission',
  aiRateLimiter,
  validateBody(aiCodeReviewSchema),
  aiReviewSubmissionHandler,
);

aiRouter.post(
  '/admin/generate-problem',
  requireAdmin,
  aiRateLimiter,
  validateBody(aiGenerateProblemSchema),
  aiGenerateProblemHandler,
);
