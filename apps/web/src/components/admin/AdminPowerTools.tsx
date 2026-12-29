import type {
  AdminAnalyticsDTO,
  AdminDryRunResultDTO,
  AdminProblemDetailDTO,
  AdminUserSessionDTO,
  Language,
} from '@code-battle-arena/shared';
import {
  BarChart3,
  Copy,
  Download,
  KeyRound,
  Play,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { adminApi } from '../../services/admin';
import { ApiClientError } from '../../services/api';
import { Button } from '../ui/Button';

export function AdminAnalyticsPanel() {
  const [analytics, setAnalytics] = useState<AdminAnalyticsDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    adminApi
      .getAnalytics()
      .then((res) => {
        if (active) setAnalytics(res.analytics);
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiClientError
              ? err.message
              : 'Unable to load analytics.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-lg border border-danger/40 bg-danger/10 p-4 text-xs text-red-300"
      >
        {error}
      </div>
    );
  }

  if (!analytics) {
    return (
      <div className="rounded-lg border border-slate-800 bg-slate-900/40 p-5 text-xs text-slate-400">
        Loading platform analytics...
      </div>
    );
  }

  const maxVerdict = Math.max(
    1,
    ...analytics.verdictBreakdown.map((v) => v.count),
  );
  const totalLang = Math.max(
    1,
    analytics.languageBreakdown.reduce((acc, l) => acc + l.count, 0),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
            <BarChart3 className="h-4 w-4 text-accent" aria-hidden="true" />
            Growth (7d vs 30d)
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-slate-400">Last 7 days</p>
              <p className="mt-1 font-mono text-white">
                {analytics.window7d.newUsers} users ·{' '}
                {analytics.window7d.matches} matches
              </p>
              <p className="mt-0.5 font-mono text-slate-400">
                {analytics.window7d.acceptedSubmissions}/
                {analytics.window7d.submissions} AC
              </p>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950/60 p-3">
              <p className="text-slate-400">Last 30 days</p>
              <p className="mt-1 font-mono text-white">
                {analytics.window30d.newUsers} users ·{' '}
                {analytics.window30d.matches} matches
              </p>
              <p className="mt-0.5 font-mono text-slate-400">
                {analytics.window30d.acceptedSubmissions}/
                {analytics.window30d.submissions} AC
              </p>
            </div>
          </div>

          <h4 className="mt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Language Share
          </h4>
          <div className="mt-2 space-y-2 text-xs">
            {analytics.languageBreakdown.length === 0 ? (
              <p className="text-slate-500">No submissions yet.</p>
            ) : (
              analytics.languageBreakdown.map((l) => {
                const pct = Math.round((l.count / totalLang) * 100);
                return (
                  <div key={l.language}>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-slate-200">{l.language}</span>
                      <span className="text-slate-400">
                        {l.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-800">
                      <div
                        className="h-full rounded bg-accent"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <h3 className="text-sm font-semibold text-white">
            Verdict Breakdown
          </h3>
          <div className="mt-3 space-y-2.5 text-xs">
            {analytics.verdictBreakdown.length === 0 ? (
              <p className="text-slate-500">No submissions yet.</p>
            ) : (
              analytics.verdictBreakdown.map((v) => {
                const pct = Math.round((v.count / maxVerdict) * 100);
                return (
                  <div key={v.verdict}>
                    <div className="flex justify-between font-mono text-[11px]">
                      <span className="text-slate-200">{v.verdict}</span>
                      <span className="text-slate-400">{v.count}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded bg-slate-800">
                      <div
                        className={`h-full rounded ${
                          v.verdict === 'ACCEPTED'
                            ? 'bg-emerald-500'
                            : 'bg-rose-500/80'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {analytics.problemStats.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-900/50 p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">
            Problem Acceptance Rates
          </h3>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Problem</th>
                <th className="py-2 pr-3">Difficulty</th>
                <th className="py-2 pr-3">Matches</th>
                <th className="py-2 pr-3">Submissions</th>
                <th className="py-2">AC Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {analytics.problemStats.map((p) => (
                <tr key={p.problemId}>
                  <td className="py-2 pr-3 font-medium text-white">
                    {p.title}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-300">
                    {p.difficulty}
                  </td>
                  <td className="py-2 pr-3 font-mono tabular-nums text-slate-300">
                    {p.matchCount}
                  </td>
                  <td className="py-2 pr-3 font-mono tabular-nums text-slate-300">
                    {p.acceptedCount}/{p.submissionCount}
                  </td>
                  <td className="py-2 font-mono tabular-nums text-emerald-400">
                    {p.acceptanceRate}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function AdminProblemToolsPanel({
  problem,
  onCloned,
  onTestCasesUpdated,
}: {
  problem: AdminProblemDetailDTO;
  onCloned: (cloned: AdminProblemDetailDTO) => void;
  onTestCasesUpdated: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showBulk, setShowBulk] = useState(false);
  const [bulkJson, setBulkJson] = useState('');
  const [showDryRun, setShowDryRun] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [dryLang, setDryLang] = useState<Language>('PYTHON3');
  const [dryCode, setDryCode] = useState(problem.starterCode.PYTHON3 || '');
  const [dryResult, setDryResult] = useState<AdminDryRunResultDTO | null>(null);

  const handleClone = async () => {
    setBusy(true);
    setError(null);
    setStatus(null);
    try {
      const res = await adminApi.cloneProblem(problem.id);
      setStatus(`Cloned as "${res.problem.title}" (${res.problem.slug}).`);
      onCloned(res.problem);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Clone failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportJson = () => {
    const payload = {
      testCases: problem.testCases.map((tc) => ({
        orderIndex: tc.orderIndex,
        input: tc.input,
        expectedOutput: tc.expectedOutput,
        isHidden: tc.isHidden,
        points: tc.points,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${problem.slug}-test-cases.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleBulkImport = async () => {
    setError(null);
    setStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(bulkJson);
    } catch {
      setError('Invalid JSON format.');
      return;
    }
    const list = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' &&
          parsed !== null &&
          Array.isArray((parsed as { testCases?: unknown }).testCases)
        ? (parsed as { testCases: unknown[] }).testCases
        : null;
    if (!list) {
      setError('JSON must be an array or { "testCases": [...] }.');
      return;
    }

    setBusy(true);
    try {
      const res = await adminApi.bulkImportTestCases(problem.id, {
        testCases: list as Parameters<
          typeof adminApi.bulkImportTestCases
        >[1]['testCases'],
      });
      setStatus(`Imported/updated ${res.importedCount} test case(s).`);
      setBulkJson('');
      setShowBulk(false);
      onTestCasesUpdated();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Bulk import failed.',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDryRun = async () => {
    setBusy(true);
    setError(null);
    setDryResult(null);
    try {
      const res = await adminApi.dryRunProblem(problem.id, {
        language: dryLang,
        code: dryCode,
      });
      setDryResult(res.result);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Dry run failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3 rounded-md border border-slate-800 bg-slate-950/60 p-3.5 text-xs">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => void handleClone()}
        >
          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          Clone problem
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={handleExportJson}
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Export tests JSON
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => {
            setShowBulk((v) => !v);
            setShowDryRun(false);
          }}
        >
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Bulk import JSON
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => {
            setShowDryRun((v) => !v);
            setShowBulk(false);
            setShowPreview(false);
          }}
        >
          <Play className="h-3.5 w-3.5" aria-hidden="true" />
          Dry run solution
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={() => {
            setShowPreview((v) => !v);
            setShowBulk(false);
            setShowDryRun(false);
          }}
        >
          {showPreview ? 'Hide preview' : 'Preview statement'}
        </Button>
      </div>

      {status && (
        <p role="status" className="text-emerald-400">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}

      {showBulk && (
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <textarea
            rows={5}
            value={bulkJson}
            onChange={(e) => setBulkJson(e.target.value)}
            placeholder='{"testCases": [{"orderIndex": 0, "input": "5\n1 2 3 4 5", "expectedOutput": "20", "isHidden": false, "points": 1}]}'
            className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-[11px] text-slate-200"
          />
          <Button
            type="button"
            size="sm"
            isLoading={busy}
            onClick={() => void handleBulkImport()}
          >
            Import test cases
          </Button>
        </div>
      )}

      {showPreview && (
        <div className="space-y-2 border-t border-slate-800 pt-3 text-xs text-slate-300">
          <p className="font-semibold text-white">Student View Preview</p>
          <p className="whitespace-pre-wrap rounded border border-slate-800 bg-slate-900/60 p-2.5">
            {problem.statement}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <p className="font-mono text-[10px] uppercase text-slate-500">
                Input Format
              </p>
              <p className="mt-0.5 text-slate-300">{problem.inputFormat}</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase text-slate-500">
                Output Format
              </p>
              <p className="mt-0.5 text-slate-300">{problem.outputFormat}</p>
            </div>
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase text-slate-500">
              Constraints
            </p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-300">
              {problem.constraints}
            </p>
          </div>
        </div>
      )}

      {showDryRun && (
        <div className="space-y-2 border-t border-slate-800 pt-3">
          <div className="flex items-center gap-2">
            <select
              aria-label="Dry run language"
              value={dryLang}
              onChange={(e) => {
                const next = e.target.value as Language;
                setDryLang(next);
                setDryCode(problem.starterCode[next] || '');
              }}
              className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-white"
            >
              <option value="PYTHON3">Python 3</option>
              <option value="CPP17">C++17</option>
            </select>
            <Button
              type="button"
              size="sm"
              isLoading={busy}
              onClick={() => void handleDryRun()}
            >
              Run all {problem.testCases.length} tests
            </Button>
          </div>
          <textarea
            rows={6}
            value={dryCode}
            onChange={(e) => setDryCode(e.target.value)}
            placeholder="Paste reference solution (or # __MOCK:AC__ with mock judge)"
            className="w-full rounded border border-slate-700 bg-slate-900 p-2 font-mono text-[11px] text-slate-200"
          />
          {dryResult && (
            <div className="space-y-1 rounded border border-slate-800 bg-slate-900/60 p-2.5">
              <p className="font-mono font-semibold text-white">
                {dryResult.verdict} — {dryResult.passed}/{dryResult.total} passed
                {dryResult.executionTimeMs !== null
                  ? ` (${dryResult.executionTimeMs} ms)`
                  : ''}
              </p>
              <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
                {dryResult.cases.map((c) => (
                  <div
                    key={c.orderIndex}
                    className="flex items-center justify-between font-mono text-[10px]"
                  >
                    <span className="text-slate-300">
                      #{c.orderIndex} ({c.isHidden ? 'HIDDEN' : 'PUBLIC'})
                    </span>
                    <span
                      className={
                        c.passed ? 'text-emerald-400' : 'text-rose-400'
                      }
                    >
                      {c.verdict}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function AdminUserSessionsSection({ userId }: { userId: string }) {
  const [sessions, setSessions] = useState<AdminUserSessionDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setError(null);
    adminApi
      .listUserSessions(userId)
      .then((res) => setSessions(res.sessions))
      .catch((err) =>
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load sessions.',
        ),
      )
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const handleRevokeOne = async (sessionId: string) => {
    setBusyId(sessionId);
    setError(null);
    try {
      await adminApi.revokeSingleUserSession(userId, sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Revoke failed.',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSendReset = async () => {
    setBusyId('reset');
    setResetMsg(null);
    setError(null);
    try {
      const res = await adminApi.sendUserPasswordReset(userId);
      setResetMsg(res.message);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Reset request failed.',
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-2 border-t border-slate-800 pt-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold uppercase tracking-wider text-slate-400">
          Active Sessions ({sessions.length})
        </h4>
        <div className="flex gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            isLoading={busyId === 'reset'}
            onClick={() => void handleSendReset()}
          >
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            Send password reset
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={load}
            aria-label="Refresh sessions"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {resetMsg && (
        <p role="status" className="text-emerald-400">
          {resetMsg}
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-slate-500">Loading active sessions...</p>
      ) : sessions.length === 0 ? (
        <p className="text-slate-500">No active sessions.</p>
      ) : (
        <ul className="space-y-1.5">
          {sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/60 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate font-mono text-[11px] text-slate-200">
                  {s.userAgent || 'Unknown device'}
                </p>
                <p className="font-mono text-[10px] text-slate-500">
                  IP: {s.ipAddress || '—'} · Created{' '}
                  {new Date(s.createdAt).toLocaleString()}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={busyId === s.id}
                onClick={() => void handleRevokeOne(s.id)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
