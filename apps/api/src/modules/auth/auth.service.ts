import type {
  AuthUserDTO,
  LoginInput,
  SignupInput,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';
import { disconnectUserSockets } from '../../sockets/socketSessions.js';
import { hashPassword, verifyPassword } from '../../utils/password.js';
import {
  generateRefreshToken,
  generateTokenFamilyId,
  hashRefreshToken,
  signAccessToken,
} from '../../utils/tokens.js';

export interface SessionMeta {
  userAgent?: string;
  ipAddress?: string;
}

export interface IssuedAuthSession {
  user: AuthUserDTO;
  accessToken: string;
  refreshToken: string;
}

function toAuthUserDTO(user: {
  id: string;
  username: string;
  email: string;
  role: 'USER' | 'ADMIN';
  isSuspended: boolean;
  createdAt: Date;
  updatedAt: Date;
}): AuthUserDTO {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    isSuspended: user.isSuspended,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

function computeRefreshExpiry(): Date {
  return new Date(
    Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  );
}

function sanitizeMeta(meta: SessionMeta) {
  return {
    userAgent: meta.userAgent ? meta.userAgent.slice(0, 255) : null,
    ipAddress: meta.ipAddress ? meta.ipAddress.slice(0, 64) : null,
  };
}

export async function signupUser(
  input: SignupInput,
  meta: SessionMeta,
): Promise<IssuedAuthSession> {
  if (Buffer.byteLength(input.password, 'utf8') > 72) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Password exceeds maximum allowed byte length (72 bytes)',
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.email }, { username: input.username }],
    },
    select: { email: true, username: true },
  });

  if (existing) {
    if (existing.email === input.email) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'An account with this email already exists',
      );
    }
    throw new AppError(
      409,
      'USERNAME_ALREADY_EXISTS',
      'This username is already taken',
    );
  }

  const passwordHash = await hashPassword(input.password);
  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);
  const familyId = generateTokenFamilyId();
  const metaFields = sanitizeMeta(meta);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          username: input.username,
          email: input.email,
          passwordHash,
        },
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          isSuspended: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      await tx.refreshSession.create({
        data: {
          userId: createdUser.id,
          familyId,
          tokenHash: refreshTokenHash,
          expiresAt: computeRefreshExpiry(),
          ...metaFields,
        },
      });

      return createdUser;
    });

    const accessToken = signAccessToken(user.id);
    logger.info({ userId: user.id }, 'User registered');

    return {
      user: toAuthUserDTO(user),
      accessToken,
      refreshToken,
    };
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      throw new AppError(
        409,
        'ACCOUNT_CONFLICT',
        'An account with this email or username already exists',
      );
    }
    throw err;
  }
}

export async function loginUser(
  input: LoginInput,
  meta: SessionMeta,
): Promise<IssuedAuthSession> {
  const user = await prisma.user.findFirst({
    where: {
      OR: [{ email: input.identifier }, { username: input.identifier }],
    },
    select: {
      id: true,
      username: true,
      email: true,
      passwordHash: true,
      role: true,
      isSuspended: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  const isPasswordValid = await verifyPassword(
    input.password,
    user?.passwordHash ?? null,
  );

  if (!user || !isPasswordValid) {
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      'Invalid email/username or password',
    );
  }

  if (user.isSuspended) {
    throw new AppError(
      403,
      'ACCOUNT_SUSPENDED',
      'This account has been suspended by an administrator',
    );
  }

  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);
  const familyId = generateTokenFamilyId();
  const metaFields = sanitizeMeta(meta);

  await prisma.refreshSession.create({
    data: {
      userId: user.id,
      familyId,
      tokenHash: refreshTokenHash,
      expiresAt: computeRefreshExpiry(),
      ...metaFields,
    },
  });

  const accessToken = signAccessToken(user.id);
  logger.info({ userId: user.id }, 'User logged in');

  return {
    user: toAuthUserDTO(user),
    accessToken,
    refreshToken,
  };
}

export async function refreshAuthSession(
  rawRefreshToken: string | undefined,
  meta: SessionMeta,
): Promise<IssuedAuthSession> {
  if (!rawRefreshToken) {
    throw new AppError(401, 'REFRESH_TOKEN_MISSING', 'Refresh token required');
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const existingSession = await prisma.refreshSession.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          email: true,
          role: true,
          isSuspended: true,
          createdAt: true,
          updatedAt: true,
        },
      },
    },
  });

  if (!existingSession) {
    throw new AppError(401, 'REFRESH_TOKEN_INVALID', 'Invalid refresh token');
  }

  if (existingSession.user.isSuspended) {
    await prisma.refreshSession.updateMany({
      where: {
        userId: existingSession.userId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    disconnectUserSockets(existingSession.userId);
    throw new AppError(
      403,
      'ACCOUNT_SUSPENDED',
      'This account has been suspended by an administrator',
    );
  }

  // Reuse detection: if an already-revoked token is replayed, revoke the entire family.
  if (existingSession.revokedAt !== null) {
    await prisma.refreshSession.updateMany({
      where: {
        familyId: existingSession.familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    disconnectUserSockets(existingSession.userId);
    logger.warn(
      { userId: existingSession.userId, familyId: existingSession.familyId },
      'Refresh token reuse detected; session family revoked',
    );
    throw new AppError(
      401,
      'REFRESH_TOKEN_REUSED',
      'Session invalidated for security. Please sign in again.',
    );
  }

  if (existingSession.expiresAt.getTime() <= Date.now()) {
    await prisma.refreshSession.updateMany({
      where: { id: existingSession.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Session expired');
  }

  const newRefreshToken = generateRefreshToken();
  const newTokenHash = hashRefreshToken(newRefreshToken);
  const metaFields = sanitizeMeta(meta);

  const rotated = await prisma.$transaction(async (tx) => {
    const revoked = await tx.refreshSession.updateMany({
      where: {
        id: existingSession.id,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });

    if (revoked.count !== 1) {
      return false;
    }

    await tx.refreshSession.create({
      data: {
        userId: existingSession.userId,
        familyId: existingSession.familyId,
        tokenHash: newTokenHash,
        expiresAt: computeRefreshExpiry(),
        ...metaFields,
      },
    });

    return true;
  });

  if (!rotated) {
    // Concurrent replay during rotation: revoke the entire family conservatively.
    disconnectUserSockets(existingSession.userId);
    await prisma.refreshSession.updateMany({
      where: {
        familyId: existingSession.familyId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    throw new AppError(
      401,
      'REFRESH_TOKEN_REUSED',
      'Session invalidated for security. Please sign in again.',
    );
  }

  const accessToken = signAccessToken(existingSession.user.id);

  return {
    user: toAuthUserDTO(existingSession.user),
    accessToken,
    refreshToken: newRefreshToken,
  };
}

export async function logoutUser(
  rawRefreshToken: string | undefined,
): Promise<string | null> {
  if (!rawRefreshToken) {
    return null;
  }

  const tokenHash = hashRefreshToken(rawRefreshToken);
  const session = await prisma.refreshSession.findUnique({
    where: { tokenHash },
    select: { familyId: true, userId: true },
  });

  if (!session) {
    return null;
  }

  await prisma.refreshSession.updateMany({
    where: {
      familyId: session.familyId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });

  disconnectUserSockets(session.userId);
  logger.info({ userId: session.userId }, 'User logged out');
  return session.userId;
}
