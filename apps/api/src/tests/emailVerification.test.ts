import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import {
  clearCapturedEmails,
  getCapturedEmails,
  resetEmailProvider,
  setEmailProviderForTests,
} from '../services/email/email.service.js';
import { AppError } from '../utils/errors.js';
import { hashRefreshToken } from '../utils/tokens.js';

const app = createApp();

function getVerifyUrlAt(index: number): string {
  const entry = getCapturedEmails()[index];
  if (!entry || entry.type !== 'email_verification') {
    throw new Error(`Expected email_verification email at index ${index}`);
  }
  return entry.payload.verifyUrl;
}

function extractTokenFromVerifyUrl(verifyUrl: string): string {
  const url = new URL(verifyUrl);
  const token = url.searchParams.get('token');
  if (!token) {
    throw new Error('Expected token query param in verifyUrl');
  }
  return token;
}

describe('Milestone C3.2 — Email Verification API', () => {
  beforeEach(async () => {
    resetEmailProvider();
    clearCapturedEmails();
    await prisma.emailVerificationToken.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.user.deleteMany();
  });

  async function signup(username: string, email: string) {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .send({ username, email, password: 'Password123' })
      .expect(201);
    return {
      agent,
      user: res.body.data.user as {
        id: string;
        username: string;
        email: string;
        emailVerifiedAt: string | null;
      },
    };
  }

  it('requires authentication on resend-verification and exposes emailVerifiedAt on auth DTOs', async () => {
    await request(app).post('/api/auth/resend-verification').expect(401);

    const alice = await signup('ver_dto', 'ver_dto@example.com');
    expect(alice.user.emailVerifiedAt).toBeNull();

    const meRes = await alice.agent.get('/api/auth/me').expect(200);
    expect(meRes.body.data.user.emailVerifiedAt).toBeNull();
  });

  it('stores only hashed token, verifies email, is idempotent, and handles already-verified resend generically', async () => {
    const alice = await signup('ver_alice', 'ver_alice@example.com');

    const resendRes = await alice.agent
      .post('/api/auth/resend-verification')
      .expect(200);
    expect(resendRes.body.ok).toBe(true);
    expect(getCapturedEmails()).toHaveLength(1);

    const rawToken = extractTokenFromVerifyUrl(getVerifyUrlAt(0));
    expect(JSON.stringify(resendRes.body)).not.toContain(rawToken);

    const stored = await prisma.emailVerificationToken.findMany({
      where: { userId: alice.user.id },
    });
    expect(stored).toHaveLength(1);
    expect(stored[0]!.tokenHash).toBe(hashRefreshToken(rawToken));
    expect(stored[0]!.tokenHash).not.toBe(rawToken);

    // First verification succeeds
    const verifyRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken })
      .expect(200);
    expect(verifyRes.body.data.alreadyVerified).toBe(false);

    const meAfter = await alice.agent.get('/api/auth/me').expect(200);
    expect(meAfter.body.data.user.emailVerifiedAt).toBeTruthy();

    // Repeating with the same token is idempotent for already-verified user
    const repeatRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken })
      .expect(200);
    expect(repeatRes.body.data.alreadyVerified).toBe(true);

    // Resend on already-verified user returns identical generic message without sending email
    clearCapturedEmails();
    const alreadyResend = await alice.agent
      .post('/api/auth/resend-verification')
      .expect(200);
    expect(alreadyResend.body).toEqual(resendRes.body);
    expect(getCapturedEmails()).toHaveLength(0);
  });

  it('invalidates previous unused token when a new verification email is requested', async () => {
    const user = await signup('ver_multi', 'ver_multi@example.com');

    await user.agent.post('/api/auth/resend-verification').expect(200);
    const firstToken = extractTokenFromVerifyUrl(getVerifyUrlAt(0));

    await user.agent.post('/api/auth/resend-verification').expect(200);
    const secondToken = extractTokenFromVerifyUrl(getVerifyUrlAt(1));

    const oldAttempt = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: firstToken })
      .expect(400);
    expect(oldAttempt.body.error.code).toBe('VERIFICATION_TOKEN_USED');

    await request(app)
      .post('/api/auth/verify-email')
      .send({ token: secondToken })
      .expect(200);
  });

  it('rejects expired and unknown verification tokens', async () => {
    const bob = await signup('ver_bob', 'ver_bob@example.com');

    await bob.agent.post('/api/auth/resend-verification').expect(200);
    const rawToken = extractTokenFromVerifyUrl(getVerifyUrlAt(0));

    await prisma.emailVerificationToken.updateMany({
      where: { userId: bob.user.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: rawToken })
      .expect(400);
    expect(expiredRes.body.error.code).toBe('VERIFICATION_TOKEN_EXPIRED');

    const unknownRes = await request(app)
      .post('/api/auth/verify-email')
      .send({ token: 'unknown-token-value' })
      .expect(400);
    expect(unknownRes.body.error.code).toBe('INVALID_VERIFICATION_TOKEN');
  });

  it('handles concurrent verification requests safely', async () => {
    const user = await signup('ver_race', 'ver_race@example.com');

    await user.agent.post('/api/auth/resend-verification').expect(200);
    const rawToken = extractTokenFromVerifyUrl(getVerifyUrlAt(0));

    const results = await Promise.all([
      request(app).post('/api/auth/verify-email').send({ token: rawToken }),
      request(app).post('/api/auth/verify-email').send({ token: rawToken }),
      request(app).post('/api/auth/verify-email').send({ token: rawToken }),
    ]);

    const updated = await prisma.user.findUnique({
      where: { id: user.user.id },
      select: { emailVerifiedAt: true },
    });
    expect(updated?.emailVerifiedAt).toBeTruthy();

    const firstSuccesses = results.filter(
      (r) => r.status === 200 && r.body.data.alreadyVerified === false,
    );
    expect(firstSuccesses).toHaveLength(1);
  });

  it('cleans up undelivered token and fails safely when email delivery throws', async () => {
    const user = await signup('ver_fail', 'ver_fail@example.com');
    setEmailProviderForTests({
      name: 'failing_mock',
      async sendPasswordResetEmail() {
        throw new Error('SMTP down');
      },
      async sendVerificationEmail() {
        throw new AppError(503, 'EMAIL_DELIVERY_FAILED', 'Email failed');
      },
    });

    const res = await user.agent
      .post('/api/auth/resend-verification')
      .expect(503);
    expect(res.body.error.code).toBe('EMAIL_DELIVERY_FAILED');

    const remaining = await prisma.emailVerificationToken.count({
      where: { userId: user.user.id, usedAt: null },
    });
    expect(remaining).toBe(0);
  });
});
