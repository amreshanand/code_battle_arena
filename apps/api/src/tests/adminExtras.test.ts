import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

describe('Admin Panel Extended Controls', () => {
  beforeEach(async () => {
    await prisma.adminAuditLog.deleteMany();
    await prisma.emailVerificationToken.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.submission.deleteMany();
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
      user: res.body.data.user as { id: string; username: string; email: string },
    };
  }

  async function createAdmin(prefix: string) {
    const admin = await signup(`${prefix}_admin`, `${prefix}_admin@example.com`);
    await prisma.user.update({
      where: { id: admin.user.id },
      data: { role: 'ADMIN' },
    });
    return admin;
  }

  it('blocks non-admin users from all new admin endpoints', async () => {
    const user = await signup('adm_reg', 'adm_reg@example.com');

    await user.agent.get('/api/admin/submissions').expect(403);
    await user.agent.get(`/api/admin/submissions/${user.user.id}`).expect(403);
    await user.agent.get(`/api/admin/users/${user.user.id}`).expect(403);
    await user.agent
      .post(`/api/admin/users/${user.user.id}/revoke-sessions`)
      .expect(403);
    await user.agent
      .post(`/api/admin/users/${user.user.id}/verify-email`)
      .expect(403);
    await user.agent.post('/api/admin/maintenance/cleanup-tokens').expect(403);
  });

  it('exposes runtime config on overview without secrets and supports user detail, session revocation, and manual verify', async () => {
    const admin = await createAdmin('ext1');
    const target = await signup('ext_target', 'ext_target@example.com');

    const overviewRes = await admin.agent
      .get('/api/admin/overview')
      .expect(200);
    const overview = overviewRes.body.data.overview;
    expect(overview.runtime.database).toBe('connected');
    expect(overview.runtime.judgeProvider).toBeDefined();
    expect(overview.runtime.emailProvider).toBeDefined();
    expect(overview.users.unverified).toBeGreaterThanOrEqual(2);
    expect(overview.sessions.active).toBeGreaterThanOrEqual(2);
    expect(JSON.stringify(overviewRes.body)).not.toContain('JWT_ACCESS_SECRET');
    expect(JSON.stringify(overviewRes.body)).not.toContain('DATABASE_URL');

    // Filter unverified users
    const listRes = await admin.agent
      .get('/api/admin/users?verified=false')
      .expect(200);
    expect(
      listRes.body.data.users.some(
        (u: { id: string }) => u.id === target.user.id,
      ),
    ).toBe(true);

    // Inspect user detail
    const detailRes = await admin.agent
      .get(`/api/admin/users/${target.user.id}`)
      .expect(200);
    expect(detailRes.body.data.user.username).toBe(target.user.username);
    expect(detailRes.body.data.user.activeSessionCount).toBe(1);

    // Force sign-out all sessions
    const revokeRes = await admin.agent
      .post(`/api/admin/users/${target.user.id}/revoke-sessions`)
      .expect(200);
    expect(revokeRes.body.data.revokedCount).toBe(1);
    await target.agent.post('/api/auth/refresh').expect(401);

    // Manual email verification override
    const verifyRes = await admin.agent
      .post(`/api/admin/users/${target.user.id}/verify-email`)
      .expect(200);
    expect(verifyRes.body.data.user.emailVerifiedAt).toBeTruthy();

    // Audit log filter catches both actions
    const auditRes = await admin.agent
      .get('/api/admin/audit-logs?action=USER_SESSIONS_REVOKED')
      .expect(200);
    expect(auditRes.body.data.logs).toHaveLength(1);
    expect(auditRes.body.data.logs[0].targetId).toBe(target.user.id);
  });

  it('lists and inspects submissions globally with audit logging and cleans expired tokens', async () => {
    const admin = await createAdmin('ext2');
    const player = await signup('ext_player', 'ext_player@example.com');

    const problem = await prisma.problem.findFirstOrThrow();
    const match = await prisma.match.create({
      data: {
        roomCode: 'EXT12345',
        hostId: player.user.id,
        problemId: problem.id,
        status: 'FINISHED',
        waitingExpiresAt: new Date(Date.now() + 60_000),
      },
    });
    const sub = await prisma.submission.create({
      data: {
        matchId: match.id,
        userId: player.user.id,
        language: 'PYTHON3',
        code: 'print("hello admin")',
        verdict: 'ACCEPTED',
        passed: 2,
        total: 2,
        sequenceNumber: 1,
      },
    });

    const listRes = await admin.agent
      .get('/api/admin/submissions?verdict=ACCEPTED&language=PYTHON3&search=ext_player')
      .expect(200);
    expect(listRes.body.data.submissions).toHaveLength(1);
    expect(listRes.body.data.submissions[0].id).toBe(sub.id);

    const inspectRes = await admin.agent
      .get(`/api/admin/submissions/${sub.id}`)
      .expect(200);
    expect(inspectRes.body.data.submission.code).toBe('print("hello admin")');

    const inspectLog = await prisma.adminAuditLog.findFirst({
      where: { action: 'SUBMISSION_INSPECTED', targetId: sub.id },
    });
    expect(inspectLog).toBeTruthy();

    // Seed expired reset token and run cleanup
    await prisma.passwordResetToken.create({
      data: {
        userId: player.user.id,
        tokenHash: 'a'.repeat(64),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });

    const cleanupRes = await admin.agent
      .post('/api/admin/maintenance/cleanup-tokens')
      .expect(200);
    expect(
      cleanupRes.body.data.result.expiredOrUsedPasswordResetTokens,
    ).toBeGreaterThanOrEqual(1);
  });
});
