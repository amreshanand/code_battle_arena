import type {
  EndReason,
  MatchStatus,
  RoomPlayerDTO,
  RoomStateDTO,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import {
  evaluateMatchWinner,
  recoverStalledSubmissions,
} from '../judge/judge.service.js';
import { expireStaleWaitingRooms } from '../../modules/matches/matches.service.js';
import {
  emitMatchEnd,
  emitMatchStart,
  emitMatchTimer,
  emitRoomExpired,
} from '../../sockets/emitters.js';

const MAX_PLAYERS = 2;

const MATCH_INCLUDE = {
  host: { select: { id: true, username: true } },
  players: {
    include: { user: { select: { id: true, username: true } } },
    orderBy: { joinedAt: 'asc' as const },
  },
};

type MatchWithPlayers = Prisma.MatchGetPayload<{
  include: typeof MATCH_INCLUDE;
}>;

type LockedLifecycleRow = {
  id: string;
  status: MatchStatus;
  problemId: string | null;
  countdownEndsAt: Date | null;
  startedAt: Date | null;
  endsAt: Date | null;
};

function toMatchStateDTO(match: MatchWithPlayers, now = new Date()): RoomStateDTO {
  const players: RoomPlayerDTO[] = match.players.map((p) => ({
    userId: p.userId,
    username: p.user.username,
    role: p.userId === match.hostId ? 'HOST' : 'GUEST',
    isReady: p.isReady,
    bestPassed: p.bestPassed,
    bestTotal: p.bestTotal,
    connectionStatus: p.connectionStatus,
    disconnectedAt: p.disconnectedAt ? p.disconnectedAt.toISOString() : null,
    joinedAt: p.joinedAt.toISOString(),
  }));

  const bothReady =
    players.length === MAX_PLAYERS && players.every((p) => p.isReady);

  return {
    id: match.id,
    roomCode: match.roomCode,
    status: match.status,
    endReason: match.endReason,
    hostId: match.hostId,
    problemId: match.problemId,
    waitingExpiresAt: match.waitingExpiresAt.toISOString(),
    countdownEndsAt: match.countdownEndsAt
      ? match.countdownEndsAt.toISOString()
      : null,
    startedAt: match.startedAt ? match.startedAt.toISOString() : null,
    endsAt: match.endsAt ? match.endsAt.toISOString() : null,
    finishedAt: match.finishedAt ? match.finishedAt.toISOString() : null,
    winnerId: match.winnerId,
    createdAt: match.createdAt.toISOString(),
    serverNow: now.toISOString(),
    maxPlayers: MAX_PLAYERS,
    bothReady,
    players,
  };
}

function decideTimeoutOutcome(
  players: Array<{ userId: string; bestPassed: number }>,
): { winnerId: string | null; endReason: EndReason } {
  if (players.length !== MAX_PLAYERS) {
    return { winnerId: null, endReason: 'TIMEOUT_DRAW' };
  }
  const [first, second] = players;
  if (!first || !second) {
    return { winnerId: null, endReason: 'TIMEOUT_DRAW' };
  }
  if (first.bestPassed > second.bestPassed) {
    return { winnerId: first.userId, endReason: 'TIMEOUT_PROGRESS' };
  }
  if (second.bestPassed > first.bestPassed) {
    return { winnerId: second.userId, endReason: 'TIMEOUT_PROGRESS' };
  }
  return { winnerId: null, endReason: 'TIMEOUT_DRAW' };
}

export function computeRemainingMs(endsAt: Date | null, now = new Date()): number {
  if (!endsAt) return 0;
  return Math.max(0, endsAt.getTime() - now.getTime());
}

/**
 * Atomically transitions COUNTDOWN -> LIVE once countdownEndsAt <= now.
 * Uses FOR UPDATE row locking + conditional status check so concurrent workers
 * can never start the same match twice or emit duplicate match:start events.
 */
export async function startMatchIfCountdownElapsed(
  matchId: string,
  now = new Date(),
): Promise<{ transitioned: boolean; state: RoomStateDTO | null }> {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedLifecycleRow[]>`
      SELECT id, status, "problemId", "countdownEndsAt", "startedAt", "endsAt"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked || locked.status !== 'COUNTDOWN' || !locked.countdownEndsAt) {
      return null;
    }
    if (locked.countdownEndsAt.getTime() > now.getTime()) {
      return null;
    }

    const players = await tx.matchPlayer.findMany({
      where: { matchId },
      select: { userId: true, isReady: true },
    });

    if (players.length !== MAX_PLAYERS || !locked.problemId) {
      // Defensive guard: revert invalid countdown instead of starting broken match.
      await tx.match.update({
        where: { id: matchId, status: 'COUNTDOWN' },
        data: {
          status: 'WAITING',
          countdownEndsAt: null,
          problemId: null,
        },
      });
      return null;
    }

    // Preserve the server-scheduled countdownEndsAt as startedAt so restart
    // recovery maintains the true battle timeline.
    const startedAt = locked.countdownEndsAt;
    const endsAt = new Date(
      startedAt.getTime() + env.MATCH_DURATION_MINUTES * 60_000,
    );

    const updatedCount = await tx.match.updateMany({
      where: { id: matchId, status: 'COUNTDOWN' },
      data: {
        status: 'LIVE',
        startedAt,
        endsAt,
      },
    });
    if (updatedCount.count !== 1) {
      return null;
    }

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });
    return toMatchStateDTO(updated, now);
  });

  if (!result) {
    return { transitioned: false, state: null };
  }

  logger.info(
    {
      matchId: result.id,
      problemId: result.problemId,
      startedAt: result.startedAt,
      endsAt: result.endsAt,
    },
    'Match transitioned COUNTDOWN -> LIVE',
  );
  emitMatchStart(result);
  if (result.startedAt && result.endsAt) {
    emitMatchTimer({
      matchId: result.id,
      startedAt: new Date(result.startedAt),
      endsAt: new Date(result.endsAt),
      now,
    });
  }
  return { transitioned: true, state: result };
}

/**
 * Atomically transitions LIVE -> FINISHED when endsAt <= now using the M2
 * progress/draw policy (M3 will add submission drain grace before calling this).
 */
export async function finalizeExpiredMatchIfDue(
  matchId: string,
  now = new Date(),
): Promise<{ transitioned: boolean; state: RoomStateDTO | null }> {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedLifecycleRow[]>`
      SELECT id, status, "problemId", "countdownEndsAt", "startedAt", "endsAt"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked || locked.status !== 'LIVE' || !locked.endsAt) {
      return null;
    }
    if (locked.endsAt.getTime() > now.getTime()) {
      return null;
    }

    // Drain grace window: if pre-deadline eligible submissions are still
    // QUEUED/JUDGING within FINALIZATION_GRACE_MS, wait before timeout draw/win.
    const pendingCount = await tx.submission.count({
      where: {
        matchId,
        isEligible: true,
        receivedAt: { lte: locked.endsAt },
        verdict: { in: ['QUEUED', 'JUDGING'] },
      },
    });

    if (pendingCount > 0) {
      const matchMeta = await tx.match.findUnique({
        where: { id: matchId },
        select: { finalizingAt: true },
      });
      const finalizingAt = matchMeta?.finalizingAt ?? now;
      if (!matchMeta?.finalizingAt) {
        await tx.match.update({
          where: { id: matchId },
          data: { finalizingAt },
        });
      }
      if (now.getTime() - finalizingAt.getTime() < env.FINALIZATION_GRACE_MS) {
        return null;
      }
      // Drain grace expired: mark remaining pending submissions JUDGE_ERROR.
      await tx.submission.updateMany({
        where: {
          matchId,
          verdict: { in: ['QUEUED', 'JUDGING'] },
        },
        data: {
          verdict: 'JUDGE_ERROR',
          judgedAt: now,
          errorMessage: 'Execution timed out at judge service. Please retry.',
        },
      });
    }

    const players = await tx.matchPlayer.findMany({
      where: { matchId },
      select: { userId: true, bestPassed: true },
    });

    const { winnerId, endReason } = decideTimeoutOutcome(players);
    const updatedCount = await tx.match.updateMany({
      where: { id: matchId, status: 'LIVE' },
      data: {
        status: 'FINISHED',
        winnerId,
        endReason,
        finishedAt: now,
      },
    });
    if (updatedCount.count !== 1) {
      return null;
    }

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });
    return toMatchStateDTO(updated, now);
  });

  if (!result) {
    return { transitioned: false, state: null };
  }

  logger.info(
    {
      matchId: result.id,
      winnerId: result.winnerId,
      endReason: result.endReason,
    },
    'Match finalized on timeout',
  );
  emitMatchEnd(result);
  return { transitioned: true, state: result };
}

/**
 * Atomically transitions LIVE -> FINISHED with DISCONNECT_FORFEIT when exactly
 * one player remains disconnected past MATCH_DISCONNECT_GRACE_SECONDS while the
 * opponent is connected.
 */
export async function finalizeDisconnectForfeitIfDue(
  matchId: string,
  now = new Date(),
): Promise<{ transitioned: boolean; state: RoomStateDTO | null }> {
  const graceMs = env.MATCH_DISCONNECT_GRACE_SECONDS * 1000;

  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedLifecycleRow[]>`
      SELECT id, status, "problemId", "countdownEndsAt", "startedAt", "endsAt"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;
    const locked = rows[0];
    if (!locked || locked.status !== 'LIVE') {
      return null;
    }

    const players = await tx.matchPlayer.findMany({
      where: { matchId },
      select: {
        userId: true,
        bestPassed: true,
        connectionStatus: true,
        disconnectedAt: true,
      },
    });

    if (players.length !== MAX_PLAYERS) {
      return null;
    }

    const forfeited = players.filter(
      (p) =>
        p.connectionStatus === 'DISCONNECTED' &&
        p.disconnectedAt !== null &&
        now.getTime() - p.disconnectedAt.getTime() >= graceMs,
    );

    if (forfeited.length === 0) {
      return null;
    }

    let winnerId: string | null = null;
    let endReason: EndReason;

    if (forfeited.length === 1) {
      const winner = players.find((p) => p.connectionStatus === 'CONNECTED');
      if (!winner) {
        return null;
      }
      winnerId = winner.userId;
      endReason = 'DISCONNECT_FORFEIT';
    } else {
      // Both players exceeded grace window: fall back to deterministic progress/draw.
      const outcome = decideTimeoutOutcome(players);
      winnerId = outcome.winnerId;
      endReason = outcome.endReason;
    }

    const updatedCount = await tx.match.updateMany({
      where: { id: matchId, status: 'LIVE' },
      data: {
        status: 'FINISHED',
        winnerId,
        endReason,
        finishedAt: now,
      },
    });
    if (updatedCount.count !== 1) {
      return null;
    }

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });
    return toMatchStateDTO(updated, now);
  });

  if (!result) {
    return { transitioned: false, state: null };
  }

  logger.info(
    {
      matchId: result.id,
      winnerId: result.winnerId,
      endReason: result.endReason,
    },
    'Match finalized on disconnect grace expiry',
  );
  emitMatchEnd(result);
  return { transitioned: true, state: result };
}

export async function broadcastLiveTimers(now = new Date()): Promise<number> {
  const liveMatches = await prisma.match.findMany({
    where: {
      status: 'LIVE',
      startedAt: { not: null },
      endsAt: { not: null },
    },
    select: {
      id: true,
      startedAt: true,
      endsAt: true,
    },
  });

  for (const match of liveMatches) {
    if (match.startedAt && match.endsAt) {
      emitMatchTimer({
        matchId: match.id,
        startedAt: match.startedAt,
        endsAt: match.endsAt,
        now,
      });
    }
  }

  return liveMatches.length;
}

/**
 * Reconciles all overdue lifecycle transitions. Safe to run on server startup
 * and repeatedly on a background interval (each transition is transactionally
 * locked and idempotent).
 */
export async function reconcileMatches(now = new Date()): Promise<{
  started: number;
  timedOut: number;
  forfeited: number;
  expiredWaiting: number;
}> {
  let started = 0;
  let timedOut = 0;
  let forfeited = 0;

  const overdueCountdowns = await prisma.match.findMany({
    where: {
      status: 'COUNTDOWN',
      countdownEndsAt: { lte: now },
    },
    select: { id: true },
  });
  for (const match of overdueCountdowns) {
    const res = await startMatchIfCountdownElapsed(match.id, now);
    if (res.transitioned) started++;
  }

  const overdueLive = await prisma.match.findMany({
    where: {
      status: 'LIVE',
      endsAt: { lte: now },
    },
    select: { id: true },
  });
  for (const match of overdueLive) {
    const winnerRes = await evaluateMatchWinner(match.id, now);
    if (winnerRes.finalized) {
      timedOut++;
      continue;
    }
    const res = await finalizeExpiredMatchIfDue(match.id, now);
    if (res.transitioned) timedOut++;
  }

  await recoverStalledSubmissions(now);

  const graceCutoff = new Date(
    now.getTime() - env.MATCH_DISCONNECT_GRACE_SECONDS * 1000,
  );
  const candidateForfeits = await prisma.match.findMany({
    where: {
      status: 'LIVE',
      players: {
        some: {
          connectionStatus: 'DISCONNECTED',
          disconnectedAt: { lte: graceCutoff },
        },
      },
    },
    select: { id: true },
  });
  for (const match of candidateForfeits) {
    const res = await finalizeDisconnectForfeitIfDue(match.id, now);
    if (res.transitioned) forfeited++;
  }

  const expiredWaitingRows = await expireStaleWaitingRooms();
  for (const item of expiredWaitingRows) {
    emitRoomExpired(item.id, item.status, item.endReason);
  }

  return {
    started,
    timedOut,
    forfeited,
    expiredWaiting: expiredWaitingRows.length,
  };
}
