import { loginSchema, signupSchema } from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  authRateLimiter,
  refreshRateLimiter,
} from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import {
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
  signupHandler,
} from './auth.controller.js';

export const authRouter = Router();

authRouter.post(
  '/signup',
  authRateLimiter,
  validateBody(signupSchema),
  signupHandler,
);

authRouter.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  loginHandler,
);

authRouter.post('/refresh', refreshRateLimiter, refreshHandler);

authRouter.post('/logout', logoutHandler);

authRouter.get('/me', requireAuth, meHandler);
