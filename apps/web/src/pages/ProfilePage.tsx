import type {
  UserInsightsDTO,
  UserStatsDTO,
} from '@code-battle-arena/shared';
import {
  Award,
  Code2,
  Eye,
  EyeOff,
  History,
  Settings,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActivityHeatmap } from '../components/ActivityHeatmap';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';
import { usePreferences } from '../features/preferences/usePreferences';
import { ApiClientError } from '../services/api';
import { historyApi } from '../services/history';

export function ProfilePage() {
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const [stats, setStats] = useState<UserStatsDTO | null>(null);
  const [insights, setInsights] = useState<UserInsightsDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    Promise.all([
      historyApi.getStats(),
      historyApi.getInsights().catch(() => null),
    ])
      .then(([statsRes, insightsRes]) => {
        if (cancelled) return;
        setStats(statsRes.stats);
        setInsights(insightsRes?.insights ?? null);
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
  const initial = user.username.slice(0, 1).toUpperCase();

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        {/* Player Identity Header */}
        <section className="flex flex-col gap-5 border-b border-border-subtle pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div
              aria-hidden="true"
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-accent/40 bg-accent-muted font-mono text-2xl font-semibold text-accent"
            >
              {initial}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-mono text-2xl font-semibold text-white">
                  {user.username}
                </h1>
                <span
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                    preferences.profilePublic
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                      : 'border-slate-700 bg-slate-800 text-slate-300'
                  }`}
                >
                  {preferences.profilePublic ? (
                    <>
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      Public profile
                    </>
                  ) : (
                    <>
                      <EyeOff className="h-3 w-3" aria-hidden="true" />
                      Private profile
                    </>
                  )}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Member since {joinedDate}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/settings">
              <Button variant="secondary" size="sm">
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Settings
              </Button>
            </Link>
            <Link to="/history">
              <Button variant="secondary" size="sm">
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                View match history
              </Button>
            </Link>
          </div>
        </section>

        {/* Account Details */}
        <section
          aria-label="Account details"
          className="mt-7 rounded-lg border border-border-subtle bg-surface p-6"
        >
          <h2 className="text-base font-semibold text-white">
            Account details
          </h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <dt className="text-xs font-medium text-slate-500">Username</dt>
              <dd className="mt-1 break-all font-mono text-sm text-slate-100">
                {user.username}
              </dd>
            </div>
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <dt className="text-xs font-medium text-slate-500">
                Email (private — never exposed publicly)
              </dt>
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

        {/* Lifetime Statistics */}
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
                <dd className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                  {stats?.finishedMatches ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Wins</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-emerald-300 tabular-nums">
                  {stats?.wins ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Losses</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-red-300 tabular-nums">
                  {stats?.losses ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Draws</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-slate-200 tabular-nums">
                  {stats?.draws ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Submissions</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                  {stats?.totalSubmissions ?? 0}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs text-slate-400">Accepted</dt>
                <dd className="mt-1 font-mono text-lg font-semibold text-emerald-300 tabular-nums">
                  {stats?.acceptedSubmissions ?? 0}
                </dd>
              </div>
            </dl>
          )}
        </section>

        {/* Language & Difficulty Breakdown + Milestones */}
        {insights && (
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border border-border-subtle bg-surface p-6">
              <div className="flex items-center gap-2">
                <Code2 className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Language &amp; difficulty breakdown
                </h2>
              </div>

              <div className="mt-4 space-y-2.5">
                {insights.languageBreakdown.map((entry) => (
                  <div
                    key={entry.language}
                    className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-4 py-2.5 text-xs"
                  >
                    <span className="font-mono font-medium text-slate-100">
                      {entry.language === 'PYTHON3' ? 'Python 3' : 'C++17'}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {entry.accepted} accepted / {entry.submissions} submitted
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2">
                {insights.difficultyBreakdown.map((d) => (
                  <div
                    key={d.difficulty}
                    className="rounded-md border border-border-subtle bg-canvas p-3 text-center"
                  >
                    <p className="text-[11px] font-medium text-slate-400">
                      {d.difficulty}
                    </p>
                    <p className="mt-1 font-mono text-lg font-semibold text-white tabular-nums">
                      {d.solved}
                    </p>
                    <p className="text-[10px] text-slate-500">solved</p>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-border-subtle bg-surface p-6">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Earned milestones
                </h2>
              </div>
              {insights.milestones.length === 0 ? (
                <p className="mt-4 text-xs text-slate-400">
                  Complete matches and pass hidden tests to unlock verified
                  milestones.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {insights.milestones.map((m) => (
                    <li
                      key={m.id}
                      className="rounded-md border border-emerald-500/25 bg-emerald-500/5 px-4 py-2.5"
                    >
                      <p className="text-xs font-semibold text-emerald-300">
                        {m.title}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-400">
                        {m.description}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* Activity Heatmap */}
        {insights && (
          <section
            aria-label="Activity timeline"
            className="mt-6 rounded-lg border border-border-subtle bg-surface p-6"
          >
            <h2 className="mb-4 text-base font-semibold text-white">
              Activity timeline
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
