import type { UserStatsDTO } from '@code-battle-arena/shared';
import { History, User } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError } from '../services/api';
import { historyApi } from '../services/history';

export function ProfilePage() {
  const { user } = useAuth();
  const [stats, setStats] = useState<UserStatsDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    historyApi
      .getStats()
      .then((res) => {
        if (!cancelled) setStats(res.stats);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load account statistics.',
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

  const joinedDate = new Date(user.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-col gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-border-strong bg-surface text-accent">
              <User className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-mono text-2xl font-semibold text-white">
                {user.username}
              </h1>
              <p className="text-xs text-slate-400">Member since {joinedDate}</p>
            </div>
          </div>

          <Link to="/history">
            <Button variant="secondary" size="sm">
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              View match history
            </Button>
          </Link>
        </div>

        <section
          aria-label="Account details"
          className="mt-8 rounded-lg border border-border-subtle bg-surface p-6"
        >
          <h2 className="text-base font-semibold text-white">
            Account details
          </h2>
          <dl className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <dt className="text-xs font-medium text-slate-500">Username</dt>
              <dd className="mt-1 break-all font-mono text-sm text-slate-100">
                {user.username}
              </dd>
            </div>
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <dt className="text-xs font-medium text-slate-500">Email</dt>
              <dd className="mt-1 break-all text-sm text-slate-100">
                {user.email}
              </dd>
            </div>
            <div className="rounded-md border border-border-subtle bg-canvas p-4 sm:col-span-2">
              <dt className="text-xs font-medium text-slate-500">Account ID</dt>
              <dd className="mt-1 break-all font-mono text-xs text-slate-300">
                {user.id}
              </dd>
            </div>
          </dl>
        </section>

        <section
          aria-label="Lifetime statistics"
          className="mt-6 rounded-lg border border-border-subtle bg-surface p-6"
        >
          <h2 className="text-base font-semibold text-white">
            Lifetime statistics
          </h2>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-red-300"
            >
              {error}
            </p>
          )}

          {isLoading ? (
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 animate-pulse rounded-md bg-canvas"
                />
              ))}
            </div>
          ) : (
            <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Finished matches</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-white">
                  {stats?.finishedMatches ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Wins</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-emerald-300">
                  {stats?.wins ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Losses</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-red-300">
                  {stats?.losses ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Draws</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-slate-200">
                  {stats?.draws ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Submissions</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-white">
                  {stats?.totalSubmissions ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Accepted</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-emerald-300">
                  {stats?.acceptedSubmissions ?? 0}
                </dd>
              </div>
            </dl>
          )}
        </section>
      </main>
    </div>
  );
}
