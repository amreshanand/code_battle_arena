import type {
  ListMatchHistoryQuery,
  MatchHistoryItemDTO,
  MatchHistoryResponse,
  PlayerMatchOutcome,
  UserStatsDTO,
} from '@code-battle-arena/shared';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

function computeOutcome(
  status: string,
  winnerId: string | null,
  viewerUserId: string,
): PlayerMatchOutcome | null {
  if (status !== 'FINISHED') return null;
  if (!winnerId) return 'DRAW';
  return winnerId === viewerUserId ? 'WIN' : 'LOSS';
}

export async function getUserStats(userId: string): Promise<UserStatsDTO> {
  const [matches, totalSubmissions, acceptedSubmissions] = await Promise.all([
    prisma.match.findMany({
      where: {
        players: {
          some: { userId },
        },
      },
      select: {
        status: true,
        winnerId: true,
      },
    }),
    prisma.submission.count({
      where: { userId },
    }),
    prisma.submission.count({
      where: { userId, verdict: 'ACCEPTED' },
    }),
  ]);

  let finishedMatches = 0;
  let activeMatches = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;

  for (const match of matches) {
    if (
      match.status === 'WAITING' ||
      match.status === 'COUNTDOWN' ||
      match.status === 'LIVE'
    ) {
      activeMatches++;
    } else if (match.status === 'FINISHED') {
      finishedMatches++;
      if (!match.winnerId) {
        draws++;
      } else if (match.winnerId === userId) {
        wins++;
      } else {
        losses++;
      }
    }
  }

  const winRate =
    finishedMatches > 0 ? Math.round((wins / finishedMatches) * 100) : 0;

  return {
    totalMatches: matches.length,
    finishedMatches,
    activeMatches,
    wins,
    losses,
    draws,
    winRate,
    totalSubmissions,
    acceptedSubmissions,
  };
}

export async function listUserMatches(
  userId: string,
  query: ListMatchHistoryQuery,
): Promise<MatchHistoryResponse> {
  const where: Prisma.MatchWhereInput = {
    players: {
      some: { userId },
    },
  };

  if (query.outcome) {
    where.status = 'FINISHED';
    if (query.outcome === 'WIN') {
      where.winnerId = userId;
    } else if (query.outcome === 'DRAW') {
      where.winnerId = null;
    } else {
      where.winnerId = { not: null, notIn: [userId] };
    }
  } else if (query.status) {
    where.status = query.status;
  }

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.match.count({ where }),
    prisma.match.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        roomCode: true,
        status: true,
        endReason: true,
        winnerId: true,
        startedAt: true,
        finishedAt: true,
        createdAt: true,
        problem: {
          select: {
            id: true,
            slug: true,
            title: true,
            difficulty: true,
          },
        },
        players: {
          select: {
            userId: true,
            bestPassed: true,
            bestTotal: true,
            user: {
              select: {
                id: true,
                username: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const matches: MatchHistoryItemDTO[] = rows.map((row) => {
    const me = row.players.find((p) => p.userId === userId);
    const opponentRow = row.players.find((p) => p.userId !== userId);
    const durationMs =
      row.startedAt && row.finishedAt
        ? Math.max(0, row.finishedAt.getTime() - row.startedAt.getTime())
        : null;

    return {
      id: row.id,
      roomCode: row.roomCode,
      status: row.status,
      endReason: row.endReason,
      outcome: computeOutcome(row.status, row.winnerId, userId),
      problem: row.problem
        ? {
            id: row.problem.id,
            slug: row.problem.slug,
            title: row.problem.title,
            difficulty: row.problem.difficulty,
          }
        : null,
      opponent: opponentRow
        ? {
            userId: opponentRow.user.id,
            username: opponentRow.user.username,
          }
        : null,
      myBestPassed: me?.bestPassed ?? 0,
      myBestTotal: me?.bestTotal ?? 0,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
      durationMs,
      createdAt: row.createdAt.toISOString(),
    };
  });

  return {
    matches,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
