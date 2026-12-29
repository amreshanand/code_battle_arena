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

function getResetUrlAt(index: number): string {
  const entry = getCapturedEmails()[index];
  if (!entry || entry.type !== 'password_reset') {
    throw new Error(`Expected password_reset email at index ${index}`);
  }
  return entry.payload.resetUrl;
}

function extractTokenFromResetUrl(resetUrl: string): string {
  const url = new URL(resetUrl);
  const token = url.searchParams.get('token');
  if (!token) {
    throw new Error('Expected token query param in resetUrl');
  }
  return token;
}

describe('Milestone C3.1 — Forgot & Reset Password API', () => {
  beforeEach(async () => {
    resetEmailProvider();
    clearCapturedEmails();
    await prisma.passwordResetToken.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.user.deleteMany();
  });

  async function signup(username: string, email: string, password = 'Password123') {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .send({ username, email, password })
      .expect(201);
    return {
      agent,
      user: res.body.data.user as { id: string; username: string; email: string },
    };
  }

  it('returns identical generic responses for existing and unknown emails, stores only hashed token, and avoids leaks', async () => {
    const alice = await signup('reset_alice', 'alice@example.com');

    const unknownRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@example.com' })
      .expect(200);

    const existingRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: alice.user.email })
      .expect(200);

    expect(existingRes.body).toEqual(unknownRes.body);
    expect(existingRes.body.ok).toBe(true);
    expect(getCapturedEmails()).toHaveLength(1);

    const rawToken = extractTokenFromResetUrl(getResetUrlAt(0));
    expect(JSON.stringify(existingRes.body)).not.toContain(rawToken);

    const stored = await prisma.passwordResetToken.findMany({
      where: { userId: alice.user.id },
    });
    expect(stored).toHaveLength(1);
    expect(stored[0]!.tokenHash).toBe(hashRefreshToken(rawToken));
    expect(stored[0]!.tokenHash).not.toBe(rawToken);
    expect(stored[0]!.usedAt).toBeNull();
  });

  it('invalidates previous unused tokens when a new reset is requested', async () => {
    await signup('reset_multi', 'multi@example.com');

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'multi@example.com' })
      .expect(200);
    const firstToken = extractTokenFromResetUrl(getResetUrlAt(0));

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'multi@example.com' })
      .expect(200);
    const secondToken = extractTokenFromResetUrl(getResetUrlAt(1));

    expect(secondToken).not.toBe(firstToken);

    const firstAttempt = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: firstToken, newPassword: 'NewPassword456' })
      .expect(400);
    expect(firstAttempt.body.error.code).toBe('RESET_TOKEN_USED');

    await request(app)
      .post('/api/auth/reset-password')
      .send({ token: secondToken, newPassword: 'NewPassword456' })
      .expect(200);
  });

  it('rejects expired and unknown tokens', async () => {
    const bob = await signup('reset_bob', 'bob@example.com');

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: bob.user.email })
      .expect(200);
    const rawToken = extractTokenFromResetUrl(getResetUrlAt(0));

    await prisma.passwordResetToken.updateMany({
      where: { userId: bob.user.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'NewPassword456' })
      .expect(400);
    expect(expiredRes.body.error.code).toBe('RESET_TOKEN_EXPIRED');

    const unknownRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: 'nonexistent-token-value', newPassword: 'NewPassword456' })
      .expect(400);
    expect(unknownRes.body.error.code).toBe('INVALID_RESET_TOKEN');
  });

  it('consumes token atomically, revokes all refresh sessions, blocks auto-login, and updates password', async () => {
    const user = await signup('reset_flow', 'flow@example.com', 'OldPassword123');

    // Second active session on another device
    const device2 = request.agent(app);
    await device2
      .post('/api/auth/login')
      .send({ identifier: 'flow@example.com', password: 'OldPassword123' })
      .expect(200);

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'flow@example.com' })
      .expect(200);
    const rawToken = extractTokenFromResetUrl(getResetUrlAt(0));

    const resetRes = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'NewPassword789' })
      .expect(200);

    // Must not auto-login or leak raw password/token
    expect(JSON.stringify(resetRes.body)).not.toContain('NewPassword789');
    expect(JSON.stringify(resetRes.body)).not.toContain(rawToken);
    const setCookies = resetRes.headers['set-cookie'] ?? [];
    const cookieStr = Array.isArray(setCookies) ? setCookies.join(';') : String(setCookies);
    expect(cookieStr).not.toMatch(/cba_access=[^;]+/);

    // Replayed token is rejected
    const replay = await request(app)
      .post('/api/auth/reset-password')
      .send({ token: rawToken, newPassword: 'AnotherPassword999' })
      .expect(400);
    expect(replay.body.error.code).toBe('RESET_TOKEN_USED');

    // All refresh sessions are revoked
    const activeSessions = await prisma.refreshSession.count({
      where: { userId: user.user.id, revokedAt: null },
    });
    expect(activeSessions).toBe(0);
    await user.agent.post('/api/auth/refresh').expect(401);
    await device2.post('/api/auth/refresh').expect(401);

    // Old password fails; new password succeeds
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'flow@example.com', password: 'OldPassword123' })
      .expect(401);

    await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'flow@example.com', password: 'NewPassword789' })
      .expect(200);
  });

  it('permits only one reset under concurrent replay', async () => {
    await signup('reset_race', 'race@example.com', 'OldPassword123');

    await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'race@example.com' })
      .expect(200);
    const rawToken = extractTokenFromResetUrl(getResetUrlAt(0));

    const results = await Promise.all([
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, newPassword: 'RacePassword1' }),
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, newPassword: 'RacePassword2' }),
      request(app)
        .post('/api/auth/reset-password')
        .send({ token: rawToken, newPassword: 'RacePassword3' }),
    ]);

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 400, 400]);
  });

  it('handles suspended accounts safely without dispatching email', async () => {
    const user = await signup('reset_susp', 'susp@example.com');
    await prisma.user.update({
      where: { id: user.user.id },
      data: { isSuspended: true },
    });

    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'susp@example.com' })
      .expect(200);

    expect(res.body.ok).toBe(true);
    expect(getCapturedEmails()).toHaveLength(0);
  });

  it('fails safely when email provider is unconfigured', async () => {
    setEmailProviderForTests({
      name: 'unconfigured',
      async sendPasswordResetEmail() {
        throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery is not configured');
      },
      async sendVerificationEmail() {
        throw new AppError(503, 'EMAIL_NOT_CONFIGURED', 'Email delivery is not configured');
      },
    });

    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'any@example.com' })
      .expect(503);
    expect(res.body.error.code).toBe('EMAIL_NOT_CONFIGURED');
  });

  it('cleans up the undelivered token and fails safely when email delivery throws', async () => {
    const user = await signup('reset_fail', 'fail@example.com');
    setEmailProviderForTests({
      name: 'failing_mock',
      async sendPasswordResetEmail() {
        throw new Error('SMTP connection refused');
      },
      async sendVerificationEmail() {
        throw new Error('SMTP connection refused');
      },
    });

    const res = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: user.user.email })
      .expect(503);

    expect(res.body.error.code).toBe('EMAIL_DELIVERY_FAILED');
    expect(JSON.stringify(res.body)).not.toContain('SMTP connection refused');

    const remainingTokens = await prisma.passwordResetToken.count({
      where: { userId: user.user.id, usedAt: null },
    });
    expect(remainingTokens).toBe(0);
  });
});
