import type {
  AdminOverviewDTO,
  AiAdminProposedAction,
} from '@code-battle-arena/shared';
import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Play,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { adminApi } from '../../services/admin';
import { aiApi } from '../../services/ai';
import { ApiClientError } from '../../services/api';
import { AiMessageContent } from '../ai/AiMessageContent';
import { Button } from '../ui/Button';

interface CopilotMessage {
  role: 'user' | 'assistant';
  content: string;
  proposedActions?: AiAdminProposedAction[];
  actionStatuses?: Record<number, string>;
  dismissedIndices?: number[];
}

interface BatchProgress {
  done: number;
  total: number;
  label: string;
}

const STORAGE_KEY = 'cba_admin_copilot_history_v1';

const QUICK_COMMAND_GROUPS: Array<{ label: string; commands: string[] }> = [
  {
    label: 'Audit',
    commands: [
      'Give me a full health & security audit',
      'Audit and fix platform health',
      'Show problem catalog gaps',
    ],
  },
  {
    label: 'Maintenance',
    commands: ['Clean up expired tokens', 'Reconcile overdue matches'],
  },
  {
    label: 'Content',
    commands: [
      'Generate 3 EASY Array problems',
      'Generate 5 MEDIUM Dynamic Programming problems',
      'Generate 2 HARD Graph problems',
    ],
  },
  {
    label: 'Operations',
    commands: [
      'List active matches right now',
      'Summarize recent audit log activity',
    ],
  },
];

const WELCOME: CopilotMessage = {
  role: 'assistant',
  content:
    'Welcome to the **AI Admin Copilot**. I can audit live platform metrics, run **one-click automation playbooks**, and execute **15 human-in-the-loop operations** across users, problems, matches, submissions, and maintenance — including resilient **batch problem generation (up to 10 per run)**.',
};

function isHighRiskAction(action: AiAdminProposedAction): boolean {
  return (
    action.type === 'SUSPEND_USER' ||
    action.type === 'DELETE_PROBLEM' ||
    action.type === 'UPDATE_USER_ROLE' ||
    action.type === 'BULK_USER_ACTION' ||
    action.type === 'CANCEL_MATCH' ||
    action.type === 'FORCE_DRAW_MATCH'
  );
}

function isLowRiskMaintenance(action: AiAdminProposedAction): boolean {
  return (
    action.type === 'CLEANUP_TOKENS' || action.type === 'RECONCILE_MATCHES'
  );
}

function loadStoredMessages(): CopilotMessage[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [WELCOME];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.slice(-30) as CopilotMessage[];
    }
  } catch {
    // ignore corrupted storage
  }
  return [WELCOME];
}

export function AdminAiCopilotTab() {
  const [messages, setMessages] = useState<CopilotMessage[]>(loadStoredMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgress | null>(null);
  const [autoRunLowRisk, setAutoRunLowRisk] = useState(false);
  const [playbookBusy, setPlaybookBusy] = useState<string | null>(null);
  const [provider, setProvider] = useState<'gemini' | 'mock' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [overview, setOverview] = useState<AdminOverviewDTO | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string>('Audit');
  const stopBatchRef = useRef(false);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const fetchOverview = useCallback(async () => {
    setOverviewLoading(true);
    try {
      const res = await adminApi.getOverview();
      setOverview(res.overview);
      return res.overview;
    } catch {
      return null;
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage quota errors
    }
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const runAction = async (action: AiAdminProposedAction): Promise<string> => {
    switch (action.type) {
      case 'CLEANUP_TOKENS': {
        const { result } = await adminApi.cleanupTokens();
        return `Cleaned ${result.revokedOrExpiredRefreshSessions} refresh sessions, ${result.expiredOrUsedPasswordResetTokens} reset tokens, and ${result.expiredOrUsedEmailVerificationTokens} verification tokens.`;
      }
      case 'RECONCILE_MATCHES': {
        const { result } = await adminApi.reconcileMatches();
        return `Reconciled: ${result.started} started, ${result.timedOut} timed out, ${result.forfeited} forfeited, ${result.expiredWaiting} expired waiting rooms.`;
      }
      case 'GENERATE_PROBLEM': {
        const count = Math.min(10, Math.max(1, action.count ?? 1));
        stopBatchRef.current = false;
        const created: string[] = [];
        let failed = 0;
        let stopped = false;

        for (let i = 0; i < count; i += 1) {
          if (stopBatchRef.current) {
            stopped = true;
            break;
          }
          setBatchProgress({
            done: i,
            total: count,
            label: `Generating ${i + 1} of ${count} (${action.difficulty} · ${action.topic})...`,
          });
          try {
            const subTopic =
              count > 1 ? `${action.topic} (variation ${i + 1})` : action.topic;
            const { draft } = await aiApi.generateProblem({
              topic: subTopic.slice(0, 80),
              difficulty: action.difficulty,
            });
            const { problem } = await adminApi.createProblem({
              title: draft.title,
              slug: draft.slug,
              difficulty: draft.difficulty,
              statement: draft.statement,
              inputFormat: draft.inputFormat,
              outputFormat: draft.outputFormat,
              constraints: draft.constraints,
              timeLimitMs: 2000,
              memoryLimitMb: 256,
              supportedLanguages: ['PYTHON3', 'CPP17'],
              starterCode: draft.starterCode,
              examples: draft.examples,
            });
            if (draft.testCases.length > 0) {
              await adminApi.bulkImportTestCases(problem.id, {
                testCases: draft.testCases,
              });
            }
            created.push(`"${problem.title}" (${draft.testCases.length} tests)`);
          } catch {
            failed += 1;
          }
          setBatchProgress({
            done: i + 1,
            total: count,
            label: `Completed ${i + 1} of ${count}...`,
          });
        }

        const summaryParts = [
          `Created ${created.length}/${count} problem(s)${
            created.length > 0 ? `: ${created.join(', ')}` : ''
          }.`,
        ];
        if (failed > 0) {
          summaryParts.push(`${failed} failed due to transient AI errors.`);
        }
        if (stopped) {
          summaryParts.push('Batch stopped early by admin.');
        }
        return summaryParts.join(' ');
      }
      case 'CLONE_PROBLEM': {
        const { problem } = await adminApi.cloneProblem(action.problemId);
        return `Cloned "${action.title}" into "${problem.title}" (${problem.slug}).`;
      }
      case 'DELETE_PROBLEM': {
        await adminApi.deleteProblem(action.problemId);
        return `Deleted problem "${action.title}".`;
      }
      case 'REVOKE_USER_SESSIONS': {
        const res = await adminApi.revokeUserSessions(action.targetUserId);
        return `Revoked ${res.revokedCount} session(s) for ${action.targetUsername}.`;
      }
      case 'VERIFY_USER_EMAIL': {
        await adminApi.verifyUserEmail(action.targetUserId);
        return `Marked ${action.targetUsername}'s email as verified.`;
      }
      case 'SUSPEND_USER': {
        await adminApi.updateUserSuspension(
          action.targetUserId,
          true,
          action.reason,
        );
        return `Suspended ${action.targetUsername} and revoked active sessions.`;
      }
      case 'UNSUSPEND_USER': {
        await adminApi.updateUserSuspension(action.targetUserId, false);
        return `Unsuspended ${action.targetUsername}.`;
      }
      case 'UPDATE_USER_ROLE': {
        await adminApi.updateUserRole(action.targetUserId, action.role);
        return `Updated ${action.targetUsername}'s role to ${action.role}.`;
      }
      case 'BULK_USER_ACTION': {
        const res = await adminApi.bulkUserAction({
          userIds: action.userIds,
          action: action.action,
          reason: action.reason,
        });
        return `Bulk ${action.action}: ${res.affectedCount} affected, ${res.skippedIds.length} skipped.`;
      }
      case 'SEND_PASSWORD_RESET': {
        await adminApi.sendUserPasswordReset(action.targetUserId);
        return `Sent password reset email to ${action.targetUsername}.`;
      }
      case 'CANCEL_MATCH': {
        await adminApi.cancelMatch(action.matchId);
        return `Force-cancelled match room ${action.roomCode}.`;
      }
      case 'FORCE_DRAW_MATCH': {
        await adminApi.forceDrawMatch(action.matchId, action.reason);
        return `Force-ended match room ${action.roomCode} as a draw.`;
      }
      case 'REJUDGE_SUBMISSION': {
        await adminApi.rejudgeSubmission(action.submissionId);
        return `Queued submission ${action.submissionId.slice(0, 12)}... for re-judging.`;
      }
    }
  };

  const executeSingleAction = async (
    msgIdx: number,
    actionIdx: number,
    action: AiAdminProposedAction,
  ) => {
    const key = `${msgIdx}:${actionIdx}`;
    setBusyKey(key);
    setBatchProgress(null);
    setError(null);
    try {
      const statusMsg = await runAction(action);
      setMessages((prev) =>
        prev.map((m, i) =>
          i === msgIdx
            ? {
                ...m,
                actionStatuses: {
                  ...(m.actionStatuses ?? {}),
                  [actionIdx]: statusMsg,
                },
              }
            : m,
        ),
      );
      void fetchOverview();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
      setBatchProgress(null);
    }
  };

  const sendCommand = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const history = messages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));
    const newMsgIdx = messages.length + 1;
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await aiApi.runAdminCopilot({ message: trimmed, history });
      setProvider(res.provider);
      const actions =
        res.proposedActions && res.proposedActions.length > 0
          ? res.proposedActions
          : res.proposedAction
            ? [res.proposedAction]
            : [];
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          proposedActions: actions,
          actionStatuses: {},
          dismissedIndices: [],
        },
      ]);

      // Safe Auto-Run: only auto-execute routine low-risk maintenance actions.
      if (autoRunLowRisk && actions.length > 0) {
        for (let aIdx = 0; aIdx < actions.length; aIdx += 1) {
          const action = actions[aIdx];
          if (action && isLowRiskMaintenance(action)) {
            await executeSingleAction(newMsgIdx, aIdx, action);
          }
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach AI Admin Copilot.',
      );
    } finally {
      setLoading(false);
    }
  };

  const executeAllActions = async (
    msgIdx: number,
    actions: AiAdminProposedAction[],
    statuses: Record<number, string>,
    dismissed: number[],
  ) => {
    for (let actionIdx = 0; actionIdx < actions.length; actionIdx += 1) {
      const action = actions[actionIdx];
      if (!action || statuses[actionIdx] || dismissed.includes(actionIdx)) {
        continue;
      }
      await executeSingleAction(msgIdx, actionIdx, action);
    }
  };

  const runAutoHealPlaybook = async () => {
    setPlaybookBusy('heal');
    setError(null);
    try {
      const [tokensRes, matchesRes] = await Promise.all([
        adminApi.cleanupTokens(),
        adminApi.reconcileMatches(),
      ]);
      const t = tokensRes.result;
      const m = matchesRes.result;
      setMessages((prev) => [
        ...prev,
        { role: 'user', content: 'Playbook: Auto-Heal Site' },
        {
          role: 'assistant',
          content: `### Auto-Heal Completed\n- **Tokens cleaned:** ${t.revokedOrExpiredRefreshSessions} refresh sessions, ${t.expiredOrUsedPasswordResetTokens} reset tokens, ${t.expiredOrUsedEmailVerificationTokens} verification tokens\n- **Matches reconciled:** ${m.started} started, ${m.timedOut} timed out, ${m.forfeited} forfeited, ${m.expiredWaiting} expired waiting rooms`,
        },
      ]);
      void fetchOverview();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Auto-Heal failed.',
      );
    } finally {
      setPlaybookBusy(null);
    }
  };

  const handleCopy = async (idx: number, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleExportMarkdown = () => {
    const lines = [
      '# Code Battle Arena — Admin AI Copilot Session',
      `Exported: ${new Date().toISOString()}`,
      '',
    ];
    for (const m of messages) {
      lines.push(`## ${m.role === 'user' ? 'Admin' : 'AI Copilot'}`);
      lines.push(m.content);
      if (m.actionStatuses) {
        for (const status of Object.values(m.actionStatuses)) {
          lines.push(`- **Executed:** ${status}`);
        }
      }
      lines.push('');
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `admin-copilot-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendCommand(input);
  };

  const activeGroup =
    QUICK_COMMAND_GROUPS.find((g) => g.label === selectedGroup) ??
    QUICK_COMMAND_GROUPS[0]!;

  return (
    <div className="mt-6 flex flex-col overflow-hidden rounded-lg border border-border-strong bg-surface">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-5 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <Bot className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-white">AI Admin Copilot</h2>
          <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            <ShieldCheck className="h-3 w-3 text-emerald-400" />
            Human-in-the-loop
          </span>
          {provider && (
            <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-400">
              {provider}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-canvas px-2 py-1 text-[11px] text-slate-300">
            <input
              type="checkbox"
              checked={autoRunLowRisk}
              onChange={(e) => setAutoRunLowRisk(e.target.checked)}
              className="h-3 w-3 accent-accent"
            />
            Auto-run maintenance
          </label>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={handleExportMarkdown}
            aria-label="Export copilot session as Markdown"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => {
              setMessages([WELCOME]);
              setError(null);
              sessionStorage.removeItem(STORAGE_KEY);
            }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </Button>
        </div>
      </div>

      {/* Live Telemetry Strip + One-Click Automation Playbooks */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-canvas/70 px-5 py-2 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1 font-medium text-slate-400">
            <Activity className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            Live:
          </span>
          {overview ? (
            <>
              <span>
                <strong className="text-white">{overview.users.total}</strong>{' '}
                users
              </span>
              <span>
                <strong className="text-white">
                  {overview.users.suspended}
                </strong>{' '}
                suspended
              </span>
              <span>
                <strong className="text-white">
                  {overview.problems.total}
                </strong>{' '}
                problems
              </span>
              <span>
                <strong className="text-white">
                  {overview.matches.waiting +
                    overview.matches.countdown +
                    overview.matches.live}
                </strong>{' '}
                active matches
              </span>
              <span>
                <strong className="text-white">
                  {overview.submissions.total}
                </strong>{' '}
                submissions
              </span>
              {overview.runtime && (
                <span className="rounded border border-slate-700 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  judge: {overview.runtime.judgeProvider}
                </span>
              )}
            </>
          ) : (
            <span className="text-slate-500">
              {overviewLoading ? 'Loading metrics...' : 'Metrics unavailable'}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={playbookBusy !== null}
            onClick={() => void runAutoHealPlaybook()}
            className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <Wrench className="h-3 w-3" aria-hidden="true" />
            {playbookBusy === 'heal' ? 'Healing...' : 'Auto-Heal Site'}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() =>
              void sendCommand(
                'Analyze problem catalog difficulty balance and generate 3 problems for the lowest-count difficulty with fresh topics',
              )
            }
            className="inline-flex items-center gap-1 rounded border border-accent/40 bg-accent/10 px-2 py-0.5 text-[11px] font-medium text-accent transition hover:bg-accent/20 disabled:opacity-50"
          >
            <Zap className="h-3 w-3" aria-hidden="true" />
            Balance Catalog
          </button>
          <button
            type="button"
            onClick={() => void fetchOverview()}
            disabled={overviewLoading}
            className="inline-flex items-center gap-1 px-1.5 text-[11px] text-slate-400 transition hover:text-white disabled:opacity-50"
            aria-label="Refresh live metrics"
          >
            <RefreshCw
              className={`h-3 w-3 ${overviewLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Chat Messages */}
      <div className="flex max-h-[540px] min-h-[320px] flex-col gap-3 overflow-y-auto p-5 text-xs">
        {messages.map((m, msgIdx) => {
          const actions = m.proposedActions ?? [];
          const statuses = m.actionStatuses ?? {};
          const dismissed = m.dismissedIndices ?? [];
          const pendingCount = actions.filter(
            (_, aIdx) => !statuses[aIdx] && !dismissed.includes(aIdx),
          ).length;

          return (
            <div
              key={msgIdx}
              className={`rounded-lg px-4 py-3 ${
                m.role === 'user'
                  ? 'ml-auto max-w-xl bg-accent/20 text-white'
                  : 'mr-auto w-full max-w-3xl border border-slate-800 bg-canvas text-slate-200'
              }`}
            >
              {m.role === 'assistant' ? (
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <AiMessageContent content={m.content} />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(msgIdx, m.content)}
                      className="shrink-0 rounded p-1 text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
                      aria-label="Copy response"
                    >
                      {copiedIdx === msgIdx ? (
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {pendingCount >= 2 && (
                    <div className="flex items-center justify-end">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void executeAllActions(
                            msgIdx,
                            actions,
                            statuses,
                            dismissed,
                          )
                        }
                      >
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                        Approve All ({pendingCount})
                      </Button>
                    </div>
                  )}

                  {actions.map((action, actionIdx) => {
                    const statusMsg = statuses[actionIdx];
                    const isDismissed = dismissed.includes(actionIdx);
                    const highRisk = isHighRiskAction(action);
                    const isBusy = busyKey === `${msgIdx}:${actionIdx}`;

                    if (statusMsg) {
                      return (
                        <p
                          key={actionIdx}
                          role="status"
                          className="flex items-center gap-1.5 rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-emerald-300"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          {statusMsg}
                        </p>
                      );
                    }
                    if (isDismissed) return null;

                    return (
                      <div
                        key={actionIdx}
                        className={`rounded-md border p-3 ${
                          highRisk
                            ? 'border-amber-500/40 bg-amber-500/10'
                            : 'border-accent/40 bg-accent/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 font-semibold text-white">
                              {highRisk ? (
                                <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5 text-accent" />
                              )}
                              {action.label}
                              {highRisk && (
                                <span className="rounded border border-amber-500/40 px-1 py-0.5 text-[9px] uppercase text-amber-300">
                                  High Impact
                                </span>
                              )}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-300">
                              {action.description}
                            </p>
                            {isBusy && batchProgress && (
                              <div className="mt-2 space-y-1">
                                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                                  <div
                                    className="h-full bg-accent transition-all"
                                    style={{
                                      width: `${Math.round((batchProgress.done / Math.max(1, batchProgress.total)) * 100)}%`,
                                    }}
                                  />
                                </div>
                                <p className="font-mono text-[10px] text-accent">
                                  {batchProgress.label}
                                </p>
                              </div>
                            )}
                          </div>
                          <div className="flex gap-2">
                            {isBusy && action.type === 'GENERATE_PROBLEM' ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="danger"
                                onClick={() => {
                                  stopBatchRef.current = true;
                                }}
                              >
                                <Square
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Stop
                              </Button>
                            ) : (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  isLoading={isBusy}
                                  disabled={busyKey !== null && !isBusy}
                                  onClick={() =>
                                    void executeSingleAction(
                                      msgIdx,
                                      actionIdx,
                                      action,
                                    )
                                  }
                                >
                                  <Play
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                  Approve &amp; Run
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={isBusy}
                                  onClick={() =>
                                    setMessages((prev) =>
                                      prev.map((item, i) =>
                                        i === msgIdx
                                          ? {
                                              ...item,
                                              dismissedIndices: [
                                                ...(item.dismissedIndices ??
                                                  []),
                                                actionIdx,
                                              ],
                                            }
                                          : item,
                                      ),
                                    )
                                  }
                                >
                                  Dismiss
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="whitespace-pre-wrap">{m.content}</p>
              )}
            </div>
          );
        })}
        {loading && (
          <div className="mr-auto rounded-lg border border-slate-800 bg-canvas px-4 py-2.5 text-slate-400">
            Analyzing live platform state...
          </div>
        )}
        {error && (
          <p
            role="alert"
            className="rounded border border-danger/40 bg-danger/10 px-3 py-2 text-red-300"
          >
            {error}
          </p>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Categorized Quick Commands */}
      <div className="border-t border-border-subtle bg-canvas/50 px-5 py-2.5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {QUICK_COMMAND_GROUPS.map((group) => (
            <button
              key={group.label}
              type="button"
              onClick={() => setSelectedGroup(group.label)}
              className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition ${
                selectedGroup === group.label
                  ? 'bg-accent/20 text-accent'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {group.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {activeGroup.commands.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={loading}
              onClick={() => void sendCommand(cmd)}
              className="rounded-full border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-accent hover:text-white disabled:opacity-50"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {/* Input */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 border-t border-border-subtle p-4"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask for a health audit, moderate users, manage problems/matches, or generate up to 10 problems..."
          className="flex-1 rounded-md border border-slate-700 bg-canvas px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
        />
        <Button
          type="submit"
          size="sm"
          disabled={!input.trim() || loading}
          aria-label="Send admin command"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Send
        </Button>
      </form>
    </div>
  );
}
