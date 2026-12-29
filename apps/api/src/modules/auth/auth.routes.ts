import {
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
  signupSchema,
  verifyEmailSchema,
} from '@code-battle-arena/shared';
import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import {
  authRateLimiter,
  emailResendRateLimiter,
  emailVerifyRateLimiter,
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
  resendVerificationHandler,
  resetPasswordHandler,
  signupHandler,
  verifyEmailHandler,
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

authRouter.post(
  '/verify-email',
  emailVerifyRateLimiter,
  validateBody(verifyEmailSchema),
  verifyEmailHandler,
);

authRouter.post(
  '/resend-verification',
  requireAuth,
  emailResendRateLimiter,
  resendVerificationHandler,
);

authRouter.get('/me', requireAuth, meHandler);
