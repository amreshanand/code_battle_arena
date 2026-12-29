import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  authRateLimiter,
  passwordResetRateLimiter,
  refreshRateLimiter,
} from '../../middleware/rateLimit.js';
import { validateBody } from '../../middleware/validate.js';
import {
  forgotPasswordHandler,
  loginHandler,
  logoutHandler,
  meHandler,
  refreshHandler,
  resetPasswordHandler,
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

authRouter.post(
  '/forgot-password',
  passwordResetRateLimiter,
  validateBody(forgotPasswordSchema),
  forgotPasswordHandler,
);

authRouter.post(
  '/reset-password',
  passwordResetRateLimiter,
  validateBody(resetPasswordSchema),
  resetPasswordHandler,
);

authRouter.get('/me', requireAuth, meHandler);
