import type { RoomStateDTO } from '@code-battle-arena/shared';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import {
  clearJudgeCooldowns,
  evaluateMatchWinner,
  getJudgeQueue,
  recoverStalledSubmissions,
  resetJudgeProvider,
  resetJudgeQueue,
} from '../services/judge/judge.service.js';

const app = createApp();

describe('Phase 3 M3 — Ordered Winner Resolution & Race Safety', () => {
  const origRunCooldown = env.RUN_COOLDOWN_MS;
  const origSubmitCooldown = env.SUBMIT_COOLDOWN_MS;
  const origJudgeTimeout = env.JUDGE_TIMEOUT_MS;

  beforeEach(async () => {
    env.RUN_COOLDOWN_MS = 0;
    env.SUBMIT_COOLDOWN_MS = 0;
    clearJudgeCooldowns();
    resetJudgeProvider();
    resetJudgeQueue();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    env.RUN_COOLDOWN_MS = origRunCooldown;
    env.SUBMIT_COOLDOWN_MS = origSubmitCooldown;
    env.JUDGE_TIMEOUT_MS = origJudgeTimeout;
    await getJudgeQueue().waitForIdle();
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

  async function createLiveMatch(prefix: string) {
    const alice = await signup(`${prefix}_a`, `${prefix}_a@example.com`);
    const bob = await signup(`${prefix}_b`, `${prefix}_b@example.com`);
    const problem = await prisma.problem.findUniqueOrThrow({
      where: { slug: 'sum-of-even-squares' },
    });

    const room = (await alice.agent.post('/api/matches').expect(201)).body.data
      .room as RoomStateDTO;
    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);

    const startedAt = new Date(Date.now() - 5000);
    const endsAt = new Date(startedAt.getTime() + 15 * 60_000);
    await prisma.match.update({
      where: { id: room.id },
      data: {
        status: 'LIVE',
        problemId: problem.id,
        startedAt,
        endsAt,
      },
    });

    return { alice, bob, matchId: room.id };
  }

  it('awards win to earlier sequenceNumber even when later ACCEPTED finishes first', async () => {
    const { alice, bob, matchId } = await createLiveMatch('race');

    // Player A submits seq=1 (slow: 400ms) -> ACCEPTED
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:DELAY:400__ __MOCK:AC__' })
      .expect(202);

    // Player B submits seq=2 (fast: 0ms) -> ACCEPTED
    await bob.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:AC__' })
      .expect(202);

    await getJudgeQueue().waitForIdle();

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: matchId },
    });
    expect(dbMatch.status).toBe('FINISHED');
    expect(dbMatch.winnerId).toBe(alice.user.id);
    expect(dbMatch.endReason).toBe('ACCEPTED_SOLUTION');
  });

  it('holds match LIVE while earlier submission is QUEUED, then awards later ACCEPTED once earlier fails', async () => {
    const { alice, bob, matchId } = await createLiveMatch('hold');
    const now = new Date();

    const subA = await prisma.submission.create({
      data: {
        matchId,
        userId: alice.user.id,
        language: 'PYTHON3',
        code: '# pending',
        verdict: 'JUDGING',
        sequenceNumber: 1,
        receivedAt: now,
        dispatchedAt: now,
      },
    });
    await prisma.submission.create({
      data: {
        matchId,
        userId: bob.user.id,
        language: 'PYTHON3',
        code: '# __MOCK:AC__',
        verdict: 'ACCEPTED',
        passed: 7,
        total: 7,
        sequenceNumber: 2,
        receivedAt: now,
        judgedAt: now,
      },
    });

    // While seq=1 is JUDGING within SLA, seq=2 MUST NOT win
    const held = await evaluateMatchWinner(matchId, now);
    expect(held.finalized).toBe(false);

    // Once seq=1 finishes as WRONG_ANSWER, seq=2 wins immediately
    await prisma.submission.update({
      where: { id: subA.id },
      data: { verdict: 'WRONG_ANSWER', judgedAt: now },
    });
    const [w1, w2] = await Promise.all([
      evaluateMatchWinner(matchId, now),
      evaluateMatchWinner(matchId, now),
    ]);
    expect([w1.finalized, w2.finalized].filter(Boolean)).toHaveLength(1);

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: matchId },
    });
    expect(dbMatch.status).toBe('FINISHED');
    expect(dbMatch.winnerId).toBe(bob.user.id);
  });

  it('unblocks stalled earlier submission after JUDGE_TIMEOUT_MS and awards win to later ACCEPTED', async () => {
    const { alice, bob, matchId } = await createLiveMatch('stall');
    env.JUDGE_TIMEOUT_MS = 1000;
    const oldTime = new Date(Date.now() - 5000);

    const subA = await prisma.submission.create({
      data: {
        matchId,
        userId: alice.user.id,
        language: 'PYTHON3',
        code: '# stalled',
        verdict: 'JUDGING',
        sequenceNumber: 1,
        receivedAt: oldTime,
        dispatchedAt: oldTime,
      },
    });
    await prisma.submission.create({
      data: {
        matchId,
        userId: bob.user.id,
        language: 'PYTHON3',
        code: '# __MOCK:AC__',
        verdict: 'ACCEPTED',
        passed: 7,
        total: 7,
        sequenceNumber: 2,
        receivedAt: new Date(oldTime.getTime() + 100),
        judgedAt: new Date(oldTime.getTime() + 200),
      },
    });

    const recovered = await recoverStalledSubmissions(new Date());
    expect(recovered).toBe(1);

    const freshA = await prisma.submission.findUniqueOrThrow({
      where: { id: subA.id },
    });
    expect(freshA.verdict).toBe('JUDGE_ERROR');

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: matchId },
    });
    expect(dbMatch.status).toBe('FINISHED');
    expect(dbMatch.winnerId).toBe(bob.user.id);
    expect(dbMatch.endReason).toBe('ACCEPTED_SOLUTION');
  });
});
