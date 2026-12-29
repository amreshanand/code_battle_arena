import {
  joinByCodeSchema,
  joinByIdSchema,
  matchIdParamSchema,
  matchSubmissionIdParamSchema,
  readyToggleSchema,
  roomCodeParamSchema,
  runCodeSchema,
  runCustomInputSchema,
  submitCodeSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  judgeRateLimiter,
  roomRateLimiter,
} from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  createRoomHandler,
  getMatchResultsHandler,
  getMySubmissionCodeHandler,
  getRoomHandler,
  joinRoomByCodeHandler,
  joinRoomByIdHandler,
  leaveRoomHandler,
  listMatchesHandler,
  listSubmissionsHandler,
  previewRoomByCodeHandler,
  readyRoomHandler,
  runCodeHandler,
  runCustomInputHandler,
  submitCodeHandler,
} from './matches.controller.js';

export const matchesRouter = Router();

matchesRouter.use(requireAuth);

matchesRouter.get('/', listMatchesHandler);

matchesRouter.post('/', roomRateLimiter, createRoomHandler);

matchesRouter.get(
  '/code/:roomCode',
  roomRateLimiter,
  validateParams(roomCodeParamSchema),
  previewRoomByCodeHandler,
);

matchesRouter.post(
  '/join',
  roomRateLimiter,
  validateBody(joinByCodeSchema),
  joinRoomByCodeHandler,
);

matchesRouter.get(
  '/:id',
  validateParams(matchIdParamSchema),
  getRoomHandler,
);

matchesRouter.post(
  '/:id/join',
  roomRateLimiter,
  validateParams(matchIdParamSchema),
  validateBody(joinByIdSchema),
  joinRoomByIdHandler,
);

matchesRouter.post(
  '/:id/leave',
  validateParams(matchIdParamSchema),
  leaveRoomHandler,
);

matchesRouter.post(
  '/:id/ready',
  validateParams(matchIdParamSchema),
  validateBody(readyToggleSchema),
  readyRoomHandler,
);

matchesRouter.get(
  '/:id/results',
  validateParams(matchIdParamSchema),
  getMatchResultsHandler,
);

matchesRouter.get(
  '/:id/submissions',
  validateParams(matchIdParamSchema),
  listSubmissionsHandler,
);

matchesRouter.get(
  '/:id/submissions/:submissionId/code',
  roomRateLimiter,
  validateParams(matchSubmissionIdParamSchema),
  getMySubmissionCodeHandler,
);

matchesRouter.post(
  '/:id/run',
  judgeRateLimiter,
  validateParams(matchIdParamSchema),
  validateBody(runCodeSchema),
  runCodeHandler,
);

matchesRouter.post(
  '/:id/run-custom',
  judgeRateLimiter,
  validateParams(matchIdParamSchema),
  validateBody(runCustomInputSchema),
  runCustomInputHandler,
);

matchesRouter.post(
  '/:id/submit',
  judgeRateLimiter,
  validateParams(matchIdParamSchema),
  validateBody(submitCodeSchema),
  submitCodeHandler,
);
