import type {
  ApiResponse,
  AuthSessionResponse,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
  VerifyEmailInput,
} from '@code-battle-arena/shared';
import type { Request, RequestHandler } from 'express';
import { AppError } from '../../utils/errors.js';
import { disconnectUserSockets } from '../../sockets/socketSessions.js';
import {
  ACCESS_COOKIE_NAME,
  clearAuthCookies,
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  verifyAccessToken,
} from '../../utils/tokens.js';
import {
  loginUser,
  logoutUser,
  refreshAuthSession,
  requestPasswordReset,
  resendVerificationEmail,
  resetPassword,
  signupUser,
  verifyEmailToken,
} from './auth.service.js';

function extractSessionMeta(req: Request) {
  return {
    userAgent: req.get('user-agent'),
    ipAddress: req.ip,
  };
}

export const signupHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as SignupInput;
    const session = await signupUser(input, extractSessionMeta(req));
    setAuthCookies(res, session.accessToken, session.refreshToken);

    const body: ApiResponse<AuthSessionResponse> = {
      ok: true,
      data: { user: session.user },
    };
    res.status(201).json(body);
  } catch (err) {
    next(err);
  }
};

export const loginHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as LoginInput;
    const session = await loginUser(input, extractSessionMeta(req));
    setAuthCookies(res, session.accessToken, session.refreshToken);

    const body: ApiResponse<AuthSessionResponse> = {
      ok: true,
      data: { user: session.user },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const refreshHandler: RequestHandler = async (req, res, next) => {
  try {
    const rawRefreshToken =
      typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
        ? req.cookies[REFRESH_COOKIE_NAME]
        : undefined;

    try {
      const session = await refreshAuthSession(
        rawRefreshToken,
        extractSessionMeta(req),
      );
      setAuthCookies(res, session.accessToken, session.refreshToken);

      const body: ApiResponse<AuthSessionResponse> = {
        ok: true,
        data: { user: session.user },
      };
      res.status(200).json(body);
    } catch (err) {
      clearAuthCookies(res);
      throw err;
    }
  } catch (err) {
    next(err);
  }
};

export const logoutHandler: RequestHandler = async (req, res, next) => {
  try {
    const rawRefreshToken =
      typeof req.cookies?.[REFRESH_COOKIE_NAME] === 'string'
        ? req.cookies[REFRESH_COOKIE_NAME]
        : undefined;

    const revokedUserId = await logoutUser(rawRefreshToken);

    let accessTokenUserId: string | null = null;
    const rawAccessToken = req.cookies?.[ACCESS_COOKIE_NAME];
    if (typeof rawAccessToken === 'string') {
      try {
        accessTokenUserId = verifyAccessToken(rawAccessToken).sub;
      } catch {
        accessTokenUserId = null;
      }
    }
    disconnectUserSockets(revokedUserId ?? accessTokenUserId);

    clearAuthCookies(res);

    const body: ApiResponse<{ message: string }> = {
      ok: true,
      data: { message: 'Signed out successfully' },
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const meHandler: RequestHandler = (req, res, next) => {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }

  const body: ApiResponse<AuthSessionResponse> = {
    ok: true,
    data: { user: req.user },
  };
  res.status(200).json(body);
};

export const forgotPasswordHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as ForgotPasswordInput;
    const result = await requestPasswordReset(input, extractSessionMeta(req));

    const body: ApiResponse<{ message: string }> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const resetPasswordHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as ResetPasswordInput;
    const result = await resetPassword(input);

    // Do not auto-login; ensure any existing browser cookies are cleared.
    clearAuthCookies(res);

    const body: ApiResponse<{ message: string }> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const verifyEmailHandler: RequestHandler = async (req, res, next) => {
  try {
    const input = req.body as VerifyEmailInput;
    const result = await verifyEmailToken(input);

    const body: ApiResponse<{ message: string; alreadyVerified: boolean }> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};

export const resendVerificationHandler: RequestHandler = async (
  req,
  res,
  next,
) => {
  try {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    const result = await resendVerificationEmail(
      req.user.id,
      extractSessionMeta(req),
    );

    const body: ApiResponse<{ message: string }> = {
      ok: true,
      data: result,
    };
    res.status(200).json(body);
  } catch (err) {
    next(err);
  }
};
