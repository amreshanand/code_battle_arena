import type {
  EndReason,
  MatchStatus,
  RoomPlayerDTO,
  RoomStateDTO,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import { getSocketServer, matchRoomName } from './presence.js';
import { getUserSocketIds } from './socketSessions.js';

export function emitRoomExpired(
  matchId: string,
  status: MatchStatus = 'EXPIRED',
  endReason: EndReason = 'ROOM_EXPIRED',
): void {
  getSocketServer()
    ?.to(matchRoomName(matchId))
    .emit('room:expired', { matchId, status, endReason });
}

export function emitMatchCountdown(state: RoomStateDTO): void {
  if (!state.countdownEndsAt) return;
  getSocketServer()
    ?.to(matchRoomName(state.id))
    .emit('match:countdown', {
      matchId: state.id,
      countdownEndsAt: state.countdownEndsAt,
      serverNow: state.serverNow,
      state,
    });
}

export function emitMatchStart(state: RoomStateDTO): void {
  if (!state.startedAt || !state.endsAt || !state.problemId) return;
  getSocketServer()
    ?.to(matchRoomName(state.id))
    .emit('match:start', {
      matchId: state.id,
      startedAt: state.startedAt,
      endsAt: state.endsAt,
      problemId: state.problemId,
      serverNow: state.serverNow,
      state,
    });
}

export function emitMatchTimer(payload: {
  matchId: string;
  startedAt: Date;
  endsAt: Date;
  now?: Date;
}): void {
  const now = payload.now ?? new Date();
  const remainingMs = Math.max(0, payload.endsAt.getTime() - now.getTime());
  getSocketServer()
    ?.to(matchRoomName(payload.matchId))
    .emit('match:timer', {
      matchId: payload.matchId,
      startedAt: payload.startedAt.toISOString(),
      endsAt: payload.endsAt.toISOString(),
      remainingMs,
      serverNow: now.toISOString(),
    });
}

export function emitMatchProgress(payload: {
  matchId: string;
  userId: string;
  bestPassed: number;
  bestTotal: number;
}): void {
  getSocketServer()
    ?.to(matchRoomName(payload.matchId))
    .emit('match:progress', payload);
}

export function emitMatchEnd(state: RoomStateDTO): void {
  if (!state.endReason || !state.finishedAt) return;
  const players: RoomPlayerDTO[] = state.players;
  getSocketServer()
    ?.to(matchRoomName(state.id))
    .emit('match:end', {
      matchId: state.id,
      status: state.status,
      endReason: state.endReason,
      winnerId: state.winnerId,
      finishedAt: state.finishedAt,
      players,
      state,
    });
}

export function emitSubmissionQueuedToUser(
  userId: string,
  matchId: string,
  submission: SubmissionSummaryDTO,
): void {
  const io = getSocketServer();
  if (!io) return;
  for (const socketId of getUserSocketIds(userId)) {
    io.to(socketId).emit('submission:queued', { matchId, submission });
  }
}

export function emitSubmissionResultToUser(
  userId: string,
  matchId: string,
  submission: SubmissionSummaryDTO,
): void {
  const io = getSocketServer();
  if (!io) return;
  for (const socketId of getUserSocketIds(userId)) {
    io.to(socketId).emit('submission:result', { matchId, submission });
  }
}
