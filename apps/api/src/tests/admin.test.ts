import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

describe('Admin Panel API', () => {
  beforeEach(async () => {
    await prisma.adminAuditLog.deleteMany();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
    await prisma.problem.deleteMany({
      where: { slug: { startsWith: 'admin-test-' } },
    });
  });

  async function signup(username: string, email: string) {
    const agent = request.agent(app);
    const res = await agent
      .post('/api/auth/signup')
      .send({ username, email, password: 'Password123' })
      .expect(201);
    return {
      agent,
      user: res.body.data.user as { id: string; username: string; role: string },
    };
  }

  async function createAdmin(username: string, email: string) {
    const acc = await signup(username, email);
    await prisma.user.update({
      where: { id: acc.user.id },
      data: { role: 'ADMIN' },
    });
    return acc;
  }

  it('rejects unauthenticated (401) and non-admin (403) callers', async () => {
    await request(app).get('/api/admin/overview').expect(401);
    const regular = await signup('adm_reg', 'adm_reg@example.com');
    expect(regular.user.role).toBe('USER');
    await regular.agent.get('/api/admin/overview').expect(403);
    await regular.agent.get('/api/admin/users').expect(403);
    await regular.agent.get('/api/admin/problems').expect(403);
  });

  it('allows admin to create problem and hidden test cases while keeping public API isolated', async () => {
    const admin = await createAdmin('adm_owner', 'adm_owner@example.com');
    const player = await signup('adm_player', 'adm_player@example.com');

    const created = await admin.agent
      .post('/api/admin/problems')
      .send({
        title: 'Admin Test Double',
        slug: 'admin-test-double',
        difficulty: 'EASY',
        statement: 'Read an integer and print twice its value.',
        inputFormat: 'Single integer n.',
        outputFormat: 'Single integer 2n.',
        constraints: '-1000 <= n <= 1000',
        starterCode: {
          PYTHON3: 'print(int(input()) * 2)',
          CPP17: 'int main(){}',
        },
        examples: [{ input: '3', output: '6' }],
      })
      .expect(201);

    const problemId = created.body.data.problem.id as string;

    // Add a hidden test case
    const tcRes = await admin.agent
      .post(`/api/admin/problems/${problemId}/test-cases`)
      .send({
        orderIndex: 0,
        input: 'secret_input_42',
        expectedOutput: 'secret_output_84',
        isHidden: true,
        points: 1,
      })
      .expect(201);
    const testCaseId = tcRes.body.data.testCase.id as string;

    // Admin sees hidden test case
    const adminDetail = await admin.agent
      .get(`/api/admin/problems/${problemId}`)
      .expect(200);
    expect(adminDetail.body.data.problem.testCases).toHaveLength(1);
    expect(adminDetail.body.data.problem.testCases[0].input).toBe(
      'secret_input_42',
    );

    // Public player NEVER sees hidden test case
    const publicDetail = await player.agent
      .get('/api/problems/admin-test-double')
      .expect(200);
    expect(JSON.stringify(publicDetail.body)).not.toContain('secret_input_42');
    expect(JSON.stringify(publicDetail.body)).not.toContain('secret_output_84');
    expect(JSON.stringify(publicDetail.body)).not.toContain(testCaseId);

    // Delete test case & problem cleanly
    await admin.agent.delete(`/api/admin/test-cases/${testCaseId}`).expect(200);
    await admin.agent.delete(`/api/admin/problems/${problemId}`).expect(200);

    // Audit log recorded all actions
    const logs = await admin.agent.get('/api/admin/audit-logs').expect(200);
    expect(logs.body.data.logs.length).toBeGreaterThanOrEqual(4);
  });

  it('suspends users immediately, blocks login/auth, and prevents self-demotion/self-suspension', async () => {
    const admin = await createAdmin('adm_mod', 'adm_mod@example.com');
    const target = await signup('adm_target', 'adm_target@example.com');

    // Self-protection
    await admin.agent
      .patch(`/api/admin/users/${admin.user.id}/role`)
      .send({ role: 'USER' })
      .expect(400);
    await admin.agent
      .patch(`/api/admin/users/${admin.user.id}/suspension`)
      .send({ isSuspended: true })
      .expect(400);

    // Suspend target user
    await admin.agent
      .patch(`/api/admin/users/${target.user.id}/suspension`)
      .send({ isSuspended: true, reason: 'Rule violation' })
      .expect(200);

    // Existing session cookie rejected
    await target.agent.get('/api/auth/me').expect(403);
    // Refresh rejected
    await target.agent.post('/api/auth/refresh').expect(403);
    // Login rejected
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'adm_target', password: 'Password123' })
      .expect(403);

    // Unsuspend restores login
    await admin.agent
      .patch(`/api/admin/users/${target.user.id}/suspension`)
      .send({ isSuspended: false })
      .expect(200);
    await request(app)
      .post('/api/auth/login')
      .send({ identifier: 'adm_target', password: 'Password123' })
      .expect(200);
  });

  it('lists overview and force-cancels an active match', async () => {
    const admin = await createAdmin('adm_ops', 'adm_ops@example.com');
    const host = await signup('adm_host', 'adm_host@example.com');

    const created = await host.agent.post('/api/matches').send({}).expect(201);
    const matchId = created.body.data.room.id as string;

    const overview = await admin.agent.get('/api/admin/overview').expect(200);
    expect(overview.body.data.overview.matches.waiting).toBeGreaterThanOrEqual(
      1,
    );

    const cancelled = await admin.agent
      .post(`/api/admin/matches/${matchId}/cancel`)
      .expect(200);
    expect(cancelled.body.data.match.status).toBe('CANCELLED');

    // Second cancel returns 409
    await admin.agent.post(`/api/admin/matches/${matchId}/cancel`).expect(409);
  });
});
