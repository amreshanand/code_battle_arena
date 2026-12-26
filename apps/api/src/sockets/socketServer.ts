import type http from 'node:http';
import {
  socketRoomSubscribeSchema,
  type AuthUserDTO,
  type ClientToServerEvents,
  type RoomStateDTO,
  type ServerToClientEvents,
  type SocketAck,
} from '@code-battle-arena/shared';
import { Server as SocketIOServer } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import {
  getRoomById,
  updatePlayerConnection,
} from '../modules/matches/matches.service.js';
import {
  broadcastLiveTimers,
  reconcileMatches,
  startMatchIfCountdownElapsed,
} from '../services/match-engine/matchEngine.js';
import { AppError } from '../utils/errors.js';
import { ACCESS_COOKIE_NAME, verifyAccessToken } from '../utils/tokens.js';
import {
  matchRoomName,
  presenceRegistry,
  setSocketServer,
  type TypedSocketServer,
} from './presence.js';
import {
  createSocketRateLimiter,
  defaultSocketRateLimitConfig,
  type SocketRateLimitConfig,
} from './socketRateLimit.js';
import {
  clearUserSockets,
  registerUserSocket,
  unregisterUserSocket,
} from './socketSessions.js';

interface SocketData {
  user: AuthUserDTO;
  accessTokenExpMs: number;
}

export interface AttachSocketServerOptions {
  socketRateLimit?: SocketRateLimitConfig;
  /** Injectable clock for deterministic token-expiry tests; defaults to Date.now. */
  now?: () => number;
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const rawValue = part.slice(eqIndex + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

export function attachSocketServer(
  httpServer: http.Server,
  options: AttachSocketServerOptions = {},
): {
  io: TypedSocketServer;
  stopExpirySweep: () => void;
  waitForSocketTasks: () => Promise<void>;
} {
  presenceRegistry.clear();
  clearUserSockets();

  const now = options.now ?? Date.now;
  const consumeRateLimit = createSocketRateLimiter(
    options.socketRateLimit ?? defaultSocketRateLimitConfig(),
  );
  const inFlightTasks = new Set<Promise<void>>();
  const trackTask = (task: Promise<void>): void => {
    const tracked = task.finally(() => {
      inFlightTasks.delete(tracked);
    });
    inFlightTasks.add(tracked);
  };

  const io = new SocketIOServer<
    ClientToServerEvents,
    ServerToClientEvents,
    Record<string, never>,
    SocketData
  >(httpServer, {
    cors: {
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.replace(/\/+$/, '');
        if (env.allowedOrigins.includes(normalized)) {
          callback(null, true);
          return;
        }
        callback(new Error('Origin not allowed by CORS'));
      },
      credentials: true,
    },
  });

  setSocketServer(io);

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie);
      const accessToken = cookies[ACCESS_COOKIE_NAME];
      if (!accessToken) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      const payload = verifyAccessToken(accessToken);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          username: true,
          email: true,
          createdAt: true,
          updatedAt: true,
        },
      });

      if (!user) {
        next(new Error('UNAUTHORIZED'));
        return;
      }

      socket.data.user = {
        id: user.id,
        username: user.username,
        email: user.email,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
      };
      socket.data.accessTokenExpMs = (payload.exp ?? 0) * 1000;

      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    registerUserSocket(user.id, socket.id);

    // Reject incoming events once the handshake access token has expired.
    // The cookie cannot change after handshake, so the verified exp claim is
    // authoritative for this socket's lifetime.
    socket.use((_packet, next) => {
      if (socket.data.accessTokenExpMs <= now()) {
        socket.emit('match:error', {
          code: 'UNAUTHORIZED',
          message: 'Session expired. Please sign in again.',
        });
        socket.disconnect(true);
        next(new Error('UNAUTHORIZED'));
        return;
      }
      next();
    });

    const checkRateLimit = (
      ack?: (res: SocketAck<RoomStateDTO>) => void,
    ): boolean => {
      const result = consumeRateLimit(user.id);
      if (result.allowed) return true;
      const error = {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many real-time requests. Please try again shortly.',
      };
      ack?.({ ok: false, error });
      socket.emit('match:error', error);
      return false;
    };

    const handleSubscribe = async (
      rawPayload: unknown,
      ack?: (res: SocketAck<RoomStateDTO>) => void,
    ) => {
      if (!checkRateLimit(ack)) return;

      const parsed = socketRoomSubscribeSchema.safeParse(rawPayload);
      if (!parsed.success) {
        const error = {
          code: 'VALIDATION_ERROR',
          message: 'Invalid room subscription payload',
        };
        ack?.({ ok: false, error });
        socket.emit('match:error', error);
        return;
      }

      const { matchId } = parsed.data;

      try {
        // Verify membership (and lazy expiry) before joining Socket.IO room
        let state = await getRoomById(matchId, user.id);

        if (
          state.status === 'COUNTDOWN' &&
          state.countdownEndsAt &&
          new Date(state.countdownEndsAt).getTime() <= now()
        ) {
          const started = await startMatchIfCountdownElapsed(
            matchId,
            new Date(now()),
          );
          if (started.state) {
            state = started.state;
          }
        }

        await socket.join(matchRoomName(matchId));
        presenceRegistry.addSocket(matchId, user.id, socket.id);

        const presenceUpdate = await updatePlayerConnection(
          matchId,
          user.id,
          'CONNECTED',
        );
        if (presenceUpdate.state) {
          state = presenceUpdate.state;
        }

        if (presenceUpdate.changed && presenceUpdate.state) {
          socket.to(matchRoomName(matchId)).emit('room:presence', {
            matchId,
            userId: user.id,
            connectionStatus: 'CONNECTED',
            disconnectedAt: null,
            state: presenceUpdate.state,
          });
        }

        socket.emit('room:state', state);
        ack?.({ ok: true, data: state });
      } catch (err) {
        const error =
          err instanceof AppError
            ? { code: err.code, message: err.message }
            : {
                code: 'INTERNAL_SERVER_ERROR',
                message: 'Failed to join room channel',
              };
        ack?.({ ok: false, error });
        socket.emit('match:error', error);
      }
    };

    socket.on('room:subscribe', handleSubscribe);
    socket.on('match:reconnect', handleSubscribe);

    socket.on('room:unsubscribe', async (rawPayload: unknown) => {
      if (!checkRateLimit()) return;
      const parsed = socketRoomSubscribeSchema.safeParse(rawPayload);
      if (!parsed.success) return;
      const { matchId } = parsed.data;
      await socket.leave(matchRoomName(matchId));
      const remaining = presenceRegistry.removeSocketFromMatch(
        matchId,
        user.id,
        socket.id,
      );
      if (remaining === 0) {
        const presenceUpdate = await updatePlayerConnection(
          matchId,
          user.id,
          'DISCONNECTED',
        );
        if (presenceUpdate.changed && presenceUpdate.state) {
          io.to(matchRoomName(matchId)).emit('room:presence', {
            matchId,
            userId: user.id,
            connectionStatus: 'DISCONNECTED',
            disconnectedAt: presenceUpdate.disconnectedAt,
            state: presenceUpdate.state,
          });
        }
      }
    });

    socket.on('disconnect', () => {
      unregisterUserSocket(user.id, socket.id);
      const memberships = presenceRegistry.removeAllForSocket(socket.id);
      for (const { matchId, userId, remainingCount } of memberships) {
        if (remainingCount > 0) continue;
        trackTask(
          (async () => {
            try {
              const presenceUpdate = await updatePlayerConnection(
                matchId,
                userId,
                'DISCONNECTED',
              );
              if (presenceUpdate.changed && presenceUpdate.state) {
                io.to(matchRoomName(matchId)).emit('room:presence', {
                  matchId,
                  userId,
                  connectionStatus: 'DISCONNECTED',
                  disconnectedAt: presenceUpdate.disconnectedAt,
                  state: presenceUpdate.state,
                });
              }
            } catch (err) {
              logger.error(
                { err, matchId, userId },
                'Error updating disconnect presence',
              );
            }
          })(),
        );
      }
    });
  });

  let isSweeping = false;
  let lastTimerBroadcastMs = 0;

  // 1s lifecycle tick ensures countdown completion and match expiration run
  // promptly without spawning per-match in-memory timeouts that drift on restart.
  const lifecycleTimer = setInterval(async () => {
    if (isSweeping) return;
    isSweeping = true;
    try {
      const currentTimeMs = now();
      const currentTime = new Date(currentTimeMs);

      await reconcileMatches(currentTime);

      if (
        currentTimeMs - lastTimerBroadcastMs >=
        env.MATCH_TIMER_HEARTBEAT_SECONDS * 1000
      ) {
        await broadcastLiveTimers(currentTime);
        lastTimerBroadcastMs = currentTimeMs;
      }
    } catch (err) {
      logger.error({ err }, 'Match lifecycle tick failed');
    } finally {
      isSweeping = false;
    }
  }, 1000);
  lifecycleTimer.unref();

  const sweepTimer = setInterval(() => {
    try {
      const currentTime = now();
      for (const socket of io.sockets.sockets.values()) {
        if (socket.data.accessTokenExpMs <= currentTime) {
          socket.emit('match:error', {
            code: 'UNAUTHORIZED',
            message: 'Session expired. Please sign in again.',
          });
          socket.disconnect(true);
        }
      }
    } catch (err) {
      logger.error({ err }, 'Socket auth sweep failed');
    }
  }, 30_000);
  sweepTimer.unref();

  return {
    io,
    stopExpirySweep: () => {
      clearInterval(lifecycleTimer);
      clearInterval(sweepTimer);
    },
    waitForSocketTasks: async () => {
      while (inFlightTasks.size > 0) {
        await Promise.allSettled([...inFlightTasks]);
      }
    },
  };
}
