import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type {
  EmailProvider,
  PasswordResetEmailPayload,
  VerificationEmailPayload,
} from './email.interface.js';

export type CapturedEmail =
  | {
      type: 'password_reset';
      payload: PasswordResetEmailPayload;
      sentAt: Date;
    }
  | {
      type: 'email_verification';
      payload: VerificationEmailPayload;
      sentAt: Date;
    };

const capturedEmails: CapturedEmail[] = [];

class ConsoleEmailProvider implements EmailProvider {
  readonly name = 'console';

  async sendPasswordResetEmail(
    payload: PasswordResetEmailPayload,
  ): Promise<void> {
    if (env.isProduction) {
      throw new AppError(
        503,
        'EMAIL_NOT_CONFIGURED',
        'Email delivery is not configured for production',
      );
    }
    // Local development convenience only; never executed in production or tests.
    logger.info(
      {
        emailProvider: this.name,
        type: 'password_reset',
        resetUrl: payload.resetUrl,
        expiresInMinutes: payload.expiresInMinutes,
      },
      'DEV ONLY: Password reset link generated',
    );
  }

  async sendVerificationEmail(
    payload: VerificationEmailPayload,
  ): Promise<void> {
    if (env.isProduction) {
      throw new AppError(
        503,
        'EMAIL_NOT_CONFIGURED',
        'Email delivery is not configured for production',
      );
    }
    // Local development convenience only; never executed in production or tests.
    logger.info(
      {
        emailProvider: this.name,
        type: 'email_verification',
        verifyUrl: payload.verifyUrl,
        expiresInHours: payload.expiresInHours,
      },
      'DEV ONLY: Email verification link generated',
    );
  }
}

class TestEmailProvider implements EmailProvider {
  readonly name = 'test';

  async sendPasswordResetEmail(
    payload: PasswordResetEmailPayload,
  ): Promise<void> {
    capturedEmails.push({
      type: 'password_reset',
      payload,
      sentAt: new Date(),
    });
  }

  async sendVerificationEmail(
    payload: VerificationEmailPayload,
  ): Promise<void> {
    capturedEmails.push({
      type: 'email_verification',
      payload,
      sentAt: new Date(),
    });
  }
}

class UnconfiguredEmailProvider implements EmailProvider {
  readonly name = 'unconfigured';

  async sendPasswordResetEmail(): Promise<void> {
    logger.error(
      { emailProvider: this.name, type: 'password_reset' },
      'Email provider is not configured; cannot send password reset email',
    );
    throw new AppError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured. Please contact an administrator.',
    );
  }

  async sendVerificationEmail(): Promise<void> {
    logger.error(
      { emailProvider: this.name, type: 'email_verification' },
      'Email provider is not configured; cannot send verification email',
    );
    throw new AppError(
      503,
      'EMAIL_NOT_CONFIGURED',
      'Email delivery is not configured. Please contact an administrator.',
    );
  }
}

let activeProvider: EmailProvider | null = null;

export function getEmailProvider(): EmailProvider {
  if (activeProvider) {
    return activeProvider;
  }

  switch (env.effectiveEmailProvider) {
    case 'console':
      activeProvider = new ConsoleEmailProvider();
      break;
    case 'test':
      activeProvider = new TestEmailProvider();
      break;
    case 'unconfigured':
    default:
      activeProvider = new UnconfiguredEmailProvider();
      break;
  }

  return activeProvider;
}

export function getCapturedEmails(): readonly CapturedEmail[] {
  return capturedEmails;
}

export function clearCapturedEmails(): void {
  capturedEmails.length = 0;
}

export function setEmailProviderForTests(provider: EmailProvider): void {
  activeProvider = provider;
}

export function resetEmailProvider(): void {
  activeProvider = null;
}
