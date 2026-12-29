import http from 'node:http';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import {
  finalizeDisconnectForfeitIfDue,
  finalizeExpiredMatchIfDue,
} from '../services/match-engine/matchEngine.js';
import {
  clearJudgeCooldowns,
  getJudgeQueue,
  resetJudgeProvider,
  resetJudgeQueue,
} from '../services/judge/judge.service.js';
import { presenceRegistry } from '../sockets/presence.js';
import { attachSocketServer } from '../sockets/socketServer.js';

const app = createApp();

describe('Phase 3 M5 — Match Results API', () => {
  let httpServer: http.Server;
  let stopSweep: () => void;
  let waitForSocketTasks: () => Promise<void>;
  const origRunCooldown = env.RUN_COOLDOWN_MS;
  const origSubmitCooldown = env.SUBMIT_COOLDOWN_MS;

  beforeAll(async () => {
    httpServer = http.createServer(app);
    const attached = attachSocketServer(httpServer);
    stopSweep = attached.stopExpirySweep;
    waitForSocketTasks = attached.waitForSocketTasks;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
  });

  afterAll(async () => {
    stopSweep();
    await new Promise<void>((resolve) => {
      httpServer.close(() => resolve());
    });
  });

  beforeEach(async () => {
    env.RUN_COOLDOWN_MS = 0;
    env.SUBMIT_COOLDOWN_MS = 0;
    clearJudgeCooldowns();
    resetJudgeProvider();
    resetJudgeQueue();
    presenceRegistry.clear();
    await waitForSocketTasks();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    env.RUN_COOLDOWN_MS = origRunCooldown;
    env.SUBMIT_COOLDOWN_MS = origSubmitCooldown;
    await getJudgeQueue().waitForIdle();
    await waitForSocketTasks();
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
    const alice = await signup(`${prefix}_alice`, `${prefix}_a@example.com`);
    const bob = await signup(`${prefix}_bob`, `${prefix}_b@example.com`);

    const created = await alice.agent.post('/api/matches').send({}).expect(201);
    const matchId = created.body.data.room.id as string;
    const roomCode = created.body.data.room.roomCode as string;

    await bob.agent.post('/api/matches/join').send({ roomCode }).expect(200);
    await alice.agent
      .post(`/api/matches/${matchId}/ready`)
      .send({ isReady: true })
      .expect(200);
    await bob.agent
      .post(`/api/matches/${matchId}/ready`)
      .send({ isReady: true })
      .expect(200);

    const now = new Date();
    const endsAt = new Date(now.getTime() + 15 * 60_000);
    const match = await prisma.match.update({
      where: { id: matchId },
      data: {
        status: 'LIVE',
        countdownEndsAt: now,
        startedAt: now,
        endsAt,
      },
    });

    return { alice, bob, matchId, problemId: match.problemId! };
  }

  it('rejects non-participants (403), missing matches (404), and unfinished matches (409)', async () => {
    const { alice, matchId } = await createLiveMatch('res_auth');
    const outsider = await signup('res_out', 'res_out@example.com');

    await alice.agent.get(`/api/matches/${matchId}/results`).expect(409);
    await outsider.agent.get(`/api/matches/${matchId}/results`).expect(403);
    await alice.agent.get('/api/matches/nonexistent_match_id/results').expect(404);
  });

  it('returns consistent winner/loser results, strips hidden tests, and isolates caller submissions', async () => {
    const { alice, bob, matchId, problemId } = await createLiveMatch('res_win');

    const hiddenCases = await prisma.testCase.findMany({
      where: { problemId, isHidden: true },
    });
    expect(hiddenCases.length).toBeGreaterThan(0);

    // Bob submits WA first
    await bob.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({
        language: 'PYTHON3',
        code: '# __MOCK:WA__',
        clientRequestId: 'bob-wa-1',
      })
      .expect(202);
    await getJudgeQueue().waitForIdle();

    // Alice submits AC -> finishes match
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({
        language: 'PYTHON3',
        code: '# __MOCK:AC__',
        clientRequestId: 'alice-ac-1',
      })
      .expect(202);
    await getJudgeQueue().waitForIdle();

    const aliceRes = await alice.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);
    const bobRes = await bob.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);

    const a = aliceRes.body.data.result;
    const b = bobRes.body.data.result;

    expect(a.status).toBe('FINISHED');
    expect(a.winnerId).toBe(alice.user.id);
    expect(a.endReason).toBe('ACCEPTED_SOLUTION');
    expect(a.durationMs).toBeGreaterThanOrEqual(0);
    expect(a.problem).toBeTruthy();

    const aAlice = a.players.find(
      (p: { userId: string }) => p.userId === alice.user.id,
    );
    const aBob = a.players.find(
      (p: { userId: string }) => p.userId === bob.user.id,
    );
    expect(aAlice.outcome).toBe('WIN');
    expect(aAlice.acceptedSubmissions).toBe(1);
    expect(aAlice.totalSubmissions).toBe(1);
    expect(aAlice.bestAcceptedSubmission?.verdict).toBe('ACCEPTED');

    expect(aBob.outcome).toBe('LOSS');
    expect(aBob.acceptedSubmissions).toBe(0);
    expect(aBob.totalSubmissions).toBe(1);
    expect(aBob.bestAcceptedSubmission).toBeNull();

    // Caller submission history is isolated to the viewer
    expect(a.mySubmissions).toHaveLength(1);
    expect(a.mySubmissions[0].userId).toBe(alice.user.id);
    expect(b.mySubmissions).toHaveLength(1);
    expect(b.mySubmissions[0].userId).toBe(bob.user.id);

    // Chronological submission timeline exposes metadata only (no source code)
    expect(a.timeline).toHaveLength(2);
    expect(a.timeline[0].sequenceNumber).toBeLessThan(a.timeline[1].sequenceNumber);
    expect(a.timeline[0].username).toBe(bob.user.username);
    expect(a.timeline[0].isMine).toBe(false);
    expect(a.timeline[1].username).toBe(alice.user.username);
    expect(a.timeline[1].isMine).toBe(true);
    expect(a.timeline[0]).not.toHaveProperty('code');
    expect(a.timeline[0]).not.toHaveProperty('sourceCode');
    expect(b.timeline).toHaveLength(2);
    expect(b.timeline[0].isMine).toBe(true);
    expect(b.timeline[1].isMine).toBe(false);

    // Consistency across repeated reads and both viewers
    expect(b.winnerId).toBe(a.winnerId);
    expect(b.endReason).toBe(a.endReason);
    expect(b.durationMs).toBe(a.durationMs);

    // Hidden test privacy & no raw code exposure
    const serialized = JSON.stringify(aliceRes.body);
    expect(serialized).not.toContain('__MOCK:AC__');
    expect(serialized).not.toContain('__MOCK:WA__');
    for (const tc of hiddenCases) {
      expect(serialized).not.toContain(tc.id);
    }
  });

  it('handles draw with no accepted submissions and ignores duplicate finalization', async () => {
    const { alice, bob, matchId } = await createLiveMatch('res_draw');

    const pastEndsAt = new Date(Date.now() - 1000);
    await prisma.match.update({
      where: { id: matchId },
      data: { endsAt: pastEndsAt },
    });

    const first = await finalizeExpiredMatchIfDue(matchId, new Date());
    expect(first.transitioned).toBe(true);

    const second = await finalizeExpiredMatchIfDue(matchId, new Date());
    expect(second.transitioned).toBe(false);

    const res = await alice.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);
    const result = res.body.data.result;
    expect(result.winnerId).toBeNull();
    expect(result.endReason).toBe('TIMEOUT_DRAW');
    expect(result.mySubmissions).toEqual([]);
    for (const p of result.players) {
      expect(p.outcome).toBe('DRAW');
      expect(p.acceptedSubmissions).toBe(0);
      expect(p.bestAcceptedSubmission).toBeNull();
    }

    const bobRes = await bob.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);
    expect(bobRes.body.data.result.winnerId).toBeNull();
  });

  it('handles disconnect forfeit outcome accurately', async () => {
    const { alice, bob, matchId } = await createLiveMatch('res_forfeit');

    const disconnectedAt = new Date(
      Date.now() - (env.MATCH_DISCONNECT_GRACE_SECONDS + 10) * 1000,
    );
    await prisma.matchPlayer.update({
      where: { matchId_userId: { matchId, userId: alice.user.id } },
      data: { connectionStatus: 'DISCONNECTED', disconnectedAt },
    });

    const forfeited = await finalizeDisconnectForfeitIfDue(matchId, new Date());
    expect(forfeited.transitioned).toBe(true);

    const res = await alice.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);
    const result = res.body.data.result;
    expect(result.endReason).toBe('DISCONNECT_FORFEIT');
    expect(result.winnerId).toBe(bob.user.id);
    const alicePlayer = result.players.find(
      (p: { userId: string }) => p.userId === alice.user.id,
    );
    const bobPlayer = result.players.find(
      (p: { userId: string }) => p.userId === bob.user.id,
    );
    expect(alicePlayer.outcome).toBe('LOSS');
    expect(bobPlayer.outcome).toBe('WIN');
  });

  it('handles timeout progress outcome accurately', async () => {
    const { alice, bob, matchId } = await createLiveMatch('res_timeout');

    await prisma.match.update({
      where: { id: matchId },
      data: { endsAt: new Date(Date.now() - 1000) },
    });
    await prisma.matchPlayer.update({
      where: { matchId_userId: { matchId, userId: alice.user.id } },
      data: { bestPassed: 4, bestTotal: 6 },
    });
    await prisma.matchPlayer.update({
      where: { matchId_userId: { matchId, userId: bob.user.id } },
      data: { bestPassed: 2, bestTotal: 6 },
    });

    const finalized = await finalizeExpiredMatchIfDue(matchId, new Date());
    expect(finalized.transitioned).toBe(true);

    const res = await alice.agent
      .get(`/api/matches/${matchId}/results`)
      .expect(200);
    expect(res.body.data.result.endReason).toBe('TIMEOUT_PROGRESS');
    expect(res.body.data.result.winnerId).toBe(alice.user.id);
  });
});
