import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';

const app = createApp();

describe('Milestone C1 — Secure Match Submission Code Viewer API', () => {
  beforeEach(async () => {
    await prisma.submission.deleteMany();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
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
      user: res.body.data.user as { id: string; username: string },
    };
  }

  async function setupFinishedMatch() {
    const host = await signup('c1_host', 'c1_host@example.com');
    const guest = await signup('c1_guest', 'c1_guest@example.com');
    const outsider = await signup('c1_out', 'c1_out@example.com');
    const problem = await prisma.problem.findFirstOrThrow();

    const created = await host.agent.post('/api/matches').send({}).expect(201);
    const matchId = created.body.data.room.id as string;
    const roomCode = created.body.data.room.roomCode as string;

    await guest.agent.post('/api/matches/join').send({ roomCode }).expect(200);
    await prisma.match.update({
      where: { id: matchId },
      data: {
        problemId: problem.id,
        status: 'FINISHED',
        endReason: 'ACCEPTED_SOLUTION',
        winnerId: host.user.id,
        startedAt: new Date(Date.now() - 60_000),
        finishedAt: new Date(),
      },
    });

    const hostSub = await prisma.submission.create({
      data: {
        matchId,
        userId: host.user.id,
        language: 'PYTHON3',
        code: 'print("host-secret-solution")',
        verdict: 'ACCEPTED',
        passed: 5,
        total: 5,
        executionTime: 18,
        memoryUsed: 4096,
        sequenceNumber: 1,
      },
    });

    const guestSub = await prisma.submission.create({
      data: {
        matchId,
        userId: guest.user.id,
        language: 'CPP17',
        code: '// guest-secret-cpp-solution',
        verdict: 'WRONG_ANSWER',
        passed: 2,
        total: 5,
        executionTime: 25,
        memoryUsed: 5120,
        sequenceNumber: 2,
      },
    });

    return { host, guest, outsider, matchId, hostSub, guestSub, problem };
  }

  it('allows owner to retrieve their own source code and metadata without hidden test data', async () => {
    const { host, matchId, hostSub } = await setupFinishedMatch();

    const res = await host.agent
      .get(`/api/matches/${matchId}/submissions/${hostSub.id}/code`)
      .expect(200);

    expect(res.body.ok).toBe(true);
    expect(res.body.data.submission).toEqual({
      submissionId: hostSub.id,
      language: 'PYTHON3',
      sourceCode: 'print("host-secret-solution")',
      verdict: 'ACCEPTED',
      executionTimeMs: 18,
      memoryKb: 4096,
      createdAt: expect.any(String),
    });
    expect(Object.keys(res.body.data.submission).sort()).toEqual([
      'createdAt',
      'executionTimeMs',
      'language',
      'memoryKb',
      'sourceCode',
      'submissionId',
      'verdict',
    ]);
  });

  it('rejects unauthenticated (401), non-participant (403), and opponent submission access (403)', async () => {
    const { host, guest, outsider, matchId, hostSub, guestSub } =
      await setupFinishedMatch();

    // Unauthenticated
    await request(app)
      .get(`/api/matches/${matchId}/submissions/${hostSub.id}/code`)
      .expect(401);

    // Non-participant
    await outsider.agent
      .get(`/api/matches/${matchId}/submissions/${hostSub.id}/code`)
      .expect(403);

    // Host attempting to read opponent's code
    const oppRes = await host.agent
      .get(`/api/matches/${matchId}/submissions/${guestSub.id}/code`)
      .expect(403);
    expect(JSON.stringify(oppRes.body)).not.toContain(
      'guest-secret-cpp-solution',
    );

    // Guest attempting to read host's code
    const oppRes2 = await guest.agent
      .get(`/api/matches/${matchId}/submissions/${hostSub.id}/code`)
      .expect(403);
    expect(JSON.stringify(oppRes2.body)).not.toContain('host-secret-solution');
  });

  it('rejects missing submissions (404), cross-match IDOR (404), and unfinished matches (409)', async () => {
    const { host, matchId, hostSub, problem } = await setupFinishedMatch();

    // Missing submission
    await host.agent
      .get(`/api/matches/${matchId}/submissions/nonexistent-sub-id/code`)
      .expect(404);

    // Create a second finished match owned by host, attempt cross-match lookup
    const second = await host.agent.post('/api/matches').send({}).expect(201);
    const secondMatchId = second.body.data.room.id as string;
    await prisma.match.update({
      where: { id: secondMatchId },
      data: {
        problemId: problem.id,
        status: 'FINISHED',
        finishedAt: new Date(),
      },
    });
    await host.agent
      .get(`/api/matches/${secondMatchId}/submissions/${hostSub.id}/code`)
      .expect(404);

    // Unfinished LIVE match returns 409
    await prisma.match.update({
      where: { id: matchId },
      data: { status: 'LIVE', finishedAt: null },
    });
    await host.agent
      .get(`/api/matches/${matchId}/submissions/${hostSub.id}/code`)
      .expect(409);
  });
});
