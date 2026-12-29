import type {
  MatchResultPlayerDTO,
  MatchResultsDTO,
  MatchTimelineEntryDTO,
  SubmissionCodeDTO,
} from '@code-battle-arena/shared';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Code2,
  Link2,
  Minus,
  Plus,
  RotateCcw,
  Share2,
  ShieldAlert,
  Trophy,
} from 'lucide-react';
import { useMemo, useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../features/auth/AuthContext';
import { SubmissionCodeModal } from '../features/battle/SubmissionCodeModal';
import {
  DifficultyBadge,
  VerdictBadge,
} from '../features/battle/VerdictBadge';
import { formatMsAsMMSS } from '../hooks/useServerTimer';
import { ApiClientError } from '../services/api';
import { battleApi } from '../services/battle';
import { roomsApi } from '../services/rooms';

const END_REASON_LABELS: Record<string, string> = {
  ACCEPTED_SOLUTION: 'Solved with all test cases passed',
  TIMEOUT_PROGRESS: 'Time expired — higher test score won',
  TIMEOUT_DRAW: 'Time expired — tied score',
  DISCONNECT_FORFEIT: 'Opponent disconnected past grace window',
  FORFEIT: 'Match forfeited',
  CANCELLED: 'Match cancelled',
};

function formatEndReason(reason: string | null): string {
  if (!reason) return 'Match completed';
  return END_REASON_LABELS[reason] ?? reason.replaceAll('_', ' ');
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTimeOnly(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatLanguage(lang: string): string {
  return lang === 'PYTHON3' ? 'Python 3' : lang === 'CPP17' ? 'C++17' : lang;
}

function computeAccuracy(player: MatchResultPlayerDTO): string {
  if (player.totalSubmissions === 0) return '0%';
  return `${Math.round((player.acceptedSubmissions / player.totalSubmissions) * 100)}%`;
}

function outcomeHeading(result: MatchResultsDTO, userId: string | undefined) {
  const me = result.players.find((p) => p.userId === userId);
  if (!result.winnerId || me?.outcome === 'DRAW') {
    return {
      title: 'Draw',
      subtitle: 'Both players finished with the same result.',
      accentClass: 'border-border-strong bg-surface',
      iconClass: 'bg-surface-elevated text-slate-300',
      Icon: Minus,
    };
  }
  if (me?.outcome === 'WIN' || result.winnerId === userId) {
    return {
      title: 'You Won',
      subtitle: formatEndReason(result.endReason),
      accentClass: 'border-success/40 bg-success/5',
      iconClass: 'bg-success/15 text-emerald-300',
      Icon: Trophy,
    };
  }
  return {
    title: 'You Lost',
    subtitle: formatEndReason(result.endReason),
    accentClass: 'border-danger/40 bg-danger/5',
    iconClass: 'bg-danger/15 text-red-300',
    Icon: ShieldAlert,
  };
}

function PlayerStatCard({
  player,
  isCurrentUser,
}: {
  player: MatchResultPlayerDTO;
  isCurrentUser: boolean;
}) {
  const badgeStyle =
    player.outcome === 'WIN'
      ? 'border-success/40 bg-success/10 text-emerald-300'
      : player.outcome === 'LOSS'
        ? 'border-danger/40 bg-danger/10 text-red-300'
        : 'border-border-strong bg-surface-elevated text-slate-300';

  return (
    <article
      className={`min-w-0 rounded-lg border p-4 sm:p-5 ${
        isCurrentUser
          ? 'border-accent/40 bg-surface'
          : 'border-border-subtle bg-surface'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="break-all font-mono text-sm font-semibold text-white sm:text-base">
              {player.username}
            </h2>
            {isCurrentUser && (
              <span className="rounded border border-accent/30 bg-accent-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-accent">
                YOU
              </span>
            )}
          </div>
          <p className="mt-0.5 font-mono text-[11px] uppercase tracking-wider text-slate-400">
            {player.role}
          </p>
        </div>
        <span
          className={`shrink-0 rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${badgeStyle}`}
        >
          {player.outcome}
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
        <div className="rounded-md border border-border-subtle bg-canvas p-2.5">
          <dt className="text-slate-400">Best score</dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
            {player.bestPassed}/{player.bestTotal}
          </dd>
        </div>
        <div className="rounded-md border border-border-subtle bg-canvas p-2.5">
          <dt className="text-slate-400">Accepted</dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
            {player.acceptedSubmissions}
          </dd>
        </div>
        <div className="col-span-2 rounded-md border border-border-subtle bg-canvas p-2.5 sm:col-span-1">
          <dt className="text-slate-400">Submissions</dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
            {player.totalSubmissions}
          </dd>
        </div>
      </dl>

      <div className="mt-3 rounded-md border border-border-subtle bg-canvas px-3 py-2 text-xs text-slate-400">
        {player.bestAcceptedSubmission ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-emerald-300">
              Accepted ({formatLanguage(player.bestAcceptedSubmission.language)})
            </span>
            <span className="font-mono text-slate-300 tabular-nums">
              {player.bestAcceptedSubmission.executionTime != null
                ? `${player.bestAcceptedSubmission.executionTime} ms`
                : '—'}
              {' · '}
              {player.bestAcceptedSubmission.memoryUsed != null
                ? `${player.bestAcceptedSubmission.memoryUsed} KB`
                : '—'}
            </span>
          </div>
        ) : (
          <span>No accepted submission recorded.</span>
        )}
      </div>
    </article>
  );
}

export function MatchResultPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [result, setResult] = useState<MatchResultsDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Rematch & share state
  const [rematchLoading, setRematchLoading] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Timeline filters
  const [playerFilter, setPlayerFilter] = useState<string>('ALL');
  const [verdictFilter, setVerdictFilter] = useState<string>('ALL');

  // Owner-only submission code viewer state
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerCode, setViewerCode] = useState<SubmissionCodeDTO | null>(null);
  const [viewerLoading, setViewerLoading] = useState(false);
  const [viewerError, setViewerError] = useState<string | null>(null);

  const handleViewMyCode = async (submissionId: string) => {
    if (!matchId) return;
    setViewerOpen(true);
    setViewerCode(null);
    setViewerError(null);
    setViewerLoading(true);
    try {
      const res = await battleApi.getMySubmissionCode(matchId, submissionId);
      setViewerCode(res.submission);
    } catch (err) {
      setViewerError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to load submitted source code.',
      );
    } finally {
      setViewerLoading(false);
    }
  };

  const handleRematch = async () => {
    if (rematchLoading) return;
    setRematchLoading(true);
    setRematchError(null);
    try {
      const { room } = await roomsApi.create();
      navigate(`/rooms/${room.id}`);
    } catch (err) {
      setRematchError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to create a rematch room.',
      );
      setRematchLoading(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleCopySummary = async () => {
    if (!result) return;
    const p1 = result.players[0];
    const p2 = result.players[1];
    const winner = result.winnerId
      ? result.players.find((p) => p.userId === result.winnerId)?.username ??
        'Unknown'
      : 'Draw';
    const summaryLines = [
      `Code Battle Arena — Match Result (${result.roomCode})`,
      result.problem
        ? `Problem: ${result.problem.title} (${result.problem.difficulty})`
        : 'Problem: —',
      p1 && p2
        ? `Players: ${p1.username} (${p1.bestPassed}/${p1.bestTotal}) vs ${p2.username} (${p2.bestPassed}/${p2.bestTotal})`
        : 'Players: —',
      `Winner: ${winner}`,
      `Duration: ${result.durationMs != null ? formatMsAsMMSS(result.durationMs) : '—'}`,
    ];
    try {
      await navigator.clipboard.writeText(summaryLines.join('\n'));
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  useEffect(() => {
    if (!matchId) {
      setError('Invalid match URL.');
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    setError(null);

    void battleApi
      .getMatchResults(matchId)
      .then((res) => {
        if (!cancelled) setResult(res.result);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load match results.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [matchId]);

  const timelineEntries = useMemo<MatchTimelineEntryDTO[]>(() => {
    if (!result) return [];
    const base = result.timeline ?? [];
    return base.filter((entry) => {
      if (playerFilter !== 'ALL' && entry.userId !== playerFilter) return false;
      if (verdictFilter !== 'ALL' && entry.verdict !== verdictFilter)
        return false;
      return true;
    });
  }, [result, playerFilter, verdictFilter]);

  const availableVerdicts = useMemo(() => {
    const set = new Set<string>();
    for (const item of result?.timeline ?? []) {
      set.add(item.verdict);
    }
    return Array.from(set).sort();
  }, [result]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas text-slate-100">
        <header className="border-b border-border-subtle bg-surface px-4 py-3">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <Logo to="/dashboard" />
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-10" aria-busy="true">
          <div className="h-28 animate-pulse rounded-lg border border-border-subtle bg-surface" />
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="h-44 animate-pulse rounded-lg border border-border-subtle bg-surface" />
            <div className="h-44 animate-pulse rounded-lg border border-border-subtle bg-surface" />
          </div>
          <p className="mt-4 text-center text-sm text-slate-400">
            Loading match results...
          </p>
        </main>
      </div>
    );
  }

  if (error || !result) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas text-slate-100">
        <header className="border-b border-border-subtle bg-surface px-4 py-3">
          <div className="mx-auto flex max-w-5xl items-center justify-between">
            <Logo to="/dashboard" />
          </div>
        </header>
        <main className="flex flex-1 flex-col items-center justify-center px-4 text-center">
          <AlertCircle className="h-8 w-8 text-danger" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-semibold text-white">
            Results unavailable
          </h1>
          <p className="mt-2 max-w-md text-sm text-slate-400">
            {error ?? 'Unable to retrieve the results for this match.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to="/dashboard">
              <Button variant="secondary">Return to dashboard</Button>
            </Link>
            <Link to="/rooms/create">
              <Button variant="primary">Create another room</Button>
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const heading = outcomeHeading(result, user?.id);
  const HeadingIcon = heading.Icon;

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <header className="border-b border-border-subtle bg-surface px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Logo to="/dashboard" />
            <span className="rounded border border-border-strong bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {result.roomCode}
            </span>
          </div>
          <Link to="/dashboard">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Dashboard
            </Button>
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6 sm:py-8">
        {/* Outcome Banner */}
        <section
          aria-label="Match outcome"
          className={`rounded-lg border p-5 sm:p-6 ${heading.accentClass}`}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${heading.iconClass}`}
              >
                <HeadingIcon className="h-6 w-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-white">
                  {heading.title}
                </h1>
                <p className="mt-1 text-sm text-slate-300">
                  {heading.subtitle}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 sm:shrink-0">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopyLink()}
              >
                {copiedLink ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    Link copied
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy link
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void handleCopySummary()}
              >
                {copiedSummary ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    Summary copied
                  </>
                ) : (
                  <>
                    <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Share summary
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                isLoading={rematchLoading}
                disabled={rematchLoading}
                onClick={() => void handleRematch()}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Rematch
              </Button>
            </div>
          </div>

          {rematchError && (
            <p
              role="alert"
              className="mt-3 rounded border border-danger/40 bg-danger/10 px-3 py-2 text-xs text-red-300"
            >
              {rematchError}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-border-subtle/60 pt-4 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              {result.problem && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-white">
                    {result.problem.title}
                  </span>
                  <DifficultyBadge difficulty={result.problem.difficulty} />
                </div>
              )}
              <div className="inline-flex items-center gap-1.5 font-mono text-slate-300 tabular-nums">
                <Clock
                  className="h-3.5 w-3.5 text-accent"
                  aria-hidden="true"
                />
                Duration:{' '}
                {result.durationMs != null
                  ? formatMsAsMMSS(result.durationMs)
                  : '—'}
              </div>
              <div>Started: {formatTimestamp(result.startedAt)}</div>
              <div>Finished: {formatTimestamp(result.finishedAt)}</div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Link to="/dashboard">
                <Button variant="ghost" size="sm">
                  Return to dashboard
                </Button>
              </Link>
              <Link to="/rooms/create">
                <Button variant="secondary" size="sm">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Create another room
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Player Cards */}
        <section aria-label="Player results" className="mt-6">
          <div className="grid gap-4 md:grid-cols-2">
            {result.players.map((player) => (
              <PlayerStatCard
                key={player.userId}
                player={player}
                isCurrentUser={player.userId === user?.id}
              />
            ))}
          </div>
        </section>

        {/* Head-to-Head Player Comparison */}
        {result.players.length === 2 && (
          <section
            aria-label="Player comparison"
            className="mt-6 overflow-hidden rounded-lg border border-border-subtle bg-surface"
          >
            <div className="border-b border-border-subtle px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-white">
                Head-to-head comparison
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="bg-canvas/60 text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium sm:px-5">Metric</th>
                    {result.players.map((p) => (
                      <th
                        key={p.userId}
                        className="px-4 py-2.5 font-mono font-medium text-slate-200 sm:px-5"
                      >
                        {p.username}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Outcome
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono font-semibold text-white sm:px-5"
                      >
                        {p.outcome}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Total submissions
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-slate-200 tabular-nums sm:px-5"
                      >
                        {p.totalSubmissions}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Accepted submissions
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-emerald-300 tabular-nums sm:px-5"
                      >
                        {p.acceptedSubmissions}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Accuracy
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-slate-200 tabular-nums sm:px-5"
                      >
                        {computeAccuracy(p)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Best execution time
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-slate-200 tabular-nums sm:px-5"
                      >
                        {p.bestAcceptedSubmission?.executionTime != null
                          ? `${p.bestAcceptedSubmission.executionTime} ms`
                          : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      Best memory usage
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-slate-200 tabular-nums sm:px-5"
                      >
                        {p.bestAcceptedSubmission?.memoryUsed != null
                          ? `${p.bestAcceptedSubmission.memoryUsed} KB`
                          : '—'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="px-4 py-2.5 text-slate-400 sm:px-5">
                      First accepted
                    </td>
                    {result.players.map((p) => (
                      <td
                        key={p.userId}
                        className="px-4 py-2.5 font-mono text-slate-300 tabular-nums sm:px-5"
                      >
                        {p.bestAcceptedSubmission
                          ? formatTimeOnly(p.bestAcceptedSubmission.receivedAt)
                          : '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Chronological Submission Timeline (no opponent source code) */}
        {result.timeline && result.timeline.length > 0 && (
          <section
            aria-label="Submission timeline"
            className="mt-6 rounded-lg border border-border-subtle bg-surface"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-3 sm:px-5">
              <h2 className="text-sm font-semibold text-white">
                Submission timeline
              </h2>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <select
                  aria-label="Filter timeline by player"
                  value={playerFilter}
                  onChange={(e) => setPlayerFilter(e.target.value)}
                  className="rounded border border-border-strong bg-canvas px-2 py-1 text-xs text-slate-200"
                >
                  <option value="ALL">All players</option>
                  {result.players.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      {p.username}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter timeline by verdict"
                  value={verdictFilter}
                  onChange={(e) => setVerdictFilter(e.target.value)}
                  className="rounded border border-border-strong bg-canvas px-2 py-1 text-xs text-slate-200"
                >
                  <option value="ALL">All verdicts</option>
                  {availableVerdicts.map((v) => (
                    <option key={v} value={v}>
                      {v.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {timelineEntries.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-400">
                No submissions match the selected filters.
              </p>
            ) : (
              <div className="divide-y divide-border-subtle">
                {timelineEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="font-mono text-slate-400">
                        #{entry.sequenceNumber}
                      </span>
                      <span className="font-mono font-medium text-white">
                        {entry.username}
                      </span>
                      {entry.isMine && (
                        <span className="rounded border border-accent/30 bg-accent-muted px-1.5 py-0.5 font-mono text-[10px] text-accent">
                          YOU
                        </span>
                      )}
                      <VerdictBadge verdict={entry.verdict} />
                      <span className="font-mono text-slate-300 tabular-nums">
                        {entry.passed}/{entry.total}
                      </span>
                      <span className="text-slate-400">
                        {formatLanguage(entry.language)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-slate-400 tabular-nums">
                      {entry.executionTimeMs != null && (
                        <span>{entry.executionTimeMs} ms</span>
                      )}
                      {entry.memoryKb != null && <span>{entry.memoryKb} KB</span>}
                      <span>{formatTimeOnly(entry.receivedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Caller's Submission History (with secure View My Code) */}
        <section
          aria-label="Your submission history"
          className="mt-6 rounded-lg border border-border-subtle bg-surface"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3 sm:px-5">
            <h2 className="text-sm font-semibold text-white">
              Your submissions
            </h2>
            <span className="font-mono text-xs text-slate-400">
              {result.mySubmissions.length} total
            </span>
          </div>

          {result.mySubmissions.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-slate-400 sm:px-5">
              You did not submit any solutions during this match.
            </p>
          ) : (
            <div className="divide-y divide-border-subtle">
              {result.mySubmissions.map((sub) => (
                <div
                  key={sub.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs sm:px-5"
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                    <span className="font-mono text-slate-400">
                      #{sub.sequenceNumber}
                    </span>
                    <VerdictBadge verdict={sub.verdict} />
                    <span className="font-mono text-slate-300 tabular-nums">
                      {sub.passed}/{sub.total} passed
                    </span>
                    <span className="text-slate-400">
                      {formatLanguage(sub.language)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-slate-400 tabular-nums">
                    {sub.executionTime != null && (
                      <span>{sub.executionTime} ms</span>
                    )}
                    {sub.memoryUsed != null && <span>{sub.memoryUsed} KB</span>}
                    <span>{formatTimestamp(sub.receivedAt)}</span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={`View code for submission ${sub.sequenceNumber}`}
                      onClick={() => void handleViewMyCode(sub.id)}
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      View My Code
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      <SubmissionCodeModal
        open={viewerOpen}
        submission={viewerCode}
        isLoading={viewerLoading}
        error={viewerError}
        onClose={() => setViewerOpen(false)}
      />
    </div>
  );
}
