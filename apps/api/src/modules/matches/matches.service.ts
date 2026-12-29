import type {
  ConnectionStatus,
  EndReason,
  MatchResultPlayerDTO,
  MatchResultsDTO,
  MatchStatus,
  MatchTimelineEntryDTO,
  PlayerMatchOutcome,
  RoomPlayerDTO,
  RoomPreviewDTO,
  RoomStateDTO,
  SubmissionCodeDTO,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { prisma } from '../../config/prisma.js';
import { emitRoomExpired } from '../../sockets/emitters.js';
import { AppError } from '../../utils/errors.js';
import { generateRoomCode } from '../../utils/roomCode.js';

const MAX_PLAYERS = 2;

type MatchWithPlayers = Prisma.MatchGetPayload<{
  include: {
    host: { select: { id: true; username: true } };
    players: {
      include: { user: { select: { id: true; username: true } } };
      orderBy: { joinedAt: 'asc' };
    };
  };
}>;

function toRoomStateDTO(match: MatchWithPlayers): RoomStateDTO {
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
    serverNow: new Date().toISOString(),
    maxPlayers: MAX_PLAYERS,
    bothReady,
    players,
  };
}

const MATCH_INCLUDE = {
  host: { select: { id: true, username: true } },
  players: {
    include: { user: { select: { id: true, username: true } } },
    orderBy: { joinedAt: 'asc' as const },
  },
};

/**
 * Conditionally expires a WAITING room only if its waiting TTL has elapsed.
 * Uses a single conditional UPDATE ... WHERE status = 'WAITING' so concurrent
 * transitions (CANCELLED / COUNTDOWN) can never be overwritten.
 */
async function expireWaitingRoomIfStale(matchId: string): Promise<boolean> {
  const now = new Date();
  const result = await prisma.match.updateMany({
    where: {
      id: matchId,
      status: 'WAITING',
      waitingExpiresAt: { lte: now },
    },
    data: {
      status: 'EXPIRED',
      endReason: 'ROOM_EXPIRED',
      finishedAt: now,
    },
  });

  if (result.count === 0) {
    return false;
  }

  emitRoomExpired(matchId);
  return true;
}

function roomCodeMatches(actual: string, expected: string): boolean {
  const a = Buffer.from(actual, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function isRoomCodeCollision(err: unknown): boolean {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (err.code !== 'P2002') return false;
  const target: unknown = err.meta?.target;
  if (typeof target === 'string') return target.includes('roomCode');
  return Array.isArray(target) && target.includes('roomCode');
}

export async function createRoom(hostUserId: string): Promise<RoomStateDTO> {
  const waitingExpiresAt = new Date(
    Date.now() + env.ROOM_WAITING_TTL_MINUTES * 60_000,
  );

  for (let attempt = 0; attempt < 5; attempt++) {
    const roomCode = generateRoomCode();
    try {
      const match = await prisma.$transaction(async (tx) => {
        return tx.match.create({
          data: {
            roomCode,
            hostId: hostUserId,
            status: 'WAITING',
            waitingExpiresAt,
            players: {
              create: {
                userId: hostUserId,
                isReady: false,
                connectionStatus: 'CONNECTED',
              },
            },
          },
          include: MATCH_INCLUDE,
        });
      });

      logger.info(
        { matchId: match.id, hostId: hostUserId, roomCode: match.roomCode },
        'Private room created',
      );
      return toRoomStateDTO(match);
    } catch (err) {
      if (isRoomCodeCollision(err)) {
        continue;
      }
      throw err;
    }
  }

  throw new AppError(
    500,
    'ROOM_CODE_GENERATION_FAILED',
    'Unable to generate a unique room code. Please try again.',
  );
}

export async function getRoomPreviewByCode(
  rawCode: string,
  viewerUserId: string,
): Promise<RoomPreviewDTO> {
  const roomCode = rawCode.trim().toUpperCase();
  const match = await prisma.match.findUnique({
    where: { roomCode },
    include: MATCH_INCLUDE,
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room invite code not found');
  }

  let current = match;
  if (
    match.status === 'WAITING' &&
    match.waitingExpiresAt.getTime() <= Date.now()
  ) {
    const expired = await expireWaitingRoomIfStale(match.id);
    if (expired) {
      throw new AppError(410, 'ROOM_EXPIRED', 'This room invite has expired');
    }
    const refreshed = await prisma.match.findUnique({
      where: { id: match.id },
      include: MATCH_INCLUDE,
    });
    if (refreshed) {
      current = refreshed;
    }
  }

  return {
    id: current.id,
    roomCode: current.roomCode,
    status: current.status,
    endReason: current.endReason,
    hostUsername: current.host.username,
    playerCount: current.players.length,
    maxPlayers: MAX_PLAYERS,
    isMember: current.players.some((p) => p.userId === viewerUserId),
    waitingExpiresAt: current.waitingExpiresAt.toISOString(),
  };
}

export async function getRoomById(
  matchId: string,
  viewerUserId: string,
): Promise<RoomStateDTO> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: MATCH_INCLUDE,
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
  }

  const isMember = match.players.some((p) => p.userId === viewerUserId);
  if (!isMember) {
    throw new AppError(
      403,
      'NOT_ROOM_MEMBER',
      'You do not have access to this room',
    );
  }

  let current = match;
  if (
    match.status === 'WAITING' &&
    match.waitingExpiresAt.getTime() <= Date.now()
  ) {
    // Conditional expiry ensures a concurrent CANCELLED / COUNTDOWN transition
    // can never be overwritten. Always re-read authoritative state afterwards.
    await expireWaitingRoomIfStale(match.id);
    const refreshed = await prisma.match.findUnique({
      where: { id: match.id },
      include: MATCH_INCLUDE,
    });
    if (refreshed) {
      current = refreshed;
    }
  }

  return toRoomStateDTO(current);
}

type LockedMatchRow = {
  id: string;
  roomCode: string;
  status: MatchStatus;
  waitingExpiresAt: Date;
  countdownEndsAt: Date | null;
  hostId: string;
};

async function joinRoomInternal(
  lookup: { type: 'id'; id: string } | { type: 'code'; roomCode: string },
  userId: string,
  expectedRoomCode?: string,
): Promise<{
  state: RoomStateDTO;
  joinedPlayer: RoomPlayerDTO;
}> {
  const result = await prisma.$transaction(async (tx) => {
    const rows =
      lookup.type === 'id'
        ? await tx.$queryRaw<LockedMatchRow[]>`
            SELECT id, "roomCode", status, "waitingExpiresAt", "countdownEndsAt", "hostId"
            FROM "Match"
            WHERE id = ${lookup.id}
            FOR UPDATE
          `
        : await tx.$queryRaw<LockedMatchRow[]>`
            SELECT id, "roomCode", status, "waitingExpiresAt", "countdownEndsAt", "hostId"
            FROM "Match"
            WHERE "roomCode" = ${lookup.roomCode}
            FOR UPDATE
          `;

    const locked = rows[0];
    if (!locked) {
      return { outcome: 'NOT_FOUND' as const };
    }

    if (
      expectedRoomCode !== undefined &&
      !roomCodeMatches(locked.roomCode, expectedRoomCode.trim().toUpperCase())
    ) {
      return { outcome: 'CODE_MISMATCH' as const };
    }

    if (
      locked.status === 'WAITING' &&
      locked.waitingExpiresAt.getTime() <= Date.now()
    ) {
      await tx.match.update({
        where: { id: locked.id, status: 'WAITING' },
        data: {
          status: 'EXPIRED',
          endReason: 'ROOM_EXPIRED',
          finishedAt: new Date(),
        },
      });
      return { outcome: 'EXPIRED' as const, matchId: locked.id };
    }

    if (locked.status !== 'WAITING') {
      return { outcome: 'NOT_JOINABLE' as const };
    }

    const existingPlayers = await tx.matchPlayer.findMany({
      where: { matchId: locked.id },
      select: { userId: true },
    });

    if (existingPlayers.some((p) => p.userId === userId)) {
      return { outcome: 'ALREADY_IN_ROOM' as const };
    }

    if (existingPlayers.length >= MAX_PLAYERS) {
      return { outcome: 'ROOM_FULL' as const };
    }

    await tx.matchPlayer.create({
      data: {
        matchId: locked.id,
        userId,
        isReady: false,
        connectionStatus: 'CONNECTED',
      },
    });

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: locked.id },
      include: MATCH_INCLUDE,
    });

    return {
      outcome: 'JOINED' as const,
      state: toRoomStateDTO(updated),
    };
  });

  switch (result.outcome) {
    case 'NOT_FOUND':
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
    case 'CODE_MISMATCH':
      throw new AppError(
        403,
        'ROOM_CODE_MISMATCH',
        'Invite code does not match this room',
      );
    case 'EXPIRED':
      emitRoomExpired(result.matchId);
      throw new AppError(410, 'ROOM_EXPIRED', 'This room has expired');
    case 'NOT_JOINABLE':
      throw new AppError(
        409,
        'ROOM_NOT_JOINABLE',
        'This room is no longer accepting players',
      );
    case 'ALREADY_IN_ROOM':
      throw new AppError(
        409,
        'ALREADY_IN_ROOM',
        'You are already a member of this room',
      );
    case 'ROOM_FULL':
      throw new AppError(
        409,
        'ROOM_FULL',
        'This room already has the maximum of 2 players',
      );
    case 'JOINED': {
      const joinedPlayer = result.state.players.find(
        (p) => p.userId === userId,
      );
      if (!joinedPlayer) {
        throw new AppError(500, 'INTERNAL_SERVER_ERROR', 'Joined player missing');
      }
      logger.info({ matchId: result.state.id, userId }, 'Player joined room');
      return { state: result.state, joinedPlayer };
    }
  }
}

export async function joinRoomByCode(roomCode: string, userId: string) {
  return joinRoomInternal(
    { type: 'code', roomCode: roomCode.trim().toUpperCase() },
    userId,
  );
}

export async function joinRoomById(
  matchId: string,
  roomCode: string,
  userId: string,
) {
  return joinRoomInternal({ type: 'id', id: matchId }, userId, roomCode);
}

export async function leaveRoom(
  matchId: string,
  userId: string,
): Promise<{ state: RoomStateDTO; newHostId: string | null }> {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedMatchRow[]>`
      SELECT id, "roomCode", status, "waitingExpiresAt", "countdownEndsAt", "hostId"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;

    const locked = rows[0];
    if (!locked) {
      return { outcome: 'NOT_FOUND' as const };
    }

    const now = new Date();
    if (
      locked.status === 'WAITING' &&
      locked.waitingExpiresAt.getTime() <= now.getTime()
    ) {
      await tx.match.update({
        where: { id: locked.id, status: 'WAITING' },
        data: {
          status: 'EXPIRED',
          endReason: 'ROOM_EXPIRED',
          finishedAt: now,
        },
      });
      return { outcome: 'EXPIRED' as const, matchId: locked.id };
    }

    const membership = await tx.matchPlayer.findUnique({
      where: { matchId_userId: { matchId, userId } },
      select: { id: true },
    });

    if (!membership) {
      return { outcome: 'NOT_MEMBER' as const };
    }

    const isRevertibleCountdown =
      locked.status === 'COUNTDOWN' &&
      locked.countdownEndsAt !== null &&
      locked.countdownEndsAt.getTime() > now.getTime();

    if (locked.status !== 'WAITING' && !isRevertibleCountdown) {
      return { outcome: 'NOT_LEAVABLE' as const };
    }

    await tx.matchPlayer.delete({
      where: { id: membership.id },
    });

    const remaining = await tx.matchPlayer.findMany({
      where: { matchId },
      orderBy: { joinedAt: 'asc' },
      select: { id: true, userId: true },
    });

    let newHostId: string | null = locked.hostId;

    if (remaining.length === 0) {
      newHostId = null;
      await tx.match.update({
        where: { id: matchId },
        data: {
          status: 'CANCELLED',
          endReason: 'CANCELLED',
          countdownEndsAt: null,
          problemId: null,
          finishedAt: now,
        },
      });
    } else {
      const nextPlayer = remaining[0]!;
      const updateData: Prisma.MatchUpdateInput = {};
      if (locked.hostId === userId) {
        newHostId = nextPlayer.userId;
        updateData.host = { connect: { id: newHostId } };
      }
      if (locked.status === 'COUNTDOWN') {
        updateData.status = 'WAITING';
        updateData.countdownEndsAt = null;
        updateData.problem = { disconnect: true };
      }
      if (Object.keys(updateData).length > 0) {
        await tx.match.update({
          where: { id: matchId },
          data: updateData,
        });
      }
      await tx.matchPlayer.updateMany({
        where: { matchId },
        data: { isReady: false },
      });
    }

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });

    return {
      outcome: 'LEFT' as const,
      state: toRoomStateDTO(updated),
      newHostId,
    };
  });

  switch (result.outcome) {
    case 'NOT_FOUND':
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
    case 'EXPIRED':
      emitRoomExpired(result.matchId);
      throw new AppError(410, 'ROOM_EXPIRED', 'This room has expired');
    case 'NOT_MEMBER':
      throw new AppError(
        403,
        'NOT_ROOM_MEMBER',
        'You are not a member of this room',
      );
    case 'NOT_LEAVABLE':
      throw new AppError(
        409,
        'ROOM_NOT_LEAVABLE',
        'Cannot leave a room that is no longer waiting',
      );
    case 'LEFT':
      logger.info({ matchId, userId, newHostId: result.newHostId }, 'Player left room');
      return { state: result.state, newHostId: result.newHostId };
  }
}

export async function setPlayerReady(
  matchId: string,
  userId: string,
  explicitReady?: boolean,
): Promise<{ state: RoomStateDTO; isReady: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<LockedMatchRow[]>`
      SELECT id, "roomCode", status, "waitingExpiresAt", "countdownEndsAt", "hostId"
      FROM "Match"
      WHERE id = ${matchId}
      FOR UPDATE
    `;

    const locked = rows[0];
    if (!locked) {
      return { outcome: 'NOT_FOUND' as const };
    }

    const now = new Date();
    if (
      locked.status === 'WAITING' &&
      locked.waitingExpiresAt.getTime() <= now.getTime()
    ) {
      await tx.match.update({
        where: { id: locked.id, status: 'WAITING' },
        data: {
          status: 'EXPIRED',
          endReason: 'ROOM_EXPIRED',
          finishedAt: now,
        },
      });
      return { outcome: 'EXPIRED' as const, matchId: locked.id };
    }

    const membership = await tx.matchPlayer.findUnique({
      where: { matchId_userId: { matchId, userId } },
      select: { id: true, isReady: true },
    });

    if (!membership) {
      return { outcome: 'NOT_MEMBER' as const };
    }

    const isActiveCountdown =
      locked.status === 'COUNTDOWN' &&
      locked.countdownEndsAt !== null &&
      locked.countdownEndsAt.getTime() > now.getTime();

    if (locked.status !== 'WAITING' && !isActiveCountdown) {
      return { outcome: 'INVALID_STATE' as const };
    }

    const nextReady = explicitReady ?? !membership.isReady;

    if (locked.status === 'COUNTDOWN') {
      if (nextReady) {
        const current = await tx.match.findUniqueOrThrow({
          where: { id: matchId },
          include: MATCH_INCLUDE,
        });
        return {
          outcome: 'UPDATED' as const,
          state: toRoomStateDTO(current),
          isReady: true,
        };
      }

      // Reverting COUNTDOWN -> WAITING clears problemId and countdownEndsAt
      // so players cannot peek/re-roll problems via unready cycling.
      await tx.matchPlayer.update({
        where: { id: membership.id },
        data: { isReady: false },
      });
      await tx.match.update({
        where: { id: matchId, status: 'COUNTDOWN' },
        data: {
          status: 'WAITING',
          countdownEndsAt: null,
          problemId: null,
        },
      });

      const reverted = await tx.match.findUniqueOrThrow({
        where: { id: matchId },
        include: MATCH_INCLUDE,
      });
      return {
        outcome: 'UPDATED' as const,
        state: toRoomStateDTO(reverted),
        isReady: false,
      };
    }

    await tx.matchPlayer.update({
      where: { id: membership.id },
      data: { isReady: nextReady },
    });

    const playersAfter = await tx.matchPlayer.findMany({
      where: { matchId },
      select: { isReady: true },
    });

    const shouldStartCountdown =
      playersAfter.length === MAX_PLAYERS &&
      playersAfter.every((p) => p.isReady);

    if (shouldStartCountdown) {
      const picked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM "Problem" ORDER BY random() LIMIT 1
      `;
      const selectedProblem = picked[0];
      if (!selectedProblem) {
        return { outcome: 'NO_PROBLEMS' as const };
      }

      const countdownEndsAt = new Date(
        now.getTime() + env.MATCH_COUNTDOWN_SECONDS * 1000,
      );
      await tx.match.update({
        where: { id: matchId, status: 'WAITING' },
        data: {
          status: 'COUNTDOWN',
          problemId: selectedProblem.id,
          countdownEndsAt,
        },
      });
    }

    const updated = await tx.match.findUniqueOrThrow({
      where: { id: matchId },
      include: MATCH_INCLUDE,
    });

    return {
      outcome: 'UPDATED' as const,
      state: toRoomStateDTO(updated),
      isReady: nextReady,
    };
  });

  switch (result.outcome) {
    case 'NOT_FOUND':
      throw new AppError(404, 'ROOM_NOT_FOUND', 'Room not found');
    case 'EXPIRED':
      emitRoomExpired(result.matchId);
      throw new AppError(410, 'ROOM_EXPIRED', 'This room has expired');
    case 'NOT_MEMBER':
      throw new AppError(
        403,
        'NOT_ROOM_MEMBER',
        'You are not a member of this room',
      );
    case 'INVALID_STATE':
      throw new AppError(
        409,
        'ROOM_INVALID_STATE',
        'Ready state can only be changed while waiting or during countdown',
      );
    case 'NO_PROBLEMS':
      throw new AppError(
        503,
        'NO_PROBLEMS_AVAILABLE',
        'No coding problems are available right now',
      );
    case 'UPDATED':
      return { state: result.state, isReady: result.isReady };
  }
}

export async function updatePlayerConnection(
  matchId: string,
  userId: string,
  connectionStatus: ConnectionStatus,
): Promise<{
  changed: boolean;
  state: RoomStateDTO | null;
  disconnectedAt: string | null;
}> {
  const nextDisconnectedAt =
    connectionStatus === 'DISCONNECTED' ? new Date() : null;

  // Single conditional UPDATE avoids read-then-write races and only stamps
  // disconnectedAt on an actual CONNECTED -> DISCONNECTED transition.
  // Never mutates presence on terminal rooms (EXPIRED / CANCELLED / FINISHED).
  const changed = await prisma.matchPlayer.updateMany({
    where: {
      matchId,
      userId,
      connectionStatus: { not: connectionStatus },
      match: { status: { in: ['WAITING', 'COUNTDOWN', 'LIVE'] } },
    },
    data: {
      connectionStatus,
      disconnectedAt: nextDisconnectedAt,
    },
  });

  if (changed.count === 0) {
    return { changed: false, state: null, disconnectedAt: null };
  }

  const updated = await prisma.match.findUnique({
    where: { id: matchId },
    include: MATCH_INCLUDE,
  });

  return {
    changed: true,
    state: updated ? toRoomStateDTO(updated) : null,
    disconnectedAt: nextDisconnectedAt ? nextDisconnectedAt.toISOString() : null,
  };
}

export async function expireStaleWaitingRooms(): Promise<
  Array<{ id: string; status: MatchStatus; endReason: EndReason }>
> {
  const now = new Date();
  const stale = await prisma.match.findMany({
    where: {
      status: 'WAITING',
      waitingExpiresAt: { lte: now },
    },
    select: { id: true },
  });

  if (stale.length === 0) {
    return [];
  }

  const expiredIds: Array<{ id: string; status: MatchStatus; endReason: EndReason }> = [];
  for (const room of stale) {
    const res = await prisma.match.updateMany({
      where: { id: room.id, status: 'WAITING' },
      data: {
        status: 'EXPIRED',
        endReason: 'ROOM_EXPIRED',
        finishedAt: now,
      },
    });
    if (res.count === 1) {
      expiredIds.push({
        id: room.id,
        status: 'EXPIRED',
        endReason: 'ROOM_EXPIRED',
      });
    }
  }

  return expiredIds;
}

export async function getMySubmissionCode(
  matchId: string,
  submissionId: string,
  viewerUserId: string,
): Promise<SubmissionCodeDTO> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: {
      id: true,
      status: true,
      players: { select: { userId: true } },
    },
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
  }

  const isMember = match.players.some((p) => p.userId === viewerUserId);
  if (!isMember) {
    throw new AppError(
      403,
      'NOT_ROOM_MEMBER',
      'You do not have access to this match',
    );
  }

  if (match.status !== 'FINISHED') {
    throw new AppError(
      409,
      'MATCH_NOT_FINISHED',
      'Submitted code viewer is only available after the match has finished',
    );
  }

  const submission = await prisma.submission.findFirst({
    where: { id: submissionId, matchId },
    select: {
      id: true,
      userId: true,
      language: true,
      code: true,
      verdict: true,
      executionTime: true,
      memoryUsed: true,
      receivedAt: true,
    },
  });

  if (!submission) {
    throw new AppError(404, 'SUBMISSION_NOT_FOUND', 'Submission not found');
  }

  if (submission.userId !== viewerUserId) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You can only view your own submitted code',
    );
  }

  return {
    submissionId: submission.id,
    language: submission.language,
    sourceCode: submission.code,
    verdict: submission.verdict,
    executionTimeMs: submission.executionTime,
    memoryKb: submission.memoryUsed,
    createdAt: submission.receivedAt.toISOString(),
  };
}

export async function getMatchResults(
  matchId: string,
  viewerUserId: string,
): Promise<MatchResultsDTO> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      ...MATCH_INCLUDE,
      problem: {
        select: {
          id: true,
          slug: true,
          title: true,
          difficulty: true,
          timeLimitMs: true,
          memoryLimitMb: true,
          supportedLanguages: true,
        },
      },
      submissions: {
        orderBy: { sequenceNumber: 'asc' },
        select: {
          id: true,
          matchId: true,
          userId: true,
          language: true,
          verdict: true,
          passed: true,
          total: true,
          sequenceNumber: true,
          receivedAt: true,
          judgedAt: true,
          executionTime: true,
          memoryUsed: true,
          errorMessage: true,
          isEligible: true,
        },
      },
    },
  });

  if (!match) {
    throw new AppError(404, 'ROOM_NOT_FOUND', 'Match not found');
  }

  const isMember = match.players.some((p) => p.userId === viewerUserId);
  if (!isMember) {
    throw new AppError(
      403,
      'NOT_ROOM_MEMBER',
      'You do not have access to this match result',
    );
  }

  if (match.status !== 'FINISHED') {
    throw new AppError(
      409,
      'MATCH_NOT_FINISHED',
      'Match results are only available after the match has finished',
    );
  }

  const toSubDTO = (row: (typeof match.submissions)[number]): SubmissionSummaryDTO => ({
    id: row.id,
    matchId: row.matchId,
    userId: row.userId,
    language: row.language,
    verdict: row.verdict,
    passed: row.passed,
    total: row.total,
    sequenceNumber: row.sequenceNumber,
    receivedAt: row.receivedAt.toISOString(),
    judgedAt: row.judgedAt ? row.judgedAt.toISOString() : null,
    executionTime: row.executionTime,
    memoryUsed: row.memoryUsed,
    errorMessage: row.errorMessage,
    isEligible: row.isEligible,
  });

  const players: MatchResultPlayerDTO[] = match.players.map((p) => {
    const playerSubs = match.submissions.filter((s) => s.userId === p.userId);
    const acceptedSubs = playerSubs.filter((s) => s.verdict === 'ACCEPTED');
    const firstAccepted = acceptedSubs[0] ?? null;

    let outcome: PlayerMatchOutcome = 'DRAW';
    if (match.winnerId !== null) {
      outcome = match.winnerId === p.userId ? 'WIN' : 'LOSS';
    }

    return {
      userId: p.userId,
      username: p.user.username,
      role: p.userId === match.hostId ? 'HOST' : 'GUEST',
      outcome,
      bestPassed: p.bestPassed,
      bestTotal: p.bestTotal,
      totalSubmissions: playerSubs.length,
      acceptedSubmissions: acceptedSubs.length,
      bestAcceptedSubmission: firstAccepted ? toSubDTO(firstAccepted) : null,
    };
  });

  const usernameById = new Map(
    match.players.map((p) => [p.userId, p.user.username]),
  );

  // Chronological timeline without source code or hidden test data.
  const timeline: MatchTimelineEntryDTO[] = match.submissions.map((s) => ({
    id: s.id,
    userId: s.userId,
    username: usernameById.get(s.userId) ?? 'Player',
    language: s.language,
    verdict: s.verdict,
    passed: s.passed,
    total: s.total,
    sequenceNumber: s.sequenceNumber,
    executionTimeMs: s.executionTime,
    memoryKb: s.memoryUsed,
    receivedAt: s.receivedAt.toISOString(),
    isMine: s.userId === viewerUserId,
  }));

  const mySubmissions = match.submissions
    .filter((s) => s.userId === viewerUserId)
    .reverse()
    .map(toSubDTO);

  const durationMs =
    match.startedAt && match.finishedAt
      ? Math.max(0, match.finishedAt.getTime() - match.startedAt.getTime())
      : null;

  return {
    id: match.id,
    roomCode: match.roomCode,
    status: 'FINISHED',
    endReason: match.endReason,
    winnerId: match.winnerId,
    startedAt: match.startedAt ? match.startedAt.toISOString() : null,
    finishedAt: match.finishedAt ? match.finishedAt.toISOString() : null,
    durationMs,
    problem: match.problem,
    players,
    mySubmissions,
    timeline,
  };
}
