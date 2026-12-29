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

  it('supports analytics, clone problem, bulk test-case import, dry run, per-session revoke, admin password reset, and match reconcile', async () => {
    const admin = await createAdmin('pwr');
    const player = await signup('pwr_player', 'pwr_player@example.com');

    // Non-admin blocked from new power endpoints
    await player.agent.get('/api/admin/analytics').expect(403);
    await player.agent
      .post('/api/admin/maintenance/reconcile-matches')
      .expect(403);

    // Analytics
    const analyticsRes = await admin.agent
      .get('/api/admin/analytics')
      .expect(200);
    expect(analyticsRes.body.data.analytics.window7d.newUsers).toBeGreaterThanOrEqual(2);
    expect(analyticsRes.body.data.analytics.window30d.newUsers).toBeGreaterThanOrEqual(2);

    // Clone problem + bulk import test cases + dry run
    const sourceProblem = await prisma.problem.findFirstOrThrow();
    const cloneRes = await admin.agent
      .post(`/api/admin/problems/${sourceProblem.id}/clone`)
      .send({ title: 'Cloned Test Problem', slug: `cloned-${Date.now().toString(36)}` })
      .expect(201);
    const clonedId = cloneRes.body.data.problem.id as string;

    const bulkRes = await admin.agent
      .post(`/api/admin/problems/${clonedId}/test-cases/bulk`)
      .send({
        testCases: [
          { orderIndex: 99, input: '1', expectedOutput: '1', isHidden: false, points: 2 },
        ],
      })
      .expect(200);
    expect(bulkRes.body.data.importedCount).toBe(1);

    const dryRes = await admin.agent
      .post(`/api/admin/problems/${clonedId}/dry-run`)
      .send({ language: 'PYTHON3', code: '# __MOCK:AC__' })
      .expect(200);
    expect(dryRes.body.data.result.verdict).toBe('ACCEPTED');
    expect(dryRes.body.data.result.total).toBeGreaterThanOrEqual(1);

    // Clean up cloned problem so seeded bank stays clean
    await admin.agent.delete(`/api/admin/problems/${clonedId}`).expect(200);

    // Per-session list & individual revoke
    const sessionsRes = await admin.agent
      .get(`/api/admin/users/${player.user.id}/sessions`)
      .expect(200);
    expect(sessionsRes.body.data.sessions).toHaveLength(1);
    const sessionId = sessionsRes.body.data.sessions[0].id as string;
    await admin.agent
      .delete(`/api/admin/users/${player.user.id}/sessions/${sessionId}`)
      .expect(200);
    await player.agent.post('/api/auth/refresh').expect(401);

    // Admin-triggered password reset (never returns raw token)
    const resetRes = await admin.agent
      .post(`/api/admin/users/${player.user.id}/send-password-reset`)
      .expect(200);
    expect(resetRes.body.ok).toBe(true);
    expect(JSON.stringify(resetRes.body)).not.toContain('token=');

    // Match reconcile + audit targetType filter
    const reconcileRes = await admin.agent
      .post('/api/admin/maintenance/reconcile-matches')
      .expect(200);
    expect(reconcileRes.body.data.result).toHaveProperty('expiredWaiting');

    const auditRes = await admin.agent
      .get('/api/admin/audit-logs?targetType=System')
      .expect(200);
    expect(auditRes.body.data.logs.length).toBeGreaterThanOrEqual(1);
  });

  it('supports bulk user actions, sorting, force-draw, re-judge, and audit date filters', async () => {
    const admin = await createAdmin('blk');
    const u1 = await signup('blk_one', 'blk_one@example.com');
    const u2 = await signup('blk_two', 'blk_two@example.com');

    // Non-admin blocked
    await u1.agent
      .post('/api/admin/users/bulk-action')
      .send({ userIds: [u2.user.id], action: 'SUSPEND' })
      .expect(403);

    // Bulk suspend skips self and suspends u1/u2
    const bulkRes = await admin.agent
      .post('/api/admin/users/bulk-action')
      .send({ userIds: [admin.user.id, u1.user.id, u2.user.id], action: 'SUSPEND' })
      .expect(200);
    expect(bulkRes.body.data.affectedCount).toBe(2);
    expect(bulkRes.body.data.skippedIds).toContain(admin.user.id);

    // Sort users by matches
    await admin.agent.get('/api/admin/users?sort=matches').expect(200);

    // Force-draw active match
    const problem = await prisma.problem.findFirstOrThrow();
    const match = await prisma.match.create({
      data: {
        roomCode: 'DRW12345',
        hostId: u1.user.id,
        problemId: problem.id,
        status: 'LIVE',
        waitingExpiresAt: new Date(Date.now() + 60_000),
        startedAt: new Date(),
        endsAt: new Date(Date.now() + 600_000),
      },
    });
    const drawRes = await admin.agent
      .post(`/api/admin/matches/${match.id}/force-draw`)
      .send({ reason: 'Stuck judge' })
      .expect(200);
    expect(drawRes.body.data.match.status).toBe('FINISHED');
    expect(drawRes.body.data.match.endReason).toBe('TIMEOUT_DRAW');

    // Re-judge JUDGE_ERROR submission
    const sub = await prisma.submission.create({
      data: {
        matchId: match.id,
        userId: u1.user.id,
        language: 'PYTHON3',
        code: '# __MOCK:AC__',
        verdict: 'JUDGE_ERROR',
        passed: 0,
        total: 0,
        sequenceNumber: 1,
      },
    });
    const rejudgeRes = await admin.agent
      .post(`/api/admin/submissions/${sub.id}/rejudge`)
      .expect(200);
    expect(rejudgeRes.body.data.queued).toBe(true);

    // Audit date-range filter
    const today = new Date().toISOString().slice(0, 10);
    const auditRes = await admin.agent
      .get(`/api/admin/audit-logs?from=${today}&to=${today}`)
      .expect(200);
    expect(auditRes.body.data.logs.length).toBeGreaterThanOrEqual(2);
  });
});
