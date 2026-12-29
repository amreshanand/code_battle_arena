import type {
  AdminOverviewDTO,
  AdminSubmissionInspectDTO,
  AdminSubmissionListItemDTO,
  AdminUserDetailDTO,
} from '@code-battle-arena/shared';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  LogOut,
  Search,
  Server,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { adminApi } from '../../services/admin';
import { ApiClientError } from '../../services/api';
import { exportRowsToCsv } from '../../utils/exportCsv';
import { Button } from '../ui/Button';
import { AdminUserSessionsSection } from './AdminPowerTools';

const VERDICT_BADGE: Record<string, string> = {
  ACCEPTED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  WRONG_ANSWER: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
  TIME_LIMIT_EXCEEDED: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  MEMORY_LIMIT_EXCEEDED: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  COMPILATION_ERROR: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  RUNTIME_ERROR: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  JUDGE_ERROR: 'border-slate-600 bg-slate-800 text-slate-300',
  QUEUED: 'border-slate-700 bg-slate-800/60 text-slate-300',
  JUDGING: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
};

export function AdminRuntimeCard({
  overview,
  onCleanupTokens,
  cleanupLoading,
  cleanupMessage,
}: {
  overview: AdminOverviewDTO;
  onCleanupTokens: () => void;
  cleanupLoading: boolean;
  cleanupMessage: string | null;
}) {
  const runtime = overview.runtime;
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
          <Server className="h-4 w-4 text-accent" aria-hidden="true" />
          System Runtime &amp; Controls
        </h2>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          isLoading={cleanupLoading}
          onClick={onCleanupTokens}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Clean expired tokens
        </Button>
      </div>

      {cleanupMessage && (
        <p role="status" className="mt-3 text-xs text-emerald-400">
          {cleanupMessage}
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Database</p>
          <p className="mt-1 font-mono font-semibold text-emerald-400">
            {runtime?.database ?? 'connected'}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Judge Provider</p>
          <p className="mt-1 font-mono font-semibold text-white">
            {runtime?.judgeProvider ?? '—'}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Email Provider</p>
          <p className="mt-1 font-mono font-semibold text-white">
            {runtime?.emailProvider ?? '—'}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Active Sessions</p>
          <p className="mt-1 font-mono font-semibold text-white tabular-nums">
            {overview.sessions?.active ?? 0}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Verified Users</p>
          <p className="mt-1 font-mono font-semibold text-emerald-400 tabular-nums">
            {overview.users.verified ?? 0}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Unverified Users</p>
          <p className="mt-1 font-mono font-semibold text-amber-300 tabular-nums">
            {overview.users.unverified ?? 0}
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Match Duration</p>
          <p className="mt-1 font-mono font-semibold text-white tabular-nums">
            {runtime?.matchDurationMinutes ?? 15}m / {runtime?.countdownSeconds ?? 5}s
          </p>
        </div>
        <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
          <p className="text-slate-400">Rate Limits (Auth / Judge)</p>
          <p className="mt-1 font-mono font-semibold text-white tabular-nums">
            {runtime?.rateLimitAuthMax ?? 20} / {runtime?.rateLimitJudgeMax ?? 30}
          </p>
        </div>
      </div>
    </div>
  );
}

export function AdminSubmissionsTab() {
  const [items, setItems] = useState<AdminSubmissionListItemDTO[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [verdict, setVerdict] = useState('');
  const [language, setLanguage] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<AdminSubmissionInspectDTO | null>(
    null,
  );
  const [inspectLoading, setInspectLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareData, setCompareData] = useState<
    [AdminSubmissionInspectDTO, AdminSubmissionInspectDTO] | null
  >(null);
  const [rejudgeNotice, setRejudgeNotice] = useState<string | null>(null);

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1]!, id];
      return [...prev, id];
    });
  };

  const handleOpenDiff = async () => {
    if (compareIds.length !== 2) return;
    setInspectLoading(true);
    setError(null);
    try {
      const [a, b] = await Promise.all([
        adminApi.getSubmission(compareIds[0]!),
        adminApi.getSubmission(compareIds[1]!),
      ]);
      setCompareData([a.submission, b.submission]);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Unable to load diff.',
      );
    } finally {
      setInspectLoading(false);
    }
  };

  const handleRejudge = async (id: string) => {
    setInspectLoading(true);
    setError(null);
    setRejudgeNotice(null);
    try {
      await adminApi.rejudgeSubmission(id);
      setRejudgeNotice('Submission re-queued for judging.');
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Re-judge failed.',
      );
    } finally {
      setInspectLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    adminApi
      .listSubmissions({
        page,
        limit: 20,
        verdict: verdict || undefined,
        language: language || undefined,
        search: appliedSearch || undefined,
      })
      .then((res) => {
        if (!active) return;
        setItems(res.submissions);
        setTotalPages(res.pagination.totalPages);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load submissions.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, verdict, language, appliedSearch]);

  const handleInspect = async (id: string) => {
    setInspectLoading(true);
    setError(null);
    try {
      const res = await adminApi.getSubmission(id);
      setInspecting(res.submission);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to inspect submission.',
      );
    } finally {
      setInspectLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!inspecting) return;
    try {
      await navigator.clipboard.writeText(inspecting.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setAppliedSearch(searchInput.trim());
          }}
          className="flex flex-1 flex-wrap items-center gap-2"
        >
          <div className="relative min-w-[200px] flex-1">
            <Search
              className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search user, problem, or room code"
              className="w-full rounded-md border border-slate-700 bg-slate-950 py-1.5 pl-8 pr-3 text-sm text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
            />
          </div>
          <select
            aria-label="Filter submissions by verdict"
            value={verdict}
            onChange={(e) => {
              setPage(1);
              setVerdict(e.target.value);
            }}
            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
          >
            <option value="">All verdicts</option>
            <option value="ACCEPTED">ACCEPTED</option>
            <option value="WRONG_ANSWER">WRONG_ANSWER</option>
            <option value="TIME_LIMIT_EXCEEDED">TIME_LIMIT_EXCEEDED</option>
            <option value="RUNTIME_ERROR">RUNTIME_ERROR</option>
            <option value="COMPILATION_ERROR">COMPILATION_ERROR</option>
            <option value="JUDGE_ERROR">JUDGE_ERROR</option>
          </select>
          <select
            aria-label="Filter submissions by language"
            value={language}
            onChange={(e) => {
              setPage(1);
              setLanguage(e.target.value);
            }}
            className="rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-white"
          >
            <option value="">All languages</option>
            <option value="PYTHON3">Python 3</option>
            <option value="CPP17">C++17</option>
          </select>
          <Button type="submit" size="sm" variant="secondary">
            Search
          </Button>
        </form>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={compareIds.length !== 2 || inspectLoading}
          onClick={() => void handleOpenDiff()}
        >
          Compare diff ({compareIds.length}/2)
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={items.length === 0}
          onClick={() =>
            exportRowsToCsv(
              'admin-submissions.csv',
              [
                'ID',
                'User',
                'Room',
                'Problem',
                'Language',
                'Verdict',
                'Passed',
                'Total',
                'RuntimeMs',
                'MemoryKb',
                'ReceivedAt',
              ],
              items.map((s) => [
                s.id,
                s.username,
                s.roomCode,
                s.problemTitle ?? '',
                s.language,
                s.verdict,
                s.passed,
                s.total,
                s.executionTime ?? '',
                s.memoryUsed ?? '',
                s.receivedAt,
              ]),
            )
          }
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export CSV
        </Button>
      </div>

      {rejudgeNotice && (
        <div
          role="status"
          className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300"
        >
          {rejudgeNotice}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-red-300"
        >
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/40">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-3 py-2.5">User</th>
              <th className="px-3 py-2.5">Problem / Room</th>
              <th className="px-3 py-2.5">Lang</th>
              <th className="px-3 py-2.5">Verdict</th>
              <th className="px-3 py-2.5">Tests</th>
              <th className="px-3 py-2.5">Time</th>
              <th className="px-3 py-2.5 text-right">Code</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                  Loading submissions...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-slate-400">
                  No submissions match the current filters.
                </td>
              </tr>
            ) : (
              items.map((s) => (
                <tr key={s.id} className="hover:bg-slate-800/30">
                  <td className="px-3 py-2.5 font-medium text-white">
                    {s.username}
                  </td>
                  <td className="px-3 py-2.5 text-slate-300">
                    <div>{s.problemTitle ?? '—'}</div>
                    <div className="font-mono text-[10px] text-slate-500">
                      {s.roomCode}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-300">
                    {s.language}
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                        VERDICT_BADGE[s.verdict] ?? VERDICT_BADGE.JUDGE_ERROR
                      }`}
                    >
                      {s.verdict}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-300">
                    {s.passed}/{s.total}
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-slate-400">
                    {s.executionTime !== null ? `${s.executionTime} ms` : '—'}
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleCompare(s.id)}
                        className={`rounded border px-1.5 py-1 text-[10px] font-medium transition ${
                          compareIds.includes(s.id)
                            ? 'border-accent bg-accent/20 text-accent'
                            : 'border-slate-700 text-slate-400 hover:text-white'
                        }`}
                      >
                        {compareIds.includes(s.id) ? 'Selected' : 'Diff'}
                      </button>
                      {s.verdict === 'JUDGE_ERROR' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={inspectLoading}
                          onClick={() => void handleRejudge(s.id)}
                        >
                          Re-judge
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={inspectLoading}
                        onClick={() => void handleInspect(s.id)}
                      >
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Inspect
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <span className="text-slate-400 tabular-nums">
            Page {page} of {totalPages}
          </span>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </Button>
        </div>
      )}

      {inspecting && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inspect submission code"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={() => setInspecting(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-slate-700 bg-surface p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {inspecting.username} — {inspecting.problemTitle ?? 'Match'}
                </h3>
                <p className="mt-0.5 font-mono text-xs text-slate-400">
                  {inspecting.language} · {inspecting.verdict} ·{' '}
                  {inspecting.passed}/{inspecting.total} tests ·{' '}
                  {inspecting.executionTime !== null
                    ? `${inspecting.executionTime} ms`
                    : '—'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy
                    </>
                  )}
                </Button>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setInspecting(null)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {inspecting.errorMessage && (
              <pre className="mt-3 overflow-x-auto rounded border border-danger/30 bg-danger/10 p-3 font-mono text-xs text-red-300">
                {inspecting.errorMessage}
              </pre>
            )}

            <pre className="mt-3 max-h-[55vh] overflow-auto rounded border border-slate-800 bg-slate-950 p-4 font-mono text-xs text-slate-200">
              {inspecting.code}
            </pre>
          </div>
        </div>
      )}

      {compareData && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compare two submissions"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setCompareData(null)}
        >
          <div
            className="max-h-[85vh] w-full max-w-5xl overflow-y-auto rounded-lg border border-slate-700 bg-surface p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-semibold text-white">
                Side-by-Side Submission Diff
              </h3>
              <button
                type="button"
                aria-label="Close diff modal"
                onClick={() => setCompareData(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {compareData.map((entry, idx) => {
                const otherLines = compareData[idx === 0 ? 1 : 0]!.code.split('\n');
                return (
                  <div
                    key={entry.id}
                    className="rounded border border-slate-800 bg-slate-950 p-3"
                  >
                    <p className="mb-2 font-mono text-[11px] text-slate-300">
                      {entry.username} · {entry.language} · {entry.verdict}
                    </p>
                    <div className="max-h-[55vh] overflow-auto font-mono text-[11px]">
                      {entry.code.split('\n').map((line, lineIdx) => {
                        const differs = otherLines[lineIdx] !== line;
                        return (
                          <div
                            key={lineIdx}
                            className={`flex gap-2 whitespace-pre px-1 ${
                              differs
                                ? 'bg-amber-500/15 text-amber-200'
                                : 'text-slate-300'
                            }`}
                          >
                            <span className="w-6 shrink-0 select-none text-right text-slate-600">
                              {lineIdx + 1}
                            </span>
                            <span>{line || ' '}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminUserDetailModal({
  user,
  onClose,
  onRevokeSessions,
  onVerifyEmail,
  busy,
}: {
  user: AdminUserDetailDTO;
  onClose: () => void;
  onRevokeSessions: (userId: string) => void;
  onVerifyEmail: (userId: string) => void;
  busy: boolean;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Inspect user ${user.username}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-700 bg-surface p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-white">
              {user.username}
            </h3>
            <p className="text-xs text-slate-400">{user.email}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-slate-200">
                {user.role}
              </span>
              {user.isSuspended && (
                <span className="inline-flex items-center gap-1 rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-rose-300">
                  <ShieldAlert className="h-3 w-3" />
                  Suspended
                </span>
              )}
              {user.emailVerifiedAt ? (
                <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" />
                  Verified
                </span>
              ) : (
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-amber-300">
                  Unverified
                </span>
              )}
              <span className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-slate-300">
                {user.activeSessionCount ?? 0} active sessions
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => onRevokeSessions(user.id)}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            Force sign-out all sessions
          </Button>
          {!user.emailVerifiedAt && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() => onVerifyEmail(user.id)}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Mark email verified
            </Button>
          )}
        </div>

        <div className="mt-5 space-y-4 text-xs">
          <div>
            <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-400">
              Recent Matches ({user.matchCount} total)
            </h4>
            {user.recentMatches.length === 0 ? (
              <p className="text-slate-500">No matches yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {user.recentMatches.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2"
                  >
                    <span className="text-slate-200">
                      <span className="font-mono text-slate-400">
                        {m.roomCode}
                      </span>{' '}
                      · {m.problemTitle ?? '—'}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {m.status}
                      {m.isWinner ? ' · WIN' : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h4 className="mb-2 font-semibold uppercase tracking-wider text-slate-400">
              Recent Submissions ({user.submissionCount} total)
            </h4>
            {user.recentSubmissions.length === 0 ? (
              <p className="text-slate-500">No submissions yet.</p>
            ) : (
              <ul className="space-y-1.5">
                {user.recentSubmissions.map((s) => (
                  <li
                    key={s.id}
                    className="flex items-center justify-between rounded border border-slate-800 bg-slate-950/60 px-3 py-2"
                  >
                    <span className="text-slate-200">
                      {s.problemTitle ?? '—'} ·{' '}
                      <span className="font-mono text-slate-400">
                        {s.language}
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-300">
                      {s.verdict} ({s.passed}/{s.total})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <AdminUserSessionsSection userId={user.id} />
        </div>
      </div>
    </div>
  );
}
