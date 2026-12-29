import type {
  MatchHistoryItemDTO,
  ProblemSummaryDTO,
  UserInsightsDTO,
  UserStatsDTO,
} from '@code-battle-arena/shared';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  History,
  KeyRound,
  PlusSquare,
  Trophy,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';
import { DifficultyBadge } from '../features/battle/VerdictBadge';
import { formatMsAsMMSS } from '../hooks/useServerTimer';
import { ApiClientError } from '../services/api';
import { battleApi } from '../services/battle';
import { historyApi } from '../services/history';

function getMatchLink(item: MatchHistoryItemDTO): string {
  if (item.status === 'FINISHED') return `/matches/${item.id}/results`;
  if (item.status === 'LIVE') return `/battle/${item.id}`;
  return `/rooms/${item.id}`;
}

function MatchOutcomePill({ item }: { item: MatchHistoryItemDTO }) {
  if (item.outcome === 'WIN') {
    return (
      <span className="rounded border border-success/40 bg-success/10 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-300">
        WIN
      </span>
    );
  }
  if (item.outcome === 'LOSS') {
    return (
      <span className="rounded border border-danger/40 bg-danger/10 px-2 py-0.5 font-mono text-[11px] font-medium text-red-300">
        LOSS
      </span>
    );
  }
  if (item.outcome === 'DRAW') {
    return (
      <span className="rounded border border-border-strong bg-surface-elevated px-2 py-0.5 font-mono text-[11px] font-medium text-slate-300">
        DRAW
      </span>
    );
  }
  return (
    <span className="rounded border border-accent/30 bg-accent-muted px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
      {item.status}
    </span>
  );
}

function getDailyProblem(problems: ProblemSummaryDTO[]): ProblemSummaryDTO | null {
  if (problems.length === 0) return null;
  const now = new Date();
  const dayIndex = Math.floor(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) /
      86_400_000,
  );
  return problems[dayIndex % problems.length] ?? null;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStatsDTO | null>(null);
  const [insights, setInsights] = useState<UserInsightsDTO | null>(null);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryItemDTO[]>([]);
  const [problems, setProblems] = useState<ProblemSummaryDTO[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    Promise.all([
      historyApi.getStats(),
      historyApi.listMatches({ page: 1, limit: 5 }),
      historyApi.getInsights().catch(() => null),
      battleApi.listProblems().catch(() => ({ problems: [] })),
    ])
      .then(([statsRes, matchesRes, insightsRes, problemsRes]) => {
        if (cancelled) return;
        setStats(statsRes.stats);
        setRecentMatches(matchesRes.matches);
        setInsights(insightsRes?.insights ?? null);
        setProblems(problemsRes.problems);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load dashboard statistics.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user]);

  const dailyProblem = useMemo(() => getDailyProblem(problems), [problems]);
  const recommendedProblems = useMemo(
    () =>
      problems
        .filter((p) => p.id !== dailyProblem?.id)
        .slice(0, 3),
    [problems, dailyProblem?.id],
  );

  if (!user) {
    return null;
  }

  const initial = user.username.slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Welcome Header */}
        <section className="flex flex-col gap-5 border-b border-border-subtle pb-8 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-accent/40 bg-accent-muted font-mono text-lg font-semibold text-accent"
            >
              {initial}
            </div>
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-accent">
                Player Command Center
              </p>
              <h1 className="mt-0.5 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                Welcome, {user.username}
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Launch a private 1v1 duel, explore problems, and track verified
                match progress.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-success/30 bg-success/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Session active
            </span>
            {insights && insights.activeStreakDays > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 font-mono text-xs font-medium text-amber-300 tabular-nums">
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                {insights.activeStreakDays}d streak
              </span>
            )}
          </div>
        </section>

        {/* Primary Actions */}
        <section
          className="mt-7 grid gap-4 sm:grid-cols-3"
          aria-label="Room actions"
        >
          <div className="flex flex-col justify-between rounded-lg border border-border-strong bg-surface p-5">
            <div>
              <div className="flex items-center gap-2">
                <PlusSquare
                  className="h-4 w-4 text-accent"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-semibold text-white">
                  Create Battle Room
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Start a private 1v1 arena and share an 8-character invite code.
              </p>
            </div>
            <div className="mt-4">
              <Link to="/rooms/create">
                <Button type="button" size="sm">
                  Create room
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border-subtle bg-surface p-5">
            <div>
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  Join Battle Room
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Enter an opponent&apos;s invite code to jump into their lobby.
              </p>
            </div>
            <div className="mt-4">
              <Link to="/rooms/join">
                <Button variant="secondary" type="button" size="sm">
                  Join with code
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border-subtle bg-surface p-5">
            <div>
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">
                  Explore Problems
                </h2>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                Browse the problem bank, inspect examples, and review starter
                code.
              </p>
            </div>
            <div className="mt-4">
              <Link to="/problems">
                <Button variant="secondary" type="button" size="sm">
                  Open Practice Hub
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Competitive Overview */}
        <section aria-label="Match statistics" className="mt-8">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2 className="text-base font-semibold text-white">
              Your performance
            </h2>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-3 rounded-md border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-red-300"
            >
              {error}
            </p>
          )}

          {isLoading ? (
            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg border border-border-subtle bg-surface"
                />
              ))}
            </div>
          ) : (
            <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">
                  Finished battles
                </dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                  {stats?.finishedMatches ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Wins</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
                  {stats?.wins ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Losses</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-red-300 tabular-nums">
                  {stats?.losses ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Win rate</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-white tabular-nums">
                  {stats?.winRate ?? 0}%
                </dd>
              </div>
              <div className="col-span-2 rounded-lg border border-border-subtle bg-surface p-4 lg:col-span-1">
                <dt className="text-xs font-medium text-slate-400">
                  Problems solved
                </dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-accent tabular-nums">
                  {insights?.solvedProblemsCount ?? 0}
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Main Content Grid */}
        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {/* Recent Matches */}
          <section
            aria-label="Recent matches"
            className="rounded-lg border border-border-subtle bg-surface lg:col-span-2"
          >
            <div className="flex items-center justify-between border-b border-border-subtle px-5 py-4">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Recent matches
                </h2>
              </div>
              <Link
                to="/history"
                className="text-xs font-medium text-accent hover:underline"
              >
                View all
              </Link>
            </div>

            {isLoading ? (
              <div className="space-y-3 p-5">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-12 animate-pulse rounded-md bg-canvas"
                  />
                ))}
              </div>
            ) : recentMatches.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm text-slate-400">
                  No matches yet. Create a room or join a friend to start your
                  first battle.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border-subtle">
                {recentMatches.map((item) => (
                  <Link
                    key={item.id}
                    to={getMatchLink(item)}
                    className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 text-xs transition-colors hover:bg-surface-elevated"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <MatchOutcomePill item={item} />
                      <span className="truncate font-medium text-white">
                        {item.problem?.title ?? `Room ${item.roomCode}`}
                      </span>
                      {item.problem && (
                        <DifficultyBadge difficulty={item.problem.difficulty} />
                      )}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-slate-400">
                      <span>
                        {item.opponent
                          ? `vs ${item.opponent.username}`
                          : 'Waiting'}
                      </span>
                      {item.durationMs != null && (
                        <span className="tabular-nums">
                          {formatMsAsMMSS(item.durationMs)}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Featured Daily Problem & Recommended */}
          <section className="space-y-6">
            <div className="rounded-lg border border-border-subtle bg-surface p-5">
              <div className="flex items-center gap-2">
                <CalendarDays
                  className="h-4 w-4 text-accent"
                  aria-hidden="true"
                />
                <h2 className="text-sm font-semibold text-white">
                  Daily featured problem
                </h2>
              </div>
              {dailyProblem ? (
                <div className="mt-3 rounded-md border border-border-subtle bg-canvas p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">
                      {dailyProblem.title}
                    </h3>
                    <DifficultyBadge difficulty={dailyProblem.difficulty} />
                  </div>
                  <p className="mt-2 font-mono text-[11px] text-slate-400">
                    {dailyProblem.timeLimitMs} ms · {dailyProblem.memoryLimitMb}{' '}
                    MB
                  </p>
                  <Link
                    to={`/problems?slug=${encodeURIComponent(dailyProblem.slug)}`}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                  >
                    Inspect problem
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-400">
                  No problems currently available.
                </p>
              )}

              {recommendedProblems.length > 0 && (
                <div className="mt-4 space-y-2">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    More from the bank
                  </p>
                  {recommendedProblems.map((p) => (
                    <Link
                      key={p.id}
                      to={`/problems?slug=${encodeURIComponent(p.slug)}`}
                      className="flex items-center justify-between gap-2 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs transition hover:border-slate-600"
                    >
                      <span className="truncate text-slate-200">{p.title}</span>
                      <DifficultyBadge difficulty={p.difficulty} />
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {insights && insights.milestones.length > 0 && (
              <div className="rounded-lg border border-border-subtle bg-surface p-5">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-accent" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-white">
                    Earned milestones
                  </h2>
                </div>
                <ul className="mt-3 space-y-2">
                  {insights.milestones.slice(0, 3).map((m) => (
                    <li
                      key={m.id}
                      className="rounded-md border border-border-subtle bg-canvas px-3 py-2"
                    >
                      <p className="text-xs font-medium text-emerald-300">
                        {m.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {m.description}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>

        {/* Real Activity Calendar */}
        {insights && (
          <section
            aria-label="Activity calendar"
            className="mt-8 rounded-lg border border-border-subtle bg-surface p-5 sm:p-6"
          >
            <h2 className="mb-4 text-base font-semibold text-white">
              Activity calendar
            </h2>
            <ActivityHeatmap
              days={insights.activityDays}
              activeStreakDays={insights.activeStreakDays}
              longestStreakDays={insights.longestStreakDays}
            />
          </section>
        )}
      </main>
    </div>
  );
}
