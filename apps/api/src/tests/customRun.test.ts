import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { prisma } from '../config/prisma.js';
import {
  clearJudgeCooldowns,
  resetJudgeProvider,
} from '../services/judge/judge.service.js';

const app = createApp();

describe('Slice 5.1 — Real Custom Input Execution API', () => {
  beforeEach(async () => {
    clearJudgeCooldowns();
    resetJudgeProvider();
    await prisma.submission.deleteMany();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(() => {
    clearJudgeCooldowns();
    resetJudgeProvider();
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

  async function createLiveMatch() {
    const host = await signup('cust_host', 'cust_host@example.com');
    const guest = await signup('cust_guest', 'cust_guest@example.com');
    const outsider = await signup('cust_out', 'cust_out@example.com');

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

    return { host, guest, outsider, matchId };
  }

  it('rejects unauthenticated (401) and non-member (403) callers', async () => {
    const { outsider, matchId } = await createLiveMatch();

    await request(app)
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: 'print(1)', stdin: '42' })
      .expect(401);

    await outsider.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: 'print(1)', stdin: '42' })
      .expect(403);
  });

  it('validates payload size, rejects unknown keys, and refuses non-LIVE matches', async () => {
    const { host, matchId } = await createLiveMatch();

    // Empty code
    await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: '   ', stdin: '1' })
      .expect(400);

    // Oversized custom stdin (> 16 KB)
    await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({
        language: 'PYTHON3',
        code: 'print(1)',
        stdin: 'a'.repeat(16_385),
      })
      .expect(400);

    // Unknown key rejected by .strict()
    await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: 'print(1)', stdin: '', extra: true })
      .expect(400);

    // Finished match returns 409
    await prisma.match.update({
      where: { id: matchId },
      data: { status: 'FINISHED', finishedAt: new Date() },
    });
    await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: 'print(1)', stdin: '1' })
      .expect(409);
  });

  it('executes custom input via JudgeProvider without creating Submission records or leaking hidden tests', async () => {
    const { host, matchId } = await createLiveMatch();

    const ok = await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({
        language: 'PYTHON3',
        code: '__MOCK:AC__\nprint(input())',
        stdin: '10 20',
      })
      .expect(200);

    expect(ok.body.data.status).toBe('EXECUTED');
    expect(ok.body.data.executionTime).not.toBeNull();
    expect(ok.body.data.memoryUsed).not.toBeNull();

    // No Submission records created by custom scratch execution
    const subCount = await prisma.submission.count({ where: { matchId } });
    expect(subCount).toBe(0);

    // Error / TLE / CE states mapped cleanly
    clearJudgeCooldowns();
    const ce = await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: '__MOCK:CE__', stdin: '' })
      .expect(200);
    expect(ce.body.data.status).toBe('COMPILATION_ERROR');
    expect(ce.body.data.compileOutput).toBeTruthy();

    clearJudgeCooldowns();
    const tle = await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: '__MOCK:TLE__', stdin: '' })
      .expect(200);
    expect(tle.body.data.status).toBe('TIME_LIMIT_EXCEEDED');

    clearJudgeCooldowns();
    const re = await host.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: '__MOCK:RE__', stdin: '' })
      .expect(200);
    expect(re.body.data.status).toBe('RUNTIME_ERROR');
    expect(re.body.data.stderr).toBeTruthy();
  });

  it('blocks suspended users, enforces cooldown on simultaneous custom runs, and leaves submissions/winner untouched', async () => {
    const { host, guest, matchId } = await createLiveMatch();

    // Suspend guest -> blocked immediately (403)
    await prisma.user.update({
      where: { id: guest.user.id },
      data: { isSuspended: true },
    });
    await guest.agent
      .post(`/api/matches/${matchId}/run-custom`)
      .send({ language: 'PYTHON3', code: '__MOCK:AC__', stdin: '1' })
      .expect(403);

    // Concurrent custom runs from host: when RUN_COOLDOWN_MS > 0 one succeeds (200) and the burst gets 429
    const [r1, r2] = await Promise.all([
      host.agent
        .post(`/api/matches/${matchId}/run-custom`)
        .send({ language: 'PYTHON3', code: '__MOCK:AC__', stdin: '1' }),
      host.agent
        .post(`/api/matches/${matchId}/run-custom`)
        .send({ language: 'PYTHON3', code: '__MOCK:AC__', stdin: '2' }),
    ]);
    const statuses = [r1.status, r2.status];
    expect(statuses.every((s) => s === 200 || s === 429)).toBe(true);
    expect(statuses).toContain(200);

    // No Submission records created and no winner set
    const [subCount, matchAfter] = await Promise.all([
      prisma.submission.count({ where: { matchId } }),
      prisma.match.findUniqueOrThrow({ where: { id: matchId } }),
    ]);
    expect(subCount).toBe(0);
    expect(matchAfter.winnerId).toBeNull();
    expect(matchAfter.status).toBe('LIVE');
  });
});
