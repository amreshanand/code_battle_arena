import {
  joinByCodeSchema,
  joinByIdSchema,
  matchIdParamSchema,
  readyToggleSchema,
  roomCodeParamSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { roomRateLimiter } from '../../middleware/rateLimit.js';
import { validateBody, validateParams } from '../../middleware/validate.js';
import {
  createRoomHandler,
  getRoomHandler,
  joinRoomByCodeHandler,
  joinRoomByIdHandler,
  leaveRoomHandler,
  previewRoomByCodeHandler,
  readyRoomHandler,
} from './matches.controller.js';

export const matchesRouter = Router();

matchesRouter.use(requireAuth);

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
