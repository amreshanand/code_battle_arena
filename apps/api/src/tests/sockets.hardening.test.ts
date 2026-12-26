import http from 'node:http';
import type {
  ClientToServerEvents,
  RoomStateDTO,
  ServerToClientEvents,
  SocketAck,
  SocketErrorPayload,
} from '@code-battle-arena/shared';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { presenceRegistry } from '../sockets/presence.js';
import { attachSocketServer } from '../sockets/socketServer.js';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../utils/tokens.js';

const app = createApp();

function extractCookies(setCookie: string[] | string | undefined): string {
  if (!setCookie) return '';
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((c) => c.split(';')[0]).join('; ');
}

function cookieMap(cookieHeader: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name) result[name] = rest.join('=');
  }
  return result;
}

describe('Socket.IO authentication, rate limiting & presence hardening', () => {
  let httpServer: http.Server;
  let serverUrl: string;
  let stopSweep: () => void;
  let waitForSocketTasks: () => Promise<void>;
  let clockOffsetMs = 0;
  const clients: Array<Socket<ServerToClientEvents, ClientToServerEvents>> = [];

  beforeAll(async () => {
    httpServer = http.createServer(app);
    const attached = attachSocketServer(httpServer, {
      socketRateLimit: { windowMs: 60_000, max: 3 },
      now: () => Date.now() + clockOffsetMs,
    });
    stopSweep = attached.stopExpirySweep;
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
    clockOffsetMs = 0;
    for (const client of clients.splice(0)) {
      client.removeAllListeners();
      client.disconnect();
    }
    await waitForSocketTasks();
  });

  async function connect(
    cookieHeader?: string,
  ): Promise<Socket<ServerToClientEvents, ClientToServerEvents>> {
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = ioClient(
      serverUrl,
      {
        transports: ['websocket'],
        reconnection: false,
        ...(cookieHeader ? { extraHeaders: { cookie: cookieHeader } } : {}),
      },
    );
    clients.push(socket);
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', reject);
    });
    return socket;
  }

  async function signup(username: string, email: string) {
    const res = await request(app)
      .post('/api/auth/signup')
      .send({ username, email, password: 'Password123' })
      .expect(201);
    return {
      user: res.body.data.user as { id: string; username: string },
      cookieHeader: extractCookies(res.headers['set-cookie']),
    };
  }

  function subscribe(
    socket: Socket<ServerToClientEvents, ClientToServerEvents>,
    matchId: string,
  ): Promise<SocketAck<RoomStateDTO>> {
    return new Promise((resolve) => {
      socket.emit('room:subscribe', { matchId }, (ack) => resolve(ack));
    });
  }

  it('rejects an expired access token at socket handshake (S1)', async () => {
    const user = await signup('expired_ws', 'expired_ws@example.com');
    const expiredToken = jwt.sign(
      { sub: user.user.id, typ: 'access' },
      env.JWT_ACCESS_SECRET,
      {
        expiresIn: -10,
        algorithm: 'HS256',
        issuer: 'code-battle-arena-api',
        audience: 'code-battle-arena-web',
      },
    );
    const socket: Socket<ServerToClientEvents, ClientToServerEvents> = ioClient(
      serverUrl,
      {
        transports: ['websocket'],
        reconnection: false,
        extraHeaders: { cookie: `${ACCESS_COOKIE_NAME}=${expiredToken}` },
      },
    );
    clients.push(socket);
    await expect(
      new Promise<void>((resolve, reject) => {
        socket.once('connect', () => reject(new Error('Unexpected connect')));
        socket.once('connect_error', (err) => {
          expect(err.message).toBe('UNAUTHORIZED');
          resolve();
        });
      }),
    ).resolves.toBeUndefined();
  });

  it('disconnects live sockets on REST logout (S1)', async () => {
    const user = await signup('logout_ws', 'logout_ws@example.com');
    const socket = await connect(user.cookieHeader);

    const revoked = new Promise<SocketErrorPayload>((resolve) => {
      socket.once('match:error', resolve);
    });
    const disconnected = new Promise<void>((resolve) => {
      socket.once('disconnect', () => resolve());
    });

    const cookies = cookieMap(user.cookieHeader);
    await request(app)
      .post('/api/auth/logout')
      .set('Cookie', [
        `${ACCESS_COOKIE_NAME}=${cookies[ACCESS_COOKIE_NAME]}`,
        `${REFRESH_COOKIE_NAME}=${cookies[REFRESH_COOKIE_NAME]}`,
      ])
      .expect(200);

    await expect(revoked).resolves.toMatchObject({ code: 'SESSION_REVOKED' });
    await expect(disconnected).resolves.toBeUndefined();
    expect(socket.connected).toBe(false);
  });

  it('disconnects a socket whose access token expires while connected (S1)', async () => {
    const user = await signup('ttl_ws', 'ttl_ws@example.com');
    const socket = await connect(user.cookieHeader);

    const revoked = new Promise<SocketErrorPayload>((resolve) => {
      socket.once('match:error', resolve);
    });
    const disconnected = new Promise<void>((resolve) => {
      socket.once('disconnect', () => resolve());
    });

    clockOffsetMs = (env.JWT_ACCESS_TTL_SECONDS + 60) * 1000;
    socket.emit('room:unsubscribe', { matchId: 'cm_any_room' });

    await expect(revoked).resolves.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(disconnected).resolves.toBeUndefined();
  });

  it('rate-limits Socket.IO control events and validates payloads (S2)', async () => {
    const alice = await signup('limit_ws', 'limit_ws@example.com');
    const room = (
      await request(app)
        .post('/api/matches')
        .set('Cookie', [alice.cookieHeader])
        .expect(201)
    ).body.data.room as RoomStateDTO;

    const socket = await connect(alice.cookieHeader);
    expect((await subscribe(socket, room.id)).ok).toBe(true);
    expect((await subscribe(socket, room.id)).ok).toBe(true);
    expect((await subscribe(socket, room.id)).ok).toBe(true);

    const errorEvent = new Promise<SocketErrorPayload>((resolve) => {
      socket.once('match:error', resolve);
    });
    const limited = await subscribe(socket, room.id);
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.error.code).toBe('RATE_LIMIT_EXCEEDED');
    }
    await expect(errorEvent).resolves.toMatchObject({
      code: 'RATE_LIMIT_EXCEEDED',
    });

    // Separate user bucket: malformed subscribe payload is rejected via ack.
    const bob = await signup('payload_ws', 'payload_ws@example.com');
    const bobSocket = await connect(bob.cookieHeader);
    const invalid = await new Promise<SocketAck<RoomStateDTO>>((resolve) => {
      bobSocket.emit(
        'room:subscribe',
        { matchId: 'x'.repeat(100) },
        (ack) => resolve(ack),
      );
    });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('preserves multi-tab presence and handles IDs with colons safely (C3)', async () => {
    const alice = await signup('tabs_ws', 'tabs_ws@example.com');
    const room = (
      await request(app)
        .post('/api/matches')
        .set('Cookie', [alice.cookieHeader])
        .expect(201)
    ).body.data.room as RoomStateDTO;

    const first = await connect(alice.cookieHeader);
    const second = await connect(alice.cookieHeader);
    expect((await subscribe(first, room.id)).ok).toBe(true);
    expect((await subscribe(second, room.id)).ok).toBe(true);

    const firstId = first.id;
    const secondId = second.id;
    expect(firstId).toBeDefined();
    expect(secondId).toBeDefined();
    if (!firstId || !secondId) {
      throw new Error('Connected sockets are missing IDs');
    }

    presenceRegistry.addSocket('match:with:colons', alice.user.id, firstId);
    presenceRegistry.addSocket('match:with:colons', alice.user.id, secondId);

    expect(
      presenceRegistry.removeAllForSocket(firstId).find(
        (entry) => entry.matchId === 'match:with:colons',
      ),
    ).toMatchObject({ matchId: 'match:with:colons', userId: alice.user.id, remainingCount: 1 });

    first.disconnect();
    second.disconnect();
    await waitForSocketTasks();
  });
});
