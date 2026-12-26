import http from 'node:http';
import type {
  ClientToServerEvents,
  RoomStateDTO,
  ServerToClientEvents,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import { io as ioClient, type Socket } from 'socket.io-client';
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
  clearJudgeCooldowns,
  getJudgeQueue,
  resetJudgeProvider,
  resetJudgeQueue,
} from '../services/judge/judge.service.js';
import { presenceRegistry } from '../sockets/presence.js';
import { attachSocketServer } from '../sockets/socketServer.js';

const app = createApp();

function extractCookies(setCookie: string[] | string | undefined): string {
  if (!setCookie) return '';
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((c) => c.split(';')[0]).join('; ');
}

describe('Phase 3 M3 — Run, Submit, Limits & Socket Privacy', () => {
  let httpServer: http.Server;
  let serverUrl: string;
  let stopSweep: () => void;
  let waitForSocketTasks: () => Promise<void>;
  const clients: Array<Socket<ServerToClientEvents, ClientToServerEvents>> = [];
  const origRunCooldown = env.RUN_COOLDOWN_MS;
  const origSubmitCooldown = env.SUBMIT_COOLDOWN_MS;
  const origMaxSubs = env.MAX_SUBMISSIONS_PER_MATCH;

  beforeAll(async () => {
    httpServer = http.createServer(app);
    const attached = attachSocketServer(httpServer);
    stopSweep = attached.stopExpirySweep;
    waitForSocketTasks = attached.waitForSocketTasks;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind submissions test server');
    }
    serverUrl = `http://127.0.0.1:${addr.port}`;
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
    env.MAX_SUBMISSIONS_PER_MATCH = 20;
    clearJudgeCooldowns();
    resetJudgeProvider();
    resetJudgeQueue();
    for (const client of clients.splice(0)) {
      client.removeAllListeners();
      client.disconnect();
    }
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
    env.MAX_SUBMISSIONS_PER_MATCH = origMaxSubs;
    await getJudgeQueue().waitForIdle();
    for (const client of clients.splice(0)) {
      client.removeAllListeners();
      client.disconnect();
    }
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
      cookieHeader: extractCookies(res.headers['set-cookie']),
    };
  }

  async function connectSocket(cookieHeader: string) {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = ioClient(
      serverUrl,
      {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { cookie: cookieHeader },
      },
    );
    clients.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  async function createLiveMatch(prefix = 'sub') {
    const alice = await signup(`${prefix}_a`, `${prefix}_a@example.com`);
    const bob = await signup(`${prefix}_b`, `${prefix}_b@example.com`);
    const problem = await prisma.problem.findUniqueOrThrow({
      where: { slug: 'sum-of-even-squares' },
      include: { testCases: true },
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

    return { alice, bob, matchId: room.id, problem };
  }

  it('executes public sample cases only on Run without persisting submissions or leaking hidden data', async () => {
    const { alice, matchId, problem } = await createLiveMatch('run');
    const hidden = problem.testCases.filter((tc) => tc.isHidden);
    const samples = problem.testCases.filter((tc) => !tc.isHidden);

    const res = await alice.agent
      .post(`/api/matches/${matchId}/run`)
      .send({ language: 'PYTHON3', code: '# __MOCK:AC__' })
      .expect(200);

    expect(res.body.data.verdict).toBe('ACCEPTED');
    expect(res.body.data.total).toBe(samples.length);
    expect(res.body.data.passed).toBe(samples.length);

    const serialized = JSON.stringify(res.body);
    for (const h of hidden) {
      expect(serialized).not.toContain(h.id);
      expect(serialized).not.toContain(h.input);
    }

    const dbCount = await prisma.submission.count({ where: { matchId } });
    expect(dbCount).toBe(0);
  });

  it('enforces Run and Submit cooldowns, 64 KB code limit, and per-player submission limit', async () => {
    const { alice, matchId } = await createLiveMatch('lim');

    // 64 KB source size validation
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: 'x'.repeat(65_537) })
      .expect(400);

    // Run cooldown
    env.RUN_COOLDOWN_MS = 5000;
    await alice.agent
      .post(`/api/matches/${matchId}/run`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' })
      .expect(200);
    const cooledRun = await alice.agent
      .post(`/api/matches/${matchId}/run`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' });
    expect(cooledRun.status).toBe(429);
    expect(cooledRun.body.error.code).toBe('RUN_COOLDOWN');

    // Submit cooldown
    env.SUBMIT_COOLDOWN_MS = 5000;
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' })
      .expect(202);
    const cooledSub = await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' });
    expect(cooledSub.status).toBe(429);
    expect(cooledSub.body.error.code).toBe('SUBMIT_COOLDOWN');

    // Per-player submission cap
    env.SUBMIT_COOLDOWN_MS = 0;
    env.MAX_SUBMISSIONS_PER_MATCH = 2;
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' })
      .expect(202);
    const capped = await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' });
    expect(capped.status).toBe(429);
    expect(capped.body.error.code).toBe('SUBMISSION_LIMIT_REACHED');
  });

  it('deduplicates clientRequestId and allocates unique sequential numbers concurrently', async () => {
    const { alice, bob, matchId } = await createLiveMatch('seq');

    const [dup1, dup2] = await Promise.all([
      alice.agent.post(`/api/matches/${matchId}/submit`).send({
        language: 'PYTHON3',
        code: '# __MOCK:WA__',
        clientRequestId: 'req-abc-123',
      }),
      alice.agent.post(`/api/matches/${matchId}/submit`).send({
        language: 'PYTHON3',
        code: '# __MOCK:WA__',
        clientRequestId: 'req-abc-123',
      }),
    ]);

    expect([dup1.status, dup2.status].sort((a, b) => a - b)).toEqual([200, 202]);
    expect(dup1.body.data.submission.id).toBe(dup2.body.data.submission.id);
    expect(dup1.body.data.submission.sequenceNumber).toBe(
      dup2.body.data.submission.sequenceNumber,
    );

    const [s1, s2] = await Promise.all([
      alice.agent
        .post(`/api/matches/${matchId}/submit`)
        .send({ language: 'PYTHON3', code: '# __MOCK:WA__' }),
      bob.agent
        .post(`/api/matches/${matchId}/submit`)
        .send({ language: 'CPP17', code: '// __MOCK:WA__' }),
    ]);
    expect(s1.status).toBe(202);
    expect(s2.status).toBe(202);
    const seqs = [
      s1.body.data.submission.sequenceNumber,
      s2.body.data.submission.sequenceNumber,
    ].sort((a, b) => a - b);
    expect(seqs).toEqual([2, 3]);
  });

  it('delivers submission:result privately to submitter only and isolates GET /submissions', async () => {
    const { alice, bob, matchId, problem } = await createLiveMatch('priv');
    const sA = await connectSocket(alice.cookieHeader);
    const sB = await connectSocket(bob.cookieHeader);
    await new Promise<void>((r) =>
      sA.emit('room:subscribe', { matchId }, () => r()),
    );
    await new Promise<void>((r) =>
      sB.emit('room:subscribe', { matchId }, () => r()),
    );

    const bobPrivateResults: SubmissionSummaryDTO[] = [];
    sB.on('submission:result', (p) => bobPrivateResults.push(p.submission));

    const aliceResult = new Promise<SubmissionSummaryDTO>((resolve) => {
      sA.once('submission:result', (p) => resolve(p.submission));
    });

    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:PARTIAL:3__' })
      .expect(202);

    const res = await aliceResult;
    await getJudgeQueue().waitForIdle();

    expect(res.verdict).toBe('WRONG_ANSWER');
    expect(res.passed).toBe(3);
    expect(res.total).toBe(problem.testCases.length);
    expect(bobPrivateResults).toHaveLength(0);

    // Bob's GET /submissions returns empty list (never Alice's submission)
    const bobList = await bob.agent
      .get(`/api/matches/${matchId}/submissions`)
      .expect(200);
    expect(bobList.body.data.submissions).toHaveLength(0);

    // Alice's GET /submissions returns her own submission without hidden tests or code
    const aliceList = await alice.agent
      .get(`/api/matches/${matchId}/submissions`)
      .expect(200);
    expect(aliceList.body.data.submissions).toHaveLength(1);
    const raw = JSON.stringify(aliceList.body);
    for (const h of problem.testCases.filter((tc) => tc.isHidden)) {
      expect(raw).not.toContain(h.id);
      expect(raw).not.toContain(h.input);
    }
  });

  it('returns 503 JUDGE_QUEUE_FULL cleanly and marks submission JUDGE_ERROR when queue is saturated', async () => {
    const { alice, matchId } = await createLiveMatch('qfull');
    resetJudgeQueue({ concurrency: 1, maxQueueSize: 1 });

    // Occupy active slot (delay 300ms) and pending slot (1)
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:DELAY:300__ __MOCK:WA__' })
      .expect(202);
    await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' })
      .expect(202);

    const fullRes = await alice.agent
      .post(`/api/matches/${matchId}/submit`)
      .send({ language: 'PYTHON3', code: '# __MOCK:WA__' });
    expect(fullRes.status).toBe(503);
    expect(fullRes.body.error.code).toBe('JUDGE_QUEUE_FULL');

    await getJudgeQueue().waitForIdle();
    const errored = await prisma.submission.findFirst({
      where: { matchId, sequenceNumber: 3 },
    });
    expect(errored?.verdict).toBe('JUDGE_ERROR');
  });
});
