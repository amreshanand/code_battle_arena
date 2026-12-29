import type {
  AuthUserDTO,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
  VerifyEmailInput,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import { getEmailProvider } from '../../services/email/email.service.js';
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
  emailVerifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): AuthUserDTO {
  return {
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
          emailVerifiedAt: true,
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
      emailVerifiedAt: true,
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
          emailVerifiedAt: true,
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

export const FORGOT_PASSWORD_GENERIC_MESSAGE =
  'If an account matches that email, a password reset link has been sent.';

export async function requestPasswordReset(
  input: ForgotPasswordInput,
  meta: SessionMeta,
): Promise<{ message: string }> {
  const emailProvider = getEmailProvider();
  if (emailProvider.name === 'unconfigured') {
    throw new AppError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured. Please contact an administrator.',
    );
  }

  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      username: true,
      email: true,
      isSuspended: true,
    },
  });

  if (!user || user.isSuspended) {
    return { message: FORGOT_PASSWORD_GENERIC_MESSAGE };
  }

  const rawToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + env.PASSWORD_RESET_TTL_MINUTES * 60 * 1000,
  );
  const ipAddress = meta.ipAddress ? meta.ipAddress.slice(0, 64) : null;

  await prisma.$transaction(async (tx) => {
    // Invalidate any previously issued unused reset tokens for this user.
    await tx.passwordResetToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        ipAddress,
      },
    });
  });

  const resetUrl = `${env.appBaseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await emailProvider.sendPasswordResetEmail({
      to: user.email,
      username: user.username,
      resetUrl,
      expiresInMinutes: env.PASSWORD_RESET_TTL_MINUTES,
    });
  } catch (err) {
    // Remove the undelivered token so unused tokens do not pile up on provider outages.
    await prisma.passwordResetToken
      .deleteMany({ where: { tokenHash } })
      .catch(() => undefined);

    logger.error(
      {
        userId: user.id,
        emailProvider: emailProvider.name,
        errName: err instanceof Error ? err.name : 'UnknownError',
      },
      'Failed to dispatch password reset email',
    );

    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      503,
      'EMAIL_DELIVERY_FAILED',
      'Unable to send password reset email right now. Please try again later.',
    );
  }

  logger.info({ userId: user.id }, 'Password reset email dispatched');
  return { message: FORGOT_PASSWORD_GENERIC_MESSAGE };
}

export async function resetPassword(
  input: ResetPasswordInput,
): Promise<{ message: string }> {
  if (Buffer.byteLength(input.newPassword, 'utf8') > 72) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Password exceeds maximum allowed byte length (72 bytes)',
    );
  }

  const tokenHash = hashRefreshToken(input.token);
  const now = new Date();
  const newPasswordHash = await hashPassword(input.newPassword);

  const userId = await prisma.$transaction(async (tx) => {
    const existing = await tx.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: {
          select: {
            isSuspended: true,
          },
        },
      },
    });

    if (!existing) {
      throw new AppError(
        400,
        'INVALID_RESET_TOKEN',
        'This password reset link is invalid or has expired.',
      );
    }

    if (existing.user.isSuspended) {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'This account has been suspended by an administrator',
      );
    }

    if (existing.usedAt !== null) {
      throw new AppError(
        400,
        'RESET_TOKEN_USED',
        'This password reset link has already been used.',
      );
    }

    if (existing.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        400,
        'RESET_TOKEN_EXPIRED',
        'This password reset link has expired. Please request a new one.',
      );
    }

    // Atomic single-use consumption guards against concurrent token replay.
    const consumed = await tx.passwordResetToken.updateMany({
      where: {
        id: existing.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        usedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw new AppError(
        400,
        'RESET_TOKEN_USED',
        'This password reset link has already been used.',
      );
    }

    // Invalidate any other unused reset tokens for the same user.
    await tx.passwordResetToken.updateMany({
      where: {
        userId: existing.userId,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.user.update({
      where: { id: existing.userId },
      data: { passwordHash: newPasswordHash },
    });

    // Revoke every active refresh session across all devices.
    await tx.refreshSession.updateMany({
      where: {
        userId: existing.userId,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });

    return existing.userId;
  });

  disconnectUserSockets(userId);
  logger.info({ userId }, 'Password reset completed; sessions revoked');

  return {
    message:
      'Your password has been reset successfully. Please sign in with your new password.',
  };
}

export const RESEND_VERIFICATION_GENERIC_MESSAGE =
  'If your email needs verification, a verification link has been sent.';

export async function resendVerificationEmail(
  userId: string,
  meta: SessionMeta,
): Promise<{ message: string }> {
  const emailProvider = getEmailProvider();
  if (emailProvider.name === 'unconfigured') {
    throw new AppError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured. Please contact an administrator.',
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      email: true,
      isSuspended: true,
      emailVerifiedAt: true,
    },
  });

  if (!user || user.isSuspended || user.emailVerifiedAt !== null) {
    return { message: RESEND_VERIFICATION_GENERIC_MESSAGE };
  }

  const rawToken = generateRefreshToken();
  const tokenHash = hashRefreshToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000,
  );
  const ipAddress = meta.ipAddress ? meta.ipAddress.slice(0, 64) : null;

  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.updateMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
        ipAddress,
      },
    });
  });

  const verifyUrl = `${env.appBaseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;

  try {
    await emailProvider.sendVerificationEmail({
      to: user.email,
      username: user.username,
      verifyUrl,
      expiresInHours: env.EMAIL_VERIFICATION_TTL_HOURS,
    });
  } catch (err) {
    await prisma.emailVerificationToken
      .deleteMany({ where: { tokenHash } })
      .catch(() => undefined);

    logger.error(
      {
        userId: user.id,
        emailProvider: emailProvider.name,
        errName: err instanceof Error ? err.name : 'UnknownError',
      },
      'Failed to dispatch verification email',
    );

    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      503,
      'EMAIL_DELIVERY_FAILED',
      'Unable to send verification email right now. Please try again later.',
    );
  }

  logger.info({ userId: user.id }, 'Verification email dispatched');
  return { message: RESEND_VERIFICATION_GENERIC_MESSAGE };
}

export async function verifyEmailToken(
  input: VerifyEmailInput,
): Promise<{ message: string; alreadyVerified: boolean }> {
  const tokenHash = hashRefreshToken(input.token);
  const now = new Date();

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.emailVerificationToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: {
          select: {
            emailVerifiedAt: true,
            isSuspended: true,
          },
        },
      },
    });

    if (!existing) {
      throw new AppError(
        400,
        'INVALID_VERIFICATION_TOKEN',
        'This verification link is invalid or has expired.',
      );
    }

    if (existing.user.isSuspended) {
      throw new AppError(
        403,
        'ACCOUNT_SUSPENDED',
        'This account has been suspended by an administrator',
      );
    }

    if (existing.user.emailVerifiedAt !== null) {
      // Idempotent: if already verified and this token is still unused, consume it.
      if (existing.usedAt === null) {
        await tx.emailVerificationToken.updateMany({
          where: { id: existing.id, usedAt: null },
          data: { usedAt: now },
        });
      }
      return { userId: existing.userId, alreadyVerified: true };
    }

    if (existing.usedAt !== null) {
      throw new AppError(
        400,
        'VERIFICATION_TOKEN_USED',
        'This verification link has already been used.',
      );
    }

    if (existing.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        400,
        'VERIFICATION_TOKEN_EXPIRED',
        'This verification link has expired. Please request a new one.',
      );
    }

    const consumed = await tx.emailVerificationToken.updateMany({
      where: {
        id: existing.id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: {
        usedAt: now,
      },
    });

    if (consumed.count !== 1) {
      throw new AppError(
        400,
        'VERIFICATION_TOKEN_USED',
        'This verification link has already been used.',
      );
    }

    await tx.emailVerificationToken.updateMany({
      where: {
        userId: existing.userId,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });

    await tx.user.update({
      where: { id: existing.userId },
      data: { emailVerifiedAt: now },
    });

    return { userId: existing.userId, alreadyVerified: false };
  });

  if (!result.alreadyVerified) {
    logger.info({ userId: result.userId }, 'Email address verified');
  }

  return {
    alreadyVerified: result.alreadyVerified,
    message: result.alreadyVerified
      ? 'Your email address is already verified.'
      : 'Your email address has been verified.',
  };
}
