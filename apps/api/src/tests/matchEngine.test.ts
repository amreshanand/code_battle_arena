import http from 'node:http';
import type {
  ClientToServerEvents,
  RoomStateDTO,
  ServerToClientEvents,
  SocketAck,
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
  broadcastLiveTimers,
  computeRemainingMs,
  finalizeDisconnectForfeitIfDue,
  finalizeExpiredMatchIfDue,
  reconcileMatches,
  startMatchIfCountdownElapsed,
} from '../services/match-engine/matchEngine.js';
import { presenceRegistry } from '../sockets/presence.js';
import { attachSocketServer } from '../sockets/socketServer.js';

const app = createApp();

function extractCookies(setCookie: string[] | string | undefined): string {
  if (!setCookie) return '';
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((c) => c.split(';')[0]).join('; ');
}

describe('Phase 3 M2 — Match Engine & Real-Time Synchronization', () => {
  let httpServer: http.Server;
  let serverUrl: string;
  let stopSweep: () => void;
  let waitForSocketTasks: () => Promise<void>;
  const clients: Array<Socket<ServerToClientEvents, ClientToServerEvents>> = [];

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
      throw new Error('Failed to bind M2 test server');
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

  async function connectSocket(
    cookieHeader: string,
  ): Promise<Socket<ServerToClientEvents, ClientToServerEvents>> {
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

  function subscribe(
    socket: Socket<ServerToClientEvents, ClientToServerEvents>,
    matchId: string,
  ): Promise<SocketAck<RoomStateDTO>> {
    return new Promise((resolve) => {
      socket.emit('room:subscribe', { matchId }, (ack) => resolve(ack));
    });
  }

  async function createCountdownMatch(prefix = 'm2') {
    const alice = await signup(`${prefix}_alice`, `${prefix}_alice@example.com`);
    const bob = await signup(`${prefix}_bob`, `${prefix}_bob@example.com`);

    const room = (await alice.agent.post('/api/matches').expect(201)).body.data
      .room as RoomStateDTO;
    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);
    await alice.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    const readyRes = await bob.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);

    return {
      alice,
      bob,
      match: readyRes.body.data.room as RoomStateDTO,
    };
  }

  it('transitions COUNTDOWN -> LIVE exactly once even under concurrent workers and emits match:start once', async () => {
    const { alice, bob, match } = await createCountdownMatch();
    const sA = await connectSocket(alice.cookieHeader);
    const sB = await connectSocket(bob.cookieHeader);
    await subscribe(sA, match.id);
    await subscribe(sB, match.id);

    const startsA: unknown[] = [];
    sA.on('match:start', (payload) => startsA.push(payload));

    const pastCountdown = new Date(Date.now() - 200);
    await prisma.match.update({
      where: { id: match.id },
      data: { countdownEndsAt: pastCountdown },
    });

    const [r1, r2] = await Promise.all([
      startMatchIfCountdownElapsed(match.id, new Date(pastCountdown.getTime() + 10)),
      startMatchIfCountdownElapsed(match.id, new Date(pastCountdown.getTime() + 10)),
    ]);

    const transitionedCount = [r1.transitioned, r2.transitioned].filter(
      Boolean,
    ).length;
    expect(transitionedCount).toBe(1);

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: match.id },
    });
    expect(dbMatch.status).toBe('LIVE');
    expect(dbMatch.problemId).toBe(match.problemId);
    expect(dbMatch.startedAt?.toISOString()).toBe(pastCountdown.toISOString());
    expect(dbMatch.endsAt?.getTime()).toBe(
      pastCountdown.getTime() + env.MATCH_DURATION_MINUTES * 60_000,
    );

    // Calling again is a strict no-op.
    const r3 = await startMatchIfCountdownElapsed(match.id, new Date());
    expect(r3.transitioned).toBe(false);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(startsA).toHaveLength(1);
  });

  it('computes timer remainingMs accurately and broadcasts match:timer', async () => {
    const { alice, match } = await createCountdownMatch();
    const sA = await connectSocket(alice.cookieHeader);
    await subscribe(sA, match.id);

    const startedAt = new Date(Date.now() - 60_000);
    const endsAt = new Date(startedAt.getTime() + 15 * 60_000);
    await prisma.match.update({
      where: { id: match.id },
      data: { status: 'LIVE', startedAt, endsAt },
    });

    const now = new Date(startedAt.getTime() + 120_000);
    expect(computeRemainingMs(endsAt, now)).toBe(13 * 60_000);
    expect(computeRemainingMs(endsAt, new Date(endsAt.getTime() + 5000))).toBe(0);

    const timerEvent = new Promise<{
      matchId: string;
      remainingMs: number;
      endsAt: string;
    }>((resolve) => {
      sA.once('match:timer', resolve);
    });

    await broadcastLiveTimers(now);
    const received = await timerEvent;
    expect(received.matchId).toBe(match.id);
    expect(received.remainingMs).toBe(13 * 60_000);
    expect(received.endsAt).toBe(endsAt.toISOString());
  });

  it('finalizes expired LIVE matches once (TIMEOUT_PROGRESS and TIMEOUT_DRAW)', async () => {
    const { alice, bob, match } = await createCountdownMatch();
    const sA = await connectSocket(alice.cookieHeader);
    await subscribe(sA, match.id);

    const endEvents: Array<{ winnerId: string | null; endReason: string }> = [];
    sA.on('match:end', (payload) => endEvents.push(payload));

    const endsAt = new Date(Date.now() - 1000);
    await prisma.match.update({
      where: { id: match.id },
      data: {
        status: 'LIVE',
        startedAt: new Date(endsAt.getTime() - 15 * 60_000),
        endsAt,
      },
    });
    await prisma.matchPlayer.update({
      where: { matchId_userId: { matchId: match.id, userId: alice.user.id } },
      data: { bestPassed: 5, bestTotal: 7 },
    });
    await prisma.matchPlayer.update({
      where: { matchId_userId: { matchId: match.id, userId: bob.user.id } },
      data: { bestPassed: 2, bestTotal: 7 },
    });

    const [f1, f2] = await Promise.all([
      finalizeExpiredMatchIfDue(match.id, new Date()),
      finalizeExpiredMatchIfDue(match.id, new Date()),
    ]);
    expect([f1.transitioned, f2.transitioned].filter(Boolean)).toHaveLength(1);

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: match.id },
    });
    expect(dbMatch.status).toBe('FINISHED');
    expect(dbMatch.winnerId).toBe(alice.user.id);
    expect(dbMatch.endReason).toBe('TIMEOUT_PROGRESS');

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(endEvents).toHaveLength(1);

    // Draw case when bestPassed is equal
    const second = await createCountdownMatch('m2d');
    await prisma.match.update({
      where: { id: second.match.id },
      data: {
        status: 'LIVE',
        startedAt: new Date(endsAt.getTime() - 15 * 60_000),
        endsAt,
      },
    });
    const drawRes = await finalizeExpiredMatchIfDue(second.match.id, new Date());
    expect(drawRes.transitioned).toBe(true);
    expect(drawRes.state?.winnerId).toBeNull();
    expect(drawRes.state?.endReason).toBe('TIMEOUT_DRAW');
  });

  it('restores authoritative state on reconnect and rejects unauthorized subscribers', async () => {
    const { alice, match } = await createCountdownMatch();
    const outsider = await signup('m2_outsider', 'm2_out@example.com');

    const startedAt = new Date(Date.now() - 30_000);
    const endsAt = new Date(startedAt.getTime() + 15 * 60_000);
    await prisma.match.update({
      where: { id: match.id },
      data: { status: 'LIVE', startedAt, endsAt },
    });

    const outSocket = await connectSocket(outsider.cookieHeader);
    const denied = await subscribe(outSocket, match.id);
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error.code).toBe('NOT_ROOM_MEMBER');
    }

    const sA = await connectSocket(alice.cookieHeader);
    const reconnectAck = await new Promise<SocketAck<RoomStateDTO>>(
      (resolve) => {
        sA.emit('match:reconnect', { matchId: match.id }, (ack) =>
          resolve(ack),
        );
      },
    );
    expect(reconnectAck.ok).toBe(true);
    if (reconnectAck.ok) {
      expect(reconnectAck.data.status).toBe('LIVE');
      expect(reconnectAck.data.startedAt).toBe(startedAt.toISOString());
      expect(reconnectAck.data.endsAt).toBe(endsAt.toISOString());
      expect(reconnectAck.data.problemId).toBe(match.problemId);
    }
  });

  it('tracks LIVE disconnects without corrupting presence and forfeits only after grace window', async () => {
    const { alice, bob, match } = await createCountdownMatch();
    const startedAt = new Date(Date.now() - 10_000);
    const endsAt = new Date(startedAt.getTime() + 15 * 60_000);
    await prisma.match.update({
      where: { id: match.id },
      data: { status: 'LIVE', startedAt, endsAt },
    });

    const sA = await connectSocket(alice.cookieHeader);
    const sB = await connectSocket(bob.cookieHeader);
    await subscribe(sA, match.id);
    await subscribe(sB, match.id);

    // Bob disconnects -> wait for server to broadcast DISCONNECTED to Alice
    const bobDisconnected = new Promise<void>((resolve) => {
      sA.on('room:presence', (payload) => {
        if (
          payload.userId === bob.user.id &&
          payload.connectionStatus === 'DISCONNECTED'
        ) {
          resolve();
        }
      });
    });
    sB.disconnect();
    await bobDisconnected;
    await waitForSocketTasks();

    const first = await prisma.matchPlayer.findUniqueOrThrow({
      where: { matchId_userId: { matchId: match.id, userId: bob.user.id } },
    });
    expect(first.connectionStatus).toBe('DISCONNECTED');
    expect(first.disconnectedAt).not.toBeNull();

    // Before grace window expires: no forfeit
    const early = await finalizeDisconnectForfeitIfDue(match.id, new Date());
    expect(early.transitioned).toBe(false);

    // After grace window expires: Alice wins by DISCONNECT_FORFEIT
    const afterGrace = new Date(
      first.disconnectedAt!.getTime() +
        env.MATCH_DISCONNECT_GRACE_SECONDS * 1000 +
        100,
    );
    const late = await finalizeDisconnectForfeitIfDue(match.id, afterGrace);
    expect(late.transitioned).toBe(true);
    expect(late.state?.winnerId).toBe(alice.user.id);
    expect(late.state?.endReason).toBe('DISCONNECT_FORFEIT');
  });

  it('recovers overdue COUNTDOWN and LIVE matches on server restart reconciliation', async () => {
    const { match } = await createCountdownMatch();
    const overdueCountdown = new Date(Date.now() - 20 * 60_000);
    await prisma.match.update({
      where: { id: match.id },
      data: { countdownEndsAt: overdueCountdown },
    });

    const report = await reconcileMatches(new Date());
    expect(report.started).toBe(1);
    expect(report.timedOut).toBe(1);

    const dbMatch = await prisma.match.findUniqueOrThrow({
      where: { id: match.id },
    });
    expect(dbMatch.status).toBe('FINISHED');
    expect(dbMatch.startedAt?.toISOString()).toBe(overdueCountdown.toISOString());
    expect(dbMatch.endReason).toBe('TIMEOUT_DRAW');
  });
});
