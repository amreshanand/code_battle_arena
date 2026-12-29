import type { AuthUserDTO } from '@code-battle-arena/shared';
import type { RequestHandler } from 'express';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/errors.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../utils/tokens.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUserDTO;
    }
  }
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  try {
    const token = req.cookies?.[ACCESS_COOKIE_NAME];
    if (typeof token !== 'string' || token.length === 0) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      throw new AppError(
        401,
        'TOKEN_INVALID',
        'Session token is invalid or expired',
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        username: true,
        email: true,
        role: true,
        isSuspended: true,
        emailVerifiedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    if (user.isSuspended) {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'This account has been suspended by an administrator',
      );
    }

    req.user = {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      isSuspended: user.isSuspended,
      emailVerifiedAt: user.emailVerifiedAt
        ? user.emailVerifiedAt.toISOString()
        : null,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    };

    next();
  } catch (err) {
    next(err);
  }
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
    return;
  }
  if (req.user.role !== 'ADMIN') {
    next(
      new AppError(403, 'FORBIDDEN', 'Administrator access is required'),
    );
    return;
  }
  next();
};
