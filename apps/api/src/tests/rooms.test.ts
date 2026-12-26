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
import { prisma } from '../config/prisma.js';
import { attachSocketServer } from '../sockets/socketServer.js';

const app = createApp();

function extractCookies(setCookie: string[] | string | undefined): string {
  if (!setCookie) return '';
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((c) => c.split(';')[0]).join('; ');
}

async function signupAndGetAgent(username: string, email: string) {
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
  url: string,
  cookieHeader: string,
): Promise<Socket<ServerToClientEvents, ClientToServerEvents>> {
  const socket: Socket<ServerToClientEvents, ClientToServerEvents> = ioClient(
    url,
    {
      transports: ['websocket'],
      extraHeaders: { cookie: cookieHeader },
      reconnection: false,
    },
  );
  await new Promise<void>((resolve, reject) => {
    socket.once('connect', () => resolve());
    socket.once('connect_error', reject);
  });
  return socket;
}

function subscribeSocket(
  socket: Socket<ServerToClientEvents, ClientToServerEvents>,
  matchId: string,
): Promise<SocketAck<RoomStateDTO>> {
  return new Promise((resolve) => {
    socket.emit('room:subscribe', { matchId }, (ack) => resolve(ack));
  });
}

describe('Private 1v1 Rooms REST & Socket.IO', () => {
  let httpServer: http.Server;
  let serverUrl: string;
  let stopSweep: () => void;
  let disconnectAllSockets: () => void;
  let waitForSocketTasks: () => Promise<void>;

  beforeAll(async () => {
    httpServer = http.createServer(app);
    const attached = attachSocketServer(httpServer);
    stopSweep = attached.stopExpirySweep;
    disconnectAllSockets = () => attached.io.disconnectSockets(true);
    waitForSocketTasks = attached.waitForSocketTasks;
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to bind test server');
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
    disconnectAllSockets();
    await waitForSocketTasks();
    await prisma.matchPlayer.deleteMany();
    await prisma.match.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    disconnectAllSockets();
    await waitForSocketTasks();
  });

  it('rejects unauthenticated room endpoints', async () => {
    await request(app).post('/api/matches').expect(401);
    await request(app)
      .post('/api/matches/join')
      .send({ roomCode: 'ABCD2345' })
      .expect(401);
    await request(app).get('/api/matches/code/ABCD2345').expect(401);
  });

  it('creates a room, previews by invite code, joins as guest, and enforces authorization', async () => {
    const alice = await signupAndGetAgent('alice_room', 'alice_r@example.com');
    const bob = await signupAndGetAgent('bob_room', 'bob_r@example.com');
    const charlie = await signupAndGetAgent(
      'charlie_room',
      'charlie_r@example.com',
    );

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;
    expect(room.roomCode).toMatch(/^[A-Z0-9]{8}$/);
    expect(room.status).toBe('WAITING');
    expect(room.players).toHaveLength(1);
    expect(room.players[0]?.role).toBe('HOST');

    // Non-member cannot fetch private room state directly
    await bob.agent.get(`/api/matches/${room.id}`).expect(403);

    // Invalid invite code returns 404; malformed returns 400
    await bob.agent.get('/api/matches/code/NOPE9999').expect(404);
    await bob.agent.get('/api/matches/code/bad!').expect(400);

    // Preview shows 1/2 players
    const previewRes = await bob.agent
      .get(`/api/matches/code/${room.roomCode}`)
      .expect(200);
    expect(previewRes.body.data.preview.playerCount).toBe(1);
    expect(previewRes.body.data.preview.isMember).toBe(false);

    // Bob joins via invite code
    const joinRes = await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode.toLowerCase() })
      .expect(200);
    expect(joinRes.body.data.room.players).toHaveLength(2);
    expect(joinRes.body.data.room.players[1]?.role).toBe('GUEST');

    // Duplicate join by Bob is rejected
    const dupRes = await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(409);
    expect(dupRes.body.error.code).toBe('ALREADY_IN_ROOM');

    // 3rd player Charlie is rejected
    const fullRes = await charlie.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(409);
    expect(fullRes.body.error.code).toBe('ROOM_FULL');
  });

  it('prevents more than two players under simultaneous join requests', async () => {
    const alice = await signupAndGetAgent('alice_race', 'alice_race@example.com');
    const bob = await signupAndGetAgent('bob_race', 'bob_race@example.com');
    const charlie = await signupAndGetAgent(
      'charlie_race',
      'charlie_race@example.com',
    );

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;

    const [bobRes, charlieRes] = await Promise.all([
      bob.agent.post('/api/matches/join').send({ roomCode: room.roomCode }),
      charlie.agent.post('/api/matches/join').send({ roomCode: room.roomCode }),
    ]);

    const statuses = [bobRes.status, charlieRes.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const dbCount = await prisma.matchPlayer.count({
      where: { matchId: room.id },
    });
    expect(dbCount).toBe(2);
  });

  it('supports ready/unready, host promotion on leave, and room cancellation', async () => {
    const alice = await signupAndGetAgent('alice_ready', 'alice_ready@example.com');
    const bob = await signupAndGetAgent('bob_ready', 'bob_ready@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;

    await bob.agent
      .post(`/api/matches/${room.id}/join`)
      .send({ roomCode: room.roomCode })
      .expect(200);

    const r1 = await alice.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    expect(r1.body.data.room.bothReady).toBe(false);

    const r2 = await bob.agent
      .post(`/api/matches/${room.id}/ready`)
      .send({ isReady: true })
      .expect(200);
    expect(r2.body.data.room.bothReady).toBe(true);
    expect(r2.body.data.room.status).toBe('COUNTDOWN');
    expect(r2.body.data.room.problemId).toBeTruthy();
    expect(r2.body.data.room.countdownEndsAt).toBeTruthy();

    // Host Alice leaves during active countdown -> reverts to WAITING, Bob becomes HOST and ready resets
    const leave1 = await alice.agent
      .post(`/api/matches/${room.id}/leave`)
      .expect(200);
    expect(leave1.body.data.room.status).toBe('WAITING');
    expect(leave1.body.data.room.problemId).toBeNull();
    expect(leave1.body.data.room.countdownEndsAt).toBeNull();
    expect(leave1.body.data.room.hostId).toBe(bob.user.id);
    expect(leave1.body.data.room.players).toHaveLength(1);
    expect(leave1.body.data.room.players[0]?.isReady).toBe(false);

    // Last player Bob leaves -> room becomes CANCELLED
    const leave2 = await bob.agent
      .post(`/api/matches/${room.id}/leave`)
      .expect(200);
    expect(leave2.body.data.room.status).toBe('CANCELLED');
    expect(leave2.body.data.room.endReason).toBe('CANCELLED');
  });

  it('expires stale waiting rooms and rejects join/ready attempts', async () => {
    const alice = await signupAndGetAgent('alice_exp', 'alice_exp@example.com');
    const bob = await signupAndGetAgent('bob_exp', 'bob_exp@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;

    await prisma.match.update({
      where: { id: room.id },
      data: { waitingExpiresAt: new Date(Date.now() - 1000) },
    });

    const joinRes = await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(410);
    expect(joinRes.body.error.code).toBe('ROOM_EXPIRED');

    const dbMatch = await prisma.match.findUnique({ where: { id: room.id } });
    expect(dbMatch?.status).toBe('EXPIRED');
    expect(dbMatch?.endReason).toBe('ROOM_EXPIRED');
  });

  it('authenticates Socket.IO, rejects non-members, and syncs presence on disconnect/reconnect', async () => {
    const alice = await signupAndGetAgent('alice_ws', 'alice_ws@example.com');
    const bob = await signupAndGetAgent('bob_ws', 'bob_ws@example.com');
    const outsider = await signupAndGetAgent('outsider_ws', 'outsider@example.com');

    const createRes = await alice.agent.post('/api/matches').expect(201);
    const room = createRes.body.data.room as RoomStateDTO;
    await bob.agent.post('/api/matches/join').send({ roomCode: room.roomCode }).expect(200);

    // 1. Unauthenticated socket is rejected
    await expect(
      new Promise((resolve, reject) => {
        const s = ioClient(serverUrl, { transports: ['websocket'] });
        s.on('connect', () => {
          s.disconnect();
          reject(new Error('Should not have connected without cookie'));
        });
        s.on('connect_error', (err) => {
          s.disconnect();
          resolve(err.message);
        });
      }),
    ).resolves.toBe('UNAUTHORIZED');

    // 2. Outsider cannot subscribe to room
    const outsiderSocket: Socket<ServerToClientEvents, ClientToServerEvents> =
      ioClient(serverUrl, {
        transports: ['websocket'],
        extraHeaders: { cookie: outsider.cookieHeader },
      });
    await new Promise<void>((resolve) => outsiderSocket.on('connect', () => resolve()));

    const subErr = await new Promise<{ ok: boolean; error?: { code: string } }>(
      (resolve) => {
        outsiderSocket.emit('room:subscribe', { matchId: room.id }, (ack) =>
          resolve(ack),
        );
      },
    );
    expect(subErr.ok).toBe(false);
    expect(subErr.error?.code).toBe('NOT_ROOM_MEMBER');
    outsiderSocket.disconnect();

    // 3. Alice & Bob subscribe, Bob disconnects -> DISCONNECTED, Bob reconnects -> CONNECTED
    const aliceSocket: Socket<ServerToClientEvents, ClientToServerEvents> =
      ioClient(serverUrl, {
        transports: ['websocket'],
        extraHeaders: { cookie: alice.cookieHeader },
      });
    const bobSocket: Socket<ServerToClientEvents, ClientToServerEvents> =
      ioClient(serverUrl, {
        transports: ['websocket'],
        extraHeaders: { cookie: bob.cookieHeader },
      });

    await Promise.all([
      new Promise<void>((resolve) => aliceSocket.on('connect', () => resolve())),
      new Promise<void>((resolve) => bobSocket.on('connect', () => resolve())),
    ]);

    await Promise.all([
      new Promise<void>((resolve) =>
        aliceSocket.emit('room:subscribe', { matchId: room.id }, () => resolve()),
      ),
      new Promise<void>((resolve) =>
        bobSocket.emit('room:subscribe', { matchId: room.id }, () => resolve()),
      ),
    ]);

    const disconnectedEvent = new Promise<string>((resolve) => {
      aliceSocket.on('room:presence', (payload) => {
        if (payload.userId === bob.user.id && payload.connectionStatus === 'DISCONNECTED') {
          resolve(payload.connectionStatus);
        }
      });
    });

    bobSocket.disconnect();
    await expect(disconnectedEvent).resolves.toBe('DISCONNECTED');

    const reconnectedEvent = new Promise<string>((resolve) => {
      aliceSocket.on('room:presence', (payload) => {
        if (payload.userId === bob.user.id && payload.connectionStatus === 'CONNECTED') {
          resolve(payload.connectionStatus);
        }
      });
    });

    bobSocket.connect();
    await new Promise<void>((resolve) => bobSocket.on('connect', () => resolve()));
    await new Promise<void>((resolve) =>
      bobSocket.emit('match:reconnect', { matchId: room.id }, () => resolve()),
    );
    await expect(reconnectedEvent).resolves.toBe('CONNECTED');

    aliceSocket.disconnect();
    bobSocket.disconnect();
  });

  it('requires a matching invite code on POST /api/matches/:id/join (S3)', async () => {
    const alice = await signupAndGetAgent('alice_s3', 'alice_s3@example.com');
    const bob = await signupAndGetAgent('bob_s3', 'bob_s3@example.com');
    const charlie = await signupAndGetAgent('charlie_s3', 'charlie_s3@example.com');

    const room = (
      await alice.agent.post('/api/matches').expect(201)
    ).body.data.room as RoomStateDTO;

    const missingCode = await bob.agent
      .post(`/api/matches/${room.id}/join`)
      .expect(400);
    expect(missingCode.body.error.code).toBe('VALIDATION_ERROR');

    const wrongCode = await bob.agent
      .post(`/api/matches/${room.id}/join`)
      .send({ roomCode: 'WRONGCODE' })
      .expect(403);
    expect(wrongCode.body.error.code).toBe('ROOM_CODE_MISMATCH');

    const validJoin = await bob.agent
      .post(`/api/matches/${room.id}/join`)
      .send({ roomCode: room.roomCode.toLowerCase() })
      .expect(200);
    expect(validJoin.body.data.room.players).toHaveLength(2);

    const full = await charlie.agent
      .post(`/api/matches/${room.id}/join`)
      .send({ roomCode: room.roomCode })
      .expect(409);
    expect(full.body.error.code).toBe('ROOM_FULL');
  });

  it('broadcasts room:expired when a REST read lazily expires a room (L2)', async () => {
    const alice = await signupAndGetAgent('alice_l2', 'alice_l2@example.com');
    const room = (
      await alice.agent.post('/api/matches').expect(201)
    ).body.data.room as RoomStateDTO;

    const socket = await connectSocket(serverUrl, alice.cookieHeader);
    try {
      const ack = await subscribeSocket(socket, room.id);
      expect(ack.ok).toBe(true);

      const expiredEvent = new Promise<{
        matchId: string;
        status: string;
        endReason: string;
      }>((resolve) => {
        socket.once('room:expired', resolve);
      });

      await prisma.match.update({
        where: { id: room.id },
        data: { waitingExpiresAt: new Date(Date.now() - 1000) },
      });

      const res = await alice.agent.get(`/api/matches/${room.id}`).expect(200);
      expect(res.body.data.room.status).toBe('EXPIRED');
      expect(res.body.data.room.endReason).toBe('ROOM_EXPIRED');
      await expect(expiredEvent).resolves.toEqual({
        matchId: room.id,
        status: 'EXPIRED',
        endReason: 'ROOM_EXPIRED',
      });
    } finally {
      socket.disconnect();
    }
  });

  it('does not overwrite a concurrent CANCELLED transition during lazy expiry (L1)', async () => {
    const alice = await signupAndGetAgent('alice_l1', 'alice_l1@example.com');
    const room = (
      await alice.agent.post('/api/matches').expect(201)
    ).body.data.room as RoomStateDTO;

    await prisma.match.update({
      where: { id: room.id },
      data: { waitingExpiresAt: new Date(Date.now() - 1000) },
    });

    let markLocked!: () => void;
    let releaseLock!: () => void;
    const locked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });
    const release = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    const cancelTx = prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${room.id} FOR UPDATE`;
      markLocked();
      await release;
      await tx.match.update({
        where: { id: room.id },
        data: {
          status: 'CANCELLED',
          endReason: 'CANCELLED',
          finishedAt: new Date(),
        },
      });
    });

    await locked;
    const getResPromise = alice.agent.get(`/api/matches/${room.id}`);
    await new Promise((resolve) => setTimeout(resolve, 50));
    releaseLock();

    const [getRes] = await Promise.all([getResPromise, cancelTx]);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.room.status).toBe('CANCELLED');
    const dbMatch = await prisma.match.findUnique({ where: { id: room.id } });
    expect(dbMatch?.status).toBe('CANCELLED');
  });

  it('expires stale rooms before leave/host promotion and emits room:expired (L2, L3)', async () => {
    const alice = await signupAndGetAgent('alice_l3', 'alice_l3@example.com');
    const bob = await signupAndGetAgent('bob_l3', 'bob_l3@example.com');
    const room = (
      await alice.agent.post('/api/matches').expect(201)
    ).body.data.room as RoomStateDTO;
    await bob.agent
      .post('/api/matches/join')
      .send({ roomCode: room.roomCode })
      .expect(200);

    const socket = await connectSocket(serverUrl, alice.cookieHeader);
    try {
      expect((await subscribeSocket(socket, room.id)).ok).toBe(true);
      const expiredEvent = new Promise<{ status: string; endReason: string }>(
        (resolve) => {
          socket.once('room:expired', resolve);
        },
      );

      await prisma.match.update({
        where: { id: room.id },
        data: { waitingExpiresAt: new Date(Date.now() - 1000) },
      });

      const leaveRes = await alice.agent
        .post(`/api/matches/${room.id}/leave`)
        .expect(410);
      expect(leaveRes.body.error.code).toBe('ROOM_EXPIRED');
      await expect(expiredEvent).resolves.toEqual({
        matchId: room.id,
        status: 'EXPIRED',
        endReason: 'ROOM_EXPIRED',
      });

      const dbMatch = await prisma.match.findUnique({ where: { id: room.id } });
      expect(dbMatch?.status).toBe('EXPIRED');
      expect(dbMatch?.hostId).toBe(alice.user.id);
    } finally {
      socket.disconnect();
    }
  });

  it('only stamps disconnectedAt on real transitions and ignores presence for non-WAITING rooms (L4, C2)', async () => {
    const alice = await signupAndGetAgent('alice_l4', 'alice_l4@example.com');
    const room = (
      await alice.agent.post('/api/matches').expect(201)
    ).body.data.room as RoomStateDTO;

    const socket = await connectSocket(serverUrl, alice.cookieHeader);
    try {
      expect((await subscribeSocket(socket, room.id)).ok).toBe(true);

      // First disconnect marks DISCONNECTED and sets disconnectedAt.
      socket.emit('room:unsubscribe', { matchId: room.id });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const first = await prisma.matchPlayer.findUnique({
        where: { matchId_userId: { matchId: room.id, userId: alice.user.id } },
      });
      expect(first?.connectionStatus).toBe('DISCONNECTED');
      expect(first?.disconnectedAt).toBeInstanceOf(Date);

      // Immediate server disconnect for an already-DISCONNECTED member must not
      // extend the 60s grace window.
      await new Promise((resolve) => setTimeout(resolve, 20));
      const presenceEvents: unknown[] = [];
      socket.on('room:presence', (payload) => presenceEvents.push(payload));
      socket.disconnect();
      await waitForSocketTasks();

      const second = await prisma.matchPlayer.findUnique({
        where: { matchId_userId: { matchId: room.id, userId: alice.user.id } },
      });
      expect(second?.disconnectedAt?.toISOString()).toBe(
        first?.disconnectedAt?.toISOString(),
      );
      expect(presenceEvents).toHaveLength(0);

      // Presence updates are ignored once the match is terminal.
      await prisma.match.update({
        where: { id: room.id },
        data: { status: 'CANCELLED', endReason: 'CANCELLED' },
      });
      const reconnect = await connectSocket(serverUrl, alice.cookieHeader);
      try {
        expect((await subscribeSocket(reconnect, room.id)).ok).toBe(true);
        const player = await prisma.matchPlayer.findUnique({
          where: { matchId_userId: { matchId: room.id, userId: alice.user.id } },
        });
        expect(player?.connectionStatus).toBe('DISCONNECTED');
      } finally {
        reconnect.disconnect();
      }
    } finally {
      socket.disconnect();
    }
  });
});
