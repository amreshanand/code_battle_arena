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

  it('allows admin to inspect match detail and submitted code while blocking non-admins', async () => {
    const admin = await createAdmin('adm_code', 'adm_code@example.com');
    const host = await signup('adm_sub_h', 'adm_sub_h@example.com');
    const guest = await signup('adm_sub_g', 'adm_sub_g@example.com');

    const created = await host.agent.post('/api/matches').send({}).expect(201);
    const matchId = created.body.data.room.id as string;
    const roomCode = created.body.data.room.roomCode as string;
    const problem = await prisma.problem.findFirstOrThrow();

    await guest.agent.post('/api/matches/join').send({ roomCode }).expect(200);
    await prisma.match.update({
      where: { id: matchId },
      data: {
        problemId: problem.id,
        status: 'LIVE',
        startedAt: new Date(),
        endsAt: new Date(Date.now() + 15 * 60_000),
      },
    });
    await prisma.submission.create({
      data: {
        matchId,
        userId: host.user.id,
        language: 'PYTHON3',
        code: 'print("admin-visible-only")',
        verdict: 'WRONG_ANSWER',
        passed: 0,
        total: 5,
        sequenceNumber: 1,
      },
    });

    // Regular player is denied
    await guest.agent.get(`/api/admin/matches/${matchId}`).expect(403);

    // Admin sees full submission code
    const detail = await admin.agent
      .get(`/api/admin/matches/${matchId}`)
      .expect(200);
    expect(detail.body.data.match.submissions).toHaveLength(1);
    expect(detail.body.data.match.submissions[0].code).toBe(
      'print("admin-visible-only")',
    );
  });

  it('blocks suspended ADMIN, supports editing problems/test-cases, blocks deleting in-use problems, and preserves audit logs', async () => {
    const admin1 = await createAdmin('adm_one', 'adm_one@example.com');
    const admin2 = await createAdmin('adm_two', 'adm_two@example.com');
    const player = await signup('adm_p_inuse', 'adm_p_inuse@example.com');

    // Create + edit problem + add + edit test case
    const created = await admin1.agent
      .post('/api/admin/problems')
      .send({
        title: 'Admin Test Editable',
        slug: 'admin-test-editable',
        difficulty: 'EASY',
        statement: 'Initial statement for editing test.',
        inputFormat: 'Single integer.',
        outputFormat: 'Single integer.',
        constraints: '1 <= n <= 10',
        starterCode: { PYTHON3: 'pass', CPP17: 'int main(){}' },
        examples: [{ input: '1', output: '1' }],
      })
      .expect(201);
    const problemId = created.body.data.problem.id as string;

    await admin1.agent
      .patch(`/api/admin/problems/${problemId}`)
      .send({ title: 'Admin Test Edited Title' })
      .expect(200);

    const tc = await admin1.agent
      .post(`/api/admin/problems/${problemId}/test-cases`)
      .send({
        orderIndex: 0,
        input: '1',
        expectedOutput: '1',
        isHidden: true,
        points: 1,
      })
      .expect(201);
    const tcId = tc.body.data.testCase.id as string;

    await admin1.agent
      .patch(`/api/admin/test-cases/${tcId}`)
      .send({ expectedOutput: '2' })
      .expect(200);

    // Block deleting a problem referenced by an existing match
    await prisma.match.create({
      data: {
        roomCode: 'ADMDEL01',
        hostId: player.user.id,
        problemId,
        status: 'WAITING',
        waitingExpiresAt: new Date(Date.now() + 60_000),
        players: { create: [{ userId: player.user.id }] },
      },
    });
    await admin1.agent
      .delete(`/api/admin/problems/${problemId}`)
      .expect(409);

    // Suspend admin2 -> admin2 can no longer access admin endpoints
    await admin1.agent
      .patch(`/api/admin/users/${admin2.user.id}/suspension`)
      .send({ isSuspended: true })
      .expect(200);
    await admin2.agent.get('/api/admin/overview').expect(403);

    // Audit log tracks admin actions with admin identity
    const logs = await admin1.agent.get('/api/admin/audit-logs').expect(200);
    const actions = logs.body.data.logs.map(
      (l: { action: string }) => l.action,
    );
    expect(actions).toContain('PROBLEM_UPDATED');
    expect(actions).toContain('TEST_CASE_UPDATED');
    expect(actions).toContain('USER_SUSPENDED');
    expect(logs.body.data.logs[0].adminUsername).toBe('adm_one');
  });

  it('prevents concurrent admins from removing the last active administrator', async () => {
    const admin1 = await createAdmin('adm_race1', 'adm_race1@example.com');
    const admin2 = await createAdmin('adm_race2', 'adm_race2@example.com');

    const [res1, res2] = await Promise.all([
      admin1.agent
        .patch(`/api/admin/users/${admin2.user.id}/role`)
        .send({ role: 'USER' }),
      admin2.agent
        .patch(`/api/admin/users/${admin1.user.id}/suspension`)
        .send({ isSuspended: true }),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const rejected = res1.status === 409 ? res1 : res2;
    expect(rejected.body.error.code).toBe('LAST_ADMIN_PROTECTED');

    const remainingAdmins = await prisma.user.count({
      where: { role: 'ADMIN', isSuspended: false },
    });
    expect(remainingAdmins).toBe(1);
  });

  it('refuses to force-cancel matches already in FINISHED or EXPIRED terminal states', async () => {
    const admin = await createAdmin('adm_term', 'adm_term@example.com');
    const host = await signup('adm_term_h', 'adm_term_h@example.com');
    const problem = await prisma.problem.findFirstOrThrow();

    const finished = await prisma.match.create({
      data: {
        roomCode: 'ADMFIN01',
        hostId: host.user.id,
        problemId: problem.id,
        status: 'FINISHED',
        endReason: 'ACCEPTED_SOLUTION',
        finishedAt: new Date(),
        waitingExpiresAt: new Date(Date.now() + 60_000),
        players: { create: [{ userId: host.user.id }] },
      },
    });
    const expired = await prisma.match.create({
      data: {
        roomCode: 'ADMEXP01',
        hostId: host.user.id,
        status: 'EXPIRED',
        endReason: 'ROOM_EXPIRED',
        finishedAt: new Date(),
        waitingExpiresAt: new Date(Date.now() - 60_000),
        players: { create: [{ userId: host.user.id }] },
      },
    });

    await admin.agent
      .post(`/api/admin/matches/${finished.id}/cancel`)
      .expect(409);
    await admin.agent
      .post(`/api/admin/matches/${expired.id}/cancel`)
      .expect(409);

    const [fAfter, eAfter] = await Promise.all([
      prisma.match.findUniqueOrThrow({ where: { id: finished.id } }),
      prisma.match.findUniqueOrThrow({ where: { id: expired.id } }),
    ]);
    expect(fAfter.status).toBe('FINISHED');
    expect(eAfter.status).toBe('EXPIRED');
  });
});
