import type { MatchHistoryItemDTO } from '@code-battle-arena/shared';
import { ChevronLeft, ChevronRight, History } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { DifficultyBadge } from '../features/battle/VerdictBadge';
import { formatMsAsMMSS } from '../hooks/useServerTimer';
import { ApiClientError } from '../services/api';
import { historyApi } from '../services/history';

type OutcomeFilter = '' | 'WIN' | 'LOSS' | 'DRAW';

function getMatchLink(item: MatchHistoryItemDTO): string {
  if (item.status === 'FINISHED') return `/matches/${item.id}/results`;
  if (item.status === 'LIVE') return `/battle/${item.id}`;
  return `/rooms/${item.id}`;
}

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function HistoryPage() {
  const [matches, setMatches] = useState<MatchHistoryItemDTO[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [outcome, setOutcome] = useState<OutcomeFilter>('');
  const [status, setStatus] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    historyApi
      .listMatches({
        page,
        limit: 10,
        outcome: outcome || undefined,
        status: !outcome && status ? status : undefined,
      })
      .then((res) => {
        if (cancelled) return;
        setMatches(res.matches);
        setTotalPages(res.pagination.totalPages);
        setTotal(res.pagination.total);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load match history.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, outcome, status]);

  const handleOutcomeChange = (next: OutcomeFilter) => {
    setOutcome(next);
    if (next) setStatus('');
    setPage(1);
  };

  const handleStatusChange = (next: string) => {
    setStatus(next);
    if (next) setOutcome('');
    setPage(1);
  };

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-accent" aria-hidden="true" />
              <h1 className="text-2xl font-semibold tracking-tight text-white">
                Match history
              </h1>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {total} {total === 1 ? 'match' : 'matches'} recorded on your
              account.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="text-xs text-slate-400">
              <span className="sr-only">Filter by outcome</span>
              <select
                aria-label="Filter by outcome"
                value={outcome}
                onChange={(e) =>
                  handleOutcomeChange(e.target.value as OutcomeFilter)
                }
                className="rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-slate-100 focus:border-accent focus:outline-none"
              >
                <option value="">All outcomes</option>
                <option value="WIN">Wins</option>
                <option value="LOSS">Losses</option>
                <option value="DRAW">Draws</option>
              </select>
            </label>

            <label className="text-xs text-slate-400">
              <span className="sr-only">Filter by status</span>
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => handleStatusChange(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-slate-100 focus:border-accent focus:outline-none"
              >
                <option value="">All statuses</option>
                <option value="FINISHED">Finished</option>
                <option value="LIVE">Live</option>
                <option value="WAITING">Waiting</option>
                <option value="EXPIRED">Expired</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </label>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-6 rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-red-300"
          >
            {error}
          </p>
        )}

        <section
          aria-label="Match list"
          className="mt-6 overflow-hidden rounded-lg border border-border-subtle bg-surface"
        >
          {isLoading ? (
            <div className="space-y-3 p-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="h-14 animate-pulse rounded-md bg-canvas"
                />
              ))}
            </div>
          ) : matches.length === 0 ? (
            <div className="px-5 py-14 text-center">
              <p className="text-sm text-slate-400">
                No matches match the selected filters.
              </p>
              <Link to="/rooms/create" className="mt-4 inline-block">
                <Button variant="secondary" size="sm">
                  Create a room
                </Button>
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {matches.map((item) => {
                const badgeClass =
                  item.outcome === 'WIN'
                    ? 'border-success/40 bg-success/10 text-emerald-300'
                    : item.outcome === 'LOSS'
                      ? 'border-danger/40 bg-danger/10 text-red-300'
                      : item.outcome === 'DRAW'
                        ? 'border-border-strong bg-surface-elevated text-slate-300'
                        : 'border-accent/30 bg-accent-muted text-accent';

                return (
                  <Link
                    key={item.id}
                    to={getMatchLink(item)}
                    className="flex flex-col gap-2 px-4 py-3.5 text-xs transition-colors hover:bg-surface-elevated sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                      <span
                        className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeClass}`}
                      >
                        {item.outcome ?? item.status}
                      </span>
                      <span className="truncate font-medium text-white">
                        {item.problem?.title ?? `Room ${item.roomCode}`}
                      </span>
                      {item.problem && (
                        <DifficultyBadge difficulty={item.problem.difficulty} />
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-slate-400">
                      <span>
                        {item.opponent
                          ? `vs ${item.opponent.username}`
                          : 'No opponent'}
                      </span>
                      <span>
                        {item.myBestPassed}/{item.myBestTotal}
                      </span>
                      <span>
                        {item.durationMs != null
                          ? formatMsAsMMSS(item.durationMs)
                          : '—'}
                      </span>
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between text-xs text-slate-400">
            <span className="font-mono">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
