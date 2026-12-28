import {
  DEFAULT_USER_PREFERENCES,
  type ActivityDayDTO,
  type DifficultySolvedDTO,
  type EarnedMilestoneDTO,
  type LanguageBreakdownDTO,
  type ListMatchHistoryQuery,
  type MatchHistoryItemDTO,
  type MatchHistoryResponse,
  type PlayerMatchOutcome,
  type PublicProfileDTO,
  type UpdateUserPreferencesInput,
  type UserInsightsDTO,
  type UserPreferencesDTO,
  type UserStatsDTO,
} from '@code-battle-arena/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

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

function toUserPreferencesDTO(row: {
  theme: 'DARK' | 'LIGHT' | 'SYSTEM';
  editorTheme: 'VS_DARK' | 'HC_BLACK' | 'VS_LIGHT';
  editorFontSize: number;
  tabSize: number;
  preferredLanguage: 'PYTHON3' | 'CPP17';
  reducedMotion: boolean;
  soundEnabled: boolean;
  profilePublic: boolean;
  updatedAt: Date;
}): UserPreferencesDTO {
  return {
    theme: row.theme,
    editorTheme: row.editorTheme,
    editorFontSize: row.editorFontSize,
    tabSize: row.tabSize === 2 ? 2 : 4,
    preferredLanguage: row.preferredLanguage,
    reducedMotion: row.reducedMotion,
    soundEnabled: row.soundEnabled,
    profilePublic: row.profilePublic,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getUserPreferences(
  userId: string,
): Promise<UserPreferencesDTO> {
  const row = await prisma.userPreference.findUnique({ where: { userId } });
  if (!row) {
    return {
      ...DEFAULT_USER_PREFERENCES,
      updatedAt: null,
    };
  }
  return toUserPreferencesDTO(row);
}

export async function updateUserPreferences(
  userId: string,
  input: UpdateUserPreferencesInput,
): Promise<UserPreferencesDTO> {
  const runUpsert = () =>
    prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        ...DEFAULT_USER_PREFERENCES,
        ...input,
      },
      update: {
        ...input,
      },
    });

  // Under concurrent initial PATCH requests, PostgreSQL may throw P2002 on INSERT; retry once as UPDATE.
  const row = await runUpsert().catch((err: unknown) => {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      return prisma.userPreference.update({
        where: { userId },
        data: { ...input },
      });
    }
    throw err;
  });

  return toUserPreferencesDTO(row);
}

export async function resetUserPreferences(
  userId: string,
): Promise<UserPreferencesDTO> {
  const row = await prisma.userPreference.upsert({
    where: { userId },
    create: {
      userId,
      ...DEFAULT_USER_PREFERENCES,
    },
    update: {
      ...DEFAULT_USER_PREFERENCES,
    },
  });
  return toUserPreferencesDTO(row);
}

export async function getPublicProfileByUsername(
  username: string,
  viewerUserId: string,
): Promise<PublicProfileDTO> {
  const target = await prisma.user.findUnique({
    where: { username },
    select: {
      id: true,
      username: true,
      isSuspended: true,
      createdAt: true,
      preference: {
        select: {
          profilePublic: true,
        },
      },
    },
  });

  if (!target || target.isSuspended) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }

  const isPublic = target.preference?.profilePublic ?? true;
  if (!isPublic && target.id !== viewerUserId) {
    throw new AppError(403, 'PROFILE_PRIVATE', 'This profile is private');
  }

  const stats = await getUserStats(target.id);
  return {
    username: target.username,
    createdAt: target.createdAt.toISOString(),
    stats: {
      finishedMatches: stats.finishedMatches,
      wins: stats.wins,
      losses: stats.losses,
      draws: stats.draws,
      winRate: stats.winRate,
      acceptedSubmissions: stats.acceptedSubmissions,
    },
  };
}

function toUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getUserInsights(
  userId: string,
): Promise<UserInsightsDTO> {
  const DAYS = 84; // 12 weeks
  const today = new Date();
  const startUtc = new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate() - (DAYS - 1),
    ),
  );

  const [matches, submissions, stats] = await Promise.all([
    prisma.match.findMany({
      where: {
        players: { some: { userId } },
      },
      select: {
        createdAt: true,
        problemId: true,
      },
    }),
    prisma.submission.findMany({
      where: { userId },
      select: {
        receivedAt: true,
        language: true,
        verdict: true,
        match: {
          select: {
            problemId: true,
            problem: {
              select: { difficulty: true },
            },
          },
        },
      },
    }),
    getUserStats(userId),
  ]);

  const dayMap = new Map<string, ActivityDayDTO>();
  for (let i = 0; i < DAYS; i++) {
    const d = new Date(startUtc.getTime() + i * 86_400_000);
    const key = toUtcDateKey(d);
    dayMap.set(key, { date: key, matches: 0, submissions: 0, total: 0 });
  }

  const allActiveDates = new Set<string>();
  for (const m of matches) {
    const key = toUtcDateKey(m.createdAt);
    allActiveDates.add(key);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.matches += 1;
      bucket.total += 1;
    }
  }

  const solvedByDifficulty = new Map<'EASY' | 'MEDIUM' | 'HARD', Set<string>>([
    ['EASY', new Set()],
    ['MEDIUM', new Set()],
    ['HARD', new Set()],
  ]);
  const allSolvedProblemIds = new Set<string>();
  const langTotals = new Map<
    'PYTHON3' | 'CPP17',
    { submissions: number; accepted: number }
  >([
    ['PYTHON3', { submissions: 0, accepted: 0 }],
    ['CPP17', { submissions: 0, accepted: 0 }],
  ]);

  for (const sub of submissions) {
    const key = toUtcDateKey(sub.receivedAt);
    allActiveDates.add(key);
    const bucket = dayMap.get(key);
    if (bucket) {
      bucket.submissions += 1;
      bucket.total += 1;
    }
    const langEntry = langTotals.get(sub.language);
    if (langEntry) {
      langEntry.submissions += 1;
      if (sub.verdict === 'ACCEPTED') {
        langEntry.accepted += 1;
      }
    }
    if (sub.verdict === 'ACCEPTED' && sub.match.problemId) {
      allSolvedProblemIds.add(sub.match.problemId);
      const diff = sub.match.problem?.difficulty;
      if (diff) {
        solvedByDifficulty.get(diff)?.add(sub.match.problemId);
      }
    }
  }

  // Compute real current streak (consecutive UTC days ending today or yesterday)
  let activeStreakDays = 0;
  const cursor = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );
  if (!allActiveDates.has(toUtcDateKey(cursor))) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  while (allActiveDates.has(toUtcDateKey(cursor))) {
    activeStreakDays += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  // Compute longest streak across all recorded dates
  const sortedDates = Array.from(allActiveDates).sort();
  let longestStreakDays = 0;
  let run = 0;
  let prevMs: number | null = null;
  for (const dStr of sortedDates) {
    const ms = Date.parse(`${dStr}T00:00:00Z`);
    if (prevMs !== null && ms - prevMs === 86_400_000) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreakDays) longestStreakDays = run;
    prevMs = ms;
  }

  const languageBreakdown: LanguageBreakdownDTO[] = (
    ['PYTHON3', 'CPP17'] as const
  ).map((language) => ({
    language,
    submissions: langTotals.get(language)?.submissions ?? 0,
    accepted: langTotals.get(language)?.accepted ?? 0,
  }));

  const difficultyBreakdown: DifficultySolvedDTO[] = (
    ['EASY', 'MEDIUM', 'HARD'] as const
  ).map((difficulty) => ({
    difficulty,
    solved: solvedByDifficulty.get(difficulty)?.size ?? 0,
  }));

  const milestones: EarnedMilestoneDTO[] = [];
  if (stats.acceptedSubmissions >= 1) {
    milestones.push({
      id: 'first-accepted',
      title: 'First Accepted',
      description: 'Passed all hidden tests on a submission.',
    });
  }
  if (stats.wins >= 1) {
    milestones.push({
      id: 'first-victory',
      title: 'First Victory',
      description: 'Won your first 1v1 coding battle.',
    });
  }
  if (stats.finishedMatches >= 5) {
    milestones.push({
      id: 'five-battles',
      title: 'Arena Regular',
      description: 'Completed 5 finished battles.',
    });
  }
  if (stats.wins >= 10) {
    milestones.push({
      id: 'ten-wins',
      title: 'Ten Wins',
      description: 'Claimed victory in 10 battles.',
    });
  }
  if (allSolvedProblemIds.size >= 3) {
    milestones.push({
      id: 'problem-solver',
      title: 'Problem Solver',
      description: 'Solved 3 or more distinct problems.',
    });
  }
  if (longestStreakDays >= 7) {
    milestones.push({
      id: 'perfect-week',
      title: 'Perfect Week',
      description: 'Stayed active for 7 consecutive days.',
    });
  }

  return {
    solvedProblemsCount: allSolvedProblemIds.size,
    activeStreakDays,
    longestStreakDays,
    activityDays: Array.from(dayMap.values()),
    languageBreakdown,
    difficultyBreakdown,
    milestones,
  };
}
