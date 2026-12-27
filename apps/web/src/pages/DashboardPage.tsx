import type { MatchHistoryItemDTO } from '@code-battle-arena/shared';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  History,
  KeyRound,
  PlusSquare,
  Trophy,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';
import { DifficultyBadge } from '../features/battle/VerdictBadge';
import { formatMsAsMMSS } from '../hooks/useServerTimer';
import { ApiClientError } from '../services/api';
import { historyApi } from '../services/history';
import type { UserStatsDTO } from '@code-battle-arena/shared';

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

export function DashboardPage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStatsDTO | null>(null);
  const [recentMatches, setRecentMatches] = useState<MatchHistoryItemDTO[]>([]);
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
    ])
      .then(([statsRes, matchesRes]) => {
        if (cancelled) return;
        setStats(statsRes.stats);
        setRecentMatches(matchesRes.matches);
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

  if (!user) {
    return null;
  }

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 border-b border-border-subtle pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-accent">
              Authenticated Workspace
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Welcome, {user.username}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Create a private 1v1 room, compete in real time, and review your
              verified match history.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-md border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Session active
          </div>
        </div>

        {/* Private 1v1 Room Actions */}
        <section
          className="mt-8 grid gap-4 sm:grid-cols-2"
          aria-label="Room actions"
        >
          <div className="flex flex-col justify-between rounded-lg border border-border-strong bg-surface p-6">
            <div>
              <div className="flex items-center gap-2.5">
                <PlusSquare
                  className="h-4 w-4 text-accent"
                  aria-hidden="true"
                />
                <h2 className="text-base font-semibold text-white">
                  Create Battle Room
                </h2>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                Open a private 1v1 room and share an invite code or link with
                your opponent.
              </p>
            </div>
            <div className="mt-5">
              <Link to="/rooms/create">
                <Button type="button">
                  Create room
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border-strong bg-surface p-6">
            <div>
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Join Battle Room
                </h2>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                Enter an 8-character invite code from another player to enter
                their waiting room.
              </p>
            </div>
            <div className="mt-5">
              <Link to="/rooms/join">
                <Button variant="secondary" type="button">
                  Join with code
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Real Match Statistics */}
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
            <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-24 animate-pulse rounded-lg border border-border-subtle bg-surface"
                />
              ))}
            </div>
          ) : (
            <dl className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">
                  Finished battles
                </dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-white">
                  {stats?.finishedMatches ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Wins</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-emerald-300">
                  {stats?.wins ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Losses</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-red-300">
                  {stats?.losses ?? 0}
                </dd>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <dt className="text-xs font-medium text-slate-400">Win rate</dt>
                <dd className="mt-2 font-mono text-2xl font-semibold text-white">
                  {stats?.winRate ?? 0}%
                </dd>
              </div>
            </dl>
          )}
        </section>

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
                        <span>{formatMsAsMMSS(item.durationMs)}</span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </section>

          {/* Supported languages + Quick guide */}
          <section className="space-y-6">
            <div className="rounded-lg border border-border-subtle bg-surface p-6">
              <div className="flex items-center gap-2.5">
                <Code2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Supported languages
                </h2>
              </div>
              <div className="mt-4 space-y-2.5">
                <div className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-4 py-2.5">
                  <span className="font-mono text-sm text-slate-100">
                    Python 3
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    PYTHON3
                  </span>
                </div>
                <div className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-4 py-2.5">
                  <span className="font-mono text-sm text-slate-100">
                    C++17
                  </span>
                  <span className="font-mono text-xs text-slate-500">
                    CPP17
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-border-subtle bg-surface p-6">
              <h2 className="text-sm font-semibold text-white">How it works</h2>
              <ol className="mt-3 list-decimal space-y-2 pl-4 text-xs text-slate-400">
                <li>Create a private room and share the 8-character code.</li>
                <li>Both players mark ready to start the 5s countdown.</li>
                <li>
                  First eligible submission passing all hidden tests within 15
                  minutes wins.
                </li>
              </ol>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
