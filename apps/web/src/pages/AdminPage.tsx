import type {
  AdminAuditLogDTO,
  AdminMatchDetailDTO,
  AdminMatchItemDTO,
  AdminOverviewDTO,
  AdminProblemDetailDTO,
  AdminProblemListItemDTO,
  AdminTestCaseDTO,
  AdminUserDetailDTO,
  AdminUserDTO,
  Difficulty,
} from '@code-battle-arena/shared';
import {
  Activity,
  Ban,
  BookOpen,
  Bot,
  CheckCircle2,
  ClipboardList,
  Code2,
  Download,
  Eye,
  LogOut,
  Pencil,
  Plus,
  Shield,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { AdminAiCopilotTab } from '../components/admin/AdminAiCopilotTab';
import { AdminAiGenerator } from '../components/admin/AdminAiGenerator';
import {
  AdminRuntimeCard,
  AdminSubmissionsTab,
  AdminUserDetailModal,
} from '../components/admin/AdminExtrasPanels';
import {
  AdminAnalyticsPanel,
  AdminProblemToolsPanel,
} from '../components/admin/AdminPowerTools';
import { exportRowsToCsv } from '../utils/exportCsv';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../features/auth/AuthContext';
import { DifficultyBadge, VerdictBadge } from '../features/battle/VerdictBadge';
import { adminApi } from '../services/admin';
import { ApiClientError } from '../services/api';

type AdminTab =
  | 'overview'
  | 'problems'
  | 'users'
  | 'matches'
  | 'submissions'
  | 'copilot'
  | 'audit';

export function AdminPage() {
  const { user: currentAdmin } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewDTO | null>(null);
  const [problems, setProblems] = useState<AdminProblemListItemDTO[]>([]);
  const [selectedProblem, setSelectedProblem] =
    useState<AdminProblemDetailDTO | null>(null);
  const [users, setUsers] = useState<AdminUserDTO[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [userVerifiedFilter, setUserVerifiedFilter] = useState('');
  const [userSort, setUserSort] = useState('');
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [inspectedUser, setInspectedUser] =
    useState<AdminUserDetailDTO | null>(null);
  const [userActionBusy, setUserActionBusy] = useState(false);
  const [matches, setMatches] = useState<AdminMatchItemDTO[]>([]);
  const [selectedMatch, setSelectedMatch] =
    useState<AdminMatchDetailDTO | null>(null);
  const [matchStatus, setMatchStatus] = useState('');
  const [matchSearch, setMatchSearch] = useState('');
  const [matchAutoRefresh, setMatchAutoRefresh] = useState(false);
  const [reconcileLoading, setReconcileLoading] = useState(false);
  const [logs, setLogs] = useState<AdminAuditLogDTO[]>([]);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [auditTargetTypeFilter, setAuditTargetTypeFilter] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditFrom, setAuditFrom] = useState('');
  const [auditTo, setAuditTo] = useState('');
  const [expandedAuditId, setExpandedAuditId] = useState<string | null>(null);
  const [cleanupLoading, setCleanupLoading] = useState(false);
  const [cleanupMessage, setCleanupMessage] = useState<string | null>(null);

  // Create / edit problem form state
  const [showCreateProblem, setShowCreateProblem] = useState(false);
  const [editingProblemId, setEditingProblemId] = useState<string | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pDifficulty, setPDifficulty] = useState<Difficulty>('EASY');
  const [pStatement, setPStatement] = useState('');
  const [pInputFormat, setPInputFormat] = useState('Standard input');
  const [pOutputFormat, setPOutputFormat] = useState('Standard output');
  const [pConstraints, setPConstraints] = useState('1 <= n <= 10^5');
  const [pExIn, setPExIn] = useState('');
  const [pExOut, setPExOut] = useState('');

  // New test case form state
  const [tcInput, setTcInput] = useState('');
  const [tcExpected, setTcExpected] = useState('');
  const [tcHidden, setTcHidden] = useState(true);

  // Inline test case edit state
  const [editingTcId, setEditingTcId] = useState<string | null>(null);
  const [editTcInput, setEditTcInput] = useState('');
  const [editTcExpected, setEditTcExpected] = useState('');
  const [editTcHidden, setEditTcHidden] = useState(true);
  const [savingTc, setSavingTc] = useState(false);

  // Accessible confirmation dialog state (replaces window.confirm)
  const [confirmState, setConfirmState] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    action: () => Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const flashError = (err: unknown) => {
    setNotice(null);
    setError(err instanceof ApiClientError ? err.message : 'Request failed');
  };

  const loadTab = useCallback(
    async (active: AdminTab) => {
      setError(null);
      try {
        if (active === 'overview') {
          const { overview: data } = await adminApi.getOverview();
          setOverview(data);
        } else if (active === 'problems') {
          const { problems: list } = await adminApi.listProblems();
          setProblems(list);
        } else if (active === 'users') {
          const res = await adminApi.listUsers({
            search: userSearch.trim() || undefined,
            role: userRoleFilter || undefined,
            suspended: userStatusFilter || undefined,
            verified: userVerifiedFilter || undefined,
            sort: userSort || undefined,
          });
          setUsers(res.users);
        } else if (active === 'matches') {
          const res = await adminApi.listMatches({
            status: matchStatus || undefined,
            search: matchSearch.trim() || undefined,
          });
          setMatches(res.matches);
        } else if (active === 'audit') {
          const res = await adminApi.listAuditLogs({
            page: 1,
            action: auditActionFilter || undefined,
            targetType: auditTargetTypeFilter || undefined,
            search: auditSearch.trim() || undefined,
            from: auditFrom || undefined,
            to: auditTo || undefined,
          });
          setLogs(res.logs);
        }
      } catch (err) {
        flashError(err);
      }
    },
    [
      userSearch,
      userRoleFilter,
      userStatusFilter,
      userVerifiedFilter,
      userSort,
      matchStatus,
      matchSearch,
      auditActionFilter,
      auditTargetTypeFilter,
      auditSearch,
      auditFrom,
      auditTo,
    ],
  );

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const handleCreateProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const payload = {
        title: pTitle,
        slug: pSlug,
        difficulty: pDifficulty,
        statement: pStatement,
        inputFormat: pInputFormat,
        outputFormat: pOutputFormat,
        constraints: pConstraints,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        supportedLanguages: ['PYTHON3', 'CPP17'] as Array<'PYTHON3' | 'CPP17'>,
        starterCode: {
          PYTHON3:
            'import sys\n\ndef solve():\n    pass\n\nif __name__ == "__main__":\n    solve()\n',
          CPP17:
            '#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}\n',
        },
        examples: [{ input: pExIn, output: pExOut }],
      };

      if (editingProblemId) {
        await adminApi.updateProblem(editingProblemId, payload);
        setNotice('Problem updated successfully.');
        await handleSelectProblem(editingProblemId);
      } else {
        await adminApi.createProblem(payload);
        setNotice('Problem created successfully.');
      }

      setShowCreateProblem(false);
      setEditingProblemId(null);
      setPTitle('');
      setPSlug('');
      setPStatement('');
      setPExIn('');
      setPExOut('');
      await loadTab('problems');
    } catch (err) {
      flashError(err);
    }
  };

  const handleStartEditProblem = async (id: string) => {
    setError(null);
    try {
      const { problem } = await adminApi.getProblem(id);
      setSelectedProblem(problem);
      setEditingProblemId(problem.id);
      setPTitle(problem.title);
      setPSlug(problem.slug);
      setPDifficulty(problem.difficulty);
      setPStatement(problem.statement);
      setPInputFormat(problem.inputFormat);
      setPOutputFormat(problem.outputFormat);
      setPConstraints(problem.constraints);
      setPExIn(problem.examples[0]?.input ?? '');
      setPExOut(problem.examples[0]?.output ?? '');
      setShowCreateProblem(true);
    } catch (err) {
      flashError(err);
    }
  };

  const handleSelectProblem = async (id: string) => {
    setError(null);
    try {
      const { problem } = await adminApi.getProblem(id);
      setSelectedProblem(problem);
    } catch (err) {
      flashError(err);
    }
  };

  const handleDeleteProblem = (id: string) => {
    setConfirmState({
      title: 'Delete problem?',
      description:
        'Delete this problem and all of its test cases? Problems already used in matches cannot be deleted.',
      confirmLabel: 'Delete problem',
      action: async () => {
        await adminApi.deleteProblem(id);
        if (selectedProblem?.id === id) setSelectedProblem(null);
        setNotice('Problem deleted.');
        await loadTab('problems');
      },
    });
  };

  const handleAddTestCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProblem) return;
    try {
      const nextIndex =
        selectedProblem.testCases.length === 0
          ? 0
          : Math.max(...selectedProblem.testCases.map((t) => t.orderIndex)) + 1;
      await adminApi.createTestCase(selectedProblem.id, {
        orderIndex: nextIndex,
        input: tcInput,
        expectedOutput: tcExpected,
        isHidden: tcHidden,
        points: 1,
      });
      setTcInput('');
      setTcExpected('');
      setNotice('Test case added.');
      await handleSelectProblem(selectedProblem.id);
      await loadTab('problems');
    } catch (err) {
      flashError(err);
    }
  };

  const startEditTestCase = (tc: AdminTestCaseDTO) => {
    setEditingTcId(tc.id);
    setEditTcInput(tc.input);
    setEditTcExpected(tc.expectedOutput);
    setEditTcHidden(tc.isHidden);
  };

  const handleSaveTestCase = async (e: React.FormEvent, tcId: string) => {
    e.preventDefault();
    if (!selectedProblem) return;
    setSavingTc(true);
    setError(null);
    try {
      await adminApi.updateTestCase(tcId, {
        input: editTcInput,
        expectedOutput: editTcExpected,
        isHidden: editTcHidden,
      });
      setEditingTcId(null);
      setNotice('Test case updated.');
      await handleSelectProblem(selectedProblem.id);
      await loadTab('problems');
    } catch (err) {
      flashError(err);
    } finally {
      setSavingTc(false);
    }
  };

  const handleDeleteTestCase = (tcId: string) => {
    if (!selectedProblem) return;
    const problemId = selectedProblem.id;
    setConfirmState({
      title: 'Delete test case?',
      description: 'This test case will be permanently removed from the problem.',
      confirmLabel: 'Delete test case',
      action: async () => {
        await adminApi.deleteTestCase(tcId);
        if (editingTcId === tcId) setEditingTcId(null);
        setNotice('Test case deleted.');
        await handleSelectProblem(problemId);
        await loadTab('problems');
      },
    });
  };

  const handleToggleRole = async (target: AdminUserDTO) => {
    const nextRole = target.role === 'ADMIN' ? 'USER' : 'ADMIN';
    try {
      await adminApi.updateUserRole(target.id, nextRole);
      setNotice(`Updated ${target.username} to ${nextRole}.`);
      await loadTab('users');
    } catch (err) {
      flashError(err);
    }
  };

  const handleToggleSuspend = async (target: AdminUserDTO) => {
    try {
      await adminApi.updateUserSuspension(target.id, !target.isSuspended);
      setNotice(
        !target.isSuspended
          ? `Suspended ${target.username} and revoked active sessions.`
          : `Unsuspended ${target.username}.`,
      );
      await loadTab('users');
    } catch (err) {
      flashError(err);
    }
  };

  const handleCancelMatch = (matchId: string) => {
    setConfirmState({
      title: 'Force-cancel match?',
      description:
        'This will immediately cancel the active match and notify connected players.',
      confirmLabel: 'Force cancel',
      action: async () => {
        await adminApi.cancelMatch(matchId);
        setNotice('Match force-cancelled.');
        await loadTab('matches');
        if (selectedMatch?.id === matchId) {
          const { match } = await adminApi.getMatch(matchId);
          setSelectedMatch(match);
        }
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!confirmState) return;
    setConfirmBusy(true);
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (err) {
      setConfirmState(null);
      flashError(err);
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleInspectMatch = async (matchId: string) => {
    setError(null);
    try {
      const { match } = await adminApi.getMatch(matchId);
      setSelectedMatch(match);
    } catch (err) {
      flashError(err);
    }
  };

  const handleInspectUser = async (userId: string) => {
    setError(null);
    try {
      const { user } = await adminApi.getUser(userId);
      setInspectedUser(user);
    } catch (err) {
      flashError(err);
    }
  };

  const handleRevokeSessions = async (userId: string) => {
    setUserActionBusy(true);
    setError(null);
    try {
      const res = await adminApi.revokeUserSessions(userId);
      setNotice(
        `Revoked ${res.revokedCount} active session(s) and disconnected sockets.`,
      );
      if (inspectedUser && inspectedUser.id === userId) {
        const { user } = await adminApi.getUser(userId);
        setInspectedUser(user);
      }
      await loadTab('users');
    } catch (err) {
      flashError(err);
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleVerifyUserEmail = async (userId: string) => {
    setUserActionBusy(true);
    setError(null);
    try {
      await adminApi.verifyUserEmail(userId);
      setNotice('User email marked as verified.');
      if (inspectedUser && inspectedUser.id === userId) {
        const { user } = await adminApi.getUser(userId);
        setInspectedUser(user);
      }
      await loadTab('users');
    } catch (err) {
      flashError(err);
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleCleanupTokens = () => {
    setConfirmState({
      title: 'Clean expired and revoked tokens?',
      description:
        'Removes expired/revoked refresh sessions and expired/used password reset and email verification tokens. Active user sessions are unaffected.',
      confirmLabel: 'Run cleanup',
      action: async () => {
        setCleanupLoading(true);
        setCleanupMessage(null);
        try {
          const { result } = await adminApi.cleanupTokens();
          setCleanupMessage(
            `Removed ${result.revokedOrExpiredRefreshSessions} refresh sessions, ${result.expiredOrUsedPasswordResetTokens} reset tokens, and ${result.expiredOrUsedEmailVerificationTokens} verification tokens.`,
          );
          await loadTab('overview');
        } finally {
          setCleanupLoading(false);
        }
      },
    });
  };

  const handleReconcileMatches = async () => {
    setReconcileLoading(true);
    setError(null);
    try {
      const { result } = await adminApi.reconcileMatches();
      setNotice(
        `Reconciled: ${result.started} started, ${result.timedOut} timed out, ${result.forfeited} forfeited, ${result.expiredWaiting} expired waiting rooms.`,
      );
      await loadTab('matches');
    } catch (err) {
      flashError(err);
    } finally {
      setReconcileLoading(false);
    }
  };

  useEffect(() => {
    if (tab !== 'matches' || !matchAutoRefresh) return;
    const id = window.setInterval(() => {
      void loadTab('matches');
    }, 5000);
    return () => window.clearInterval(id);
  }, [tab, matchAutoRefresh, loadTab]);

  const handleBulkUserAction = async (
    action: 'SUSPEND' | 'UNSUSPEND' | 'REVOKE_SESSIONS',
  ) => {
    if (selectedUserIds.length === 0) return;
    setUserActionBusy(true);
    setError(null);
    try {
      const res = await adminApi.bulkUserAction({
        userIds: selectedUserIds,
        action,
      });
      setNotice(
        `Bulk ${action}: ${res.affectedCount} affected${res.skippedIds.length ? `, ${res.skippedIds.length} skipped` : ''}.`,
      );
      setSelectedUserIds([]);
      await loadTab('users');
    } catch (err) {
      flashError(err);
    } finally {
      setUserActionBusy(false);
    }
  };

  const handleForceDrawMatch = (matchId: string) => {
    setConfirmState({
      title: 'Force match to draw?',
      description:
        'Ends this active match immediately as TIMEOUT_DRAW with no winner. This cannot be undone.',
      confirmLabel: 'Force draw',
      action: async () => {
        await adminApi.forceDrawMatch(matchId, 'Admin intervention');
        setNotice('Match forced to TIMEOUT_DRAW.');
        await loadTab('matches');
      },
    });
  };

  const tabs: Array<{ id: AdminTab; label: string; Icon: typeof Shield }> = [
    { id: 'overview', label: 'Overview', Icon: Activity },
    { id: 'problems', label: 'Problems', Icon: BookOpen },
    { id: 'users', label: 'Users', Icon: Users },
    { id: 'matches', label: 'Matches', Icon: Shield },
    { id: 'submissions', label: 'Submissions', Icon: Code2 },
    { id: 'copilot', label: 'AI Copilot', Icon: Bot },
    { id: 'audit', label: 'Audit Log', Icon: ClipboardList },
  ];

  return (
    <div className="min-h-screen overflow-x-hidden bg-canvas text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-accent">
              Administrator Console
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-white">
              Platform Control Panel
            </h1>
          </div>
        </div>

        {/* Tabs */}
        <div
          className="mt-5 flex flex-wrap gap-2 border-b border-border-subtle pb-3"
          role="tablist"
        >
          {tabs.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setNotice(null);
                setTab(id);
              }}
              className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                tab === id
                  ? 'border-accent/40 bg-accent-muted text-accent'
                  : 'border-border-subtle bg-surface text-slate-300 hover:bg-surface-elevated'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>

        {error && (
          <p
            role="alert"
            className="mt-4 rounded-md border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-red-300"
          >
            {error}
          </p>
        )}
        {notice && (
          <p
            role="status"
            className="mt-4 rounded-md border border-success/40 bg-success/10 px-4 py-2.5 text-sm text-emerald-300"
          >
            {notice}
          </p>
        )}

        {/* OVERVIEW */}
        {tab === 'overview' && overview && (
          <div className="mt-6 space-y-6">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <p className="text-xs text-slate-400">Total Users</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-white">
                  {overview.users.total}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.users.admins} admin · {overview.users.suspended}{' '}
                  suspended
                </p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <p className="text-xs text-slate-400">Problems</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-white">
                  {overview.problems.total}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.problems.testCases} tests (
                  {overview.problems.hiddenTestCases} hidden)
                </p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <p className="text-xs text-slate-400">Active Matches</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-accent">
                  {overview.matches.waiting +
                    overview.matches.countdown +
                    overview.matches.live}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {overview.matches.finished} finished ·{' '}
                  {overview.matches.total} total
                </p>
              </div>
              <div className="rounded-lg border border-border-subtle bg-surface p-4">
                <p className="text-xs text-slate-400">Submissions</p>
                <p className="mt-2 font-mono text-2xl font-semibold text-white">
                  {overview.submissions.total}
                </p>
                <p className="mt-1 text-xs text-emerald-300">
                  {overview.submissions.accepted} accepted
                </p>
              </div>
            </div>

            <AdminRuntimeCard
              overview={overview}
              onCleanupTokens={handleCleanupTokens}
              cleanupLoading={cleanupLoading}
              cleanupMessage={cleanupMessage}
            />

            <AdminAnalyticsPanel />
          </div>
        )}

        {/* PROBLEMS & TEST CASES */}
        {tab === 'problems' && (
          <div className="mt-6 space-y-6">
            <AdminAiGenerator
              onProblemCreated={() => void loadTab('problems')}
            />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">
                Problem Bank ({problems.length})
              </h2>
              <Button
                type="button"
                size="sm"
                onClick={() => setShowCreateProblem((v) => !v)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {showCreateProblem ? 'Close form' : 'New problem'}
              </Button>
            </div>

            {showCreateProblem && (
              <form
                onSubmit={handleCreateProblem}
                className="space-y-3 rounded-lg border border-border-strong bg-surface p-5 text-xs"
              >
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    required
                    placeholder="Title"
                    value={pTitle}
                    onChange={(e) => setPTitle(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                  />
                  <input
                    required
                    placeholder="slug-kebab-case"
                    value={pSlug}
                    onChange={(e) => setPSlug(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 font-mono text-white"
                  />
                  <select
                    value={pDifficulty}
                    onChange={(e) =>
                      setPDifficulty(e.target.value as Difficulty)
                    }
                    className="rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                  >
                    <option value="EASY">EASY</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HARD">HARD</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={3}
                  placeholder="Problem statement"
                  value={pStatement}
                  onChange={(e) => setPStatement(e.target.value)}
                  className="w-full rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                />
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    required
                    placeholder="Input format"
                    value={pInputFormat}
                    onChange={(e) => setPInputFormat(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                  />
                  <input
                    required
                    placeholder="Output format"
                    value={pOutputFormat}
                    onChange={(e) => setPOutputFormat(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                  />
                  <input
                    required
                    placeholder="Constraints"
                    value={pConstraints}
                    onChange={(e) => setPConstraints(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 text-white"
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <textarea
                    rows={2}
                    placeholder="Example input"
                    value={pExIn}
                    onChange={(e) => setPExIn(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 font-mono text-white"
                  />
                  <textarea
                    rows={2}
                    placeholder="Example output"
                    value={pExOut}
                    onChange={(e) => setPExOut(e.target.value)}
                    className="rounded border border-border-strong bg-canvas px-3 py-2 font-mono text-white"
                  />
                </div>
                <Button type="submit" size="sm">
                  {editingProblemId ? 'Save changes' : 'Create problem'}
                </Button>
              </form>
            )}

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
                {problems.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => void handleSelectProblem(p.id)}
                      className="min-w-0 text-left hover:text-accent"
                    >
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium text-white">
                          {p.title}
                        </span>
                        <DifficultyBadge difficulty={p.difficulty} />
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                        {p.publicTestCases} public · {p.hiddenTestCases} hidden
                        · {p.matchCount} matches
                      </p>
                    </button>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${p.title}`}
                        onClick={() => void handleStartEditProblem(p.id)}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Delete ${p.title}`}
                        onClick={() => void handleDeleteProblem(p.id)}
                      >
                        <Trash2
                          className="h-3.5 w-3.5 text-danger"
                          aria-hidden="true"
                        />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface p-4 text-xs">
                {!selectedProblem ? (
                  <p className="py-8 text-center text-slate-400">
                    Select a problem to manage its public and hidden test cases.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-white">
                        {selectedProblem.title}
                      </h3>
                      <p className="font-mono text-[11px] text-slate-400">
                        {selectedProblem.slug} ·{' '}
                        {selectedProblem.testCases.length} test cases
                      </p>
                    </div>

                    <AdminProblemToolsPanel
                      problem={selectedProblem}
                      onCloned={(cloned) => {
                        void loadTab('problems');
                        setSelectedProblem(cloned);
                      }}
                      onTestCasesUpdated={() => {
                        void handleSelectProblem(selectedProblem.id);
                        void loadTab('problems');
                      }}
                    />

                    <form
                      onSubmit={handleAddTestCase}
                      className="space-y-2 rounded border border-border-strong bg-canvas p-3"
                    >
                      <textarea
                        rows={2}
                        required
                        placeholder="stdin input"
                        value={tcInput}
                        onChange={(e) => setTcInput(e.target.value)}
                        className="w-full rounded border border-border-strong bg-surface px-2.5 py-1.5 font-mono text-white"
                      />
                      <textarea
                        rows={2}
                        required
                        placeholder="expected stdout"
                        value={tcExpected}
                        onChange={(e) => setTcExpected(e.target.value)}
                        className="w-full rounded border border-border-strong bg-surface px-2.5 py-1.5 font-mono text-white"
                      />
                      <div className="flex items-center justify-between">
                        <label className="inline-flex items-center gap-2 text-slate-300">
                          <input
                            type="checkbox"
                            checked={tcHidden}
                            onChange={(e) => setTcHidden(e.target.checked)}
                          />
                          Hidden test case
                        </label>
                        <Button type="submit" size="sm">
                          Add test case
                        </Button>
                      </div>
                    </form>

                    <div className="max-h-96 divide-y divide-border-subtle overflow-y-auto rounded border border-border-subtle">
                      {selectedProblem.testCases.map((tc) => (
                        <div key={tc.id} className="p-2.5">
                          {editingTcId === tc.id ? (
                            <form
                              onSubmit={(e) => void handleSaveTestCase(e, tc.id)}
                              className="space-y-2"
                            >
                              <div className="grid gap-2 sm:grid-cols-2">
                                <textarea
                                  required
                                  rows={2}
                                  aria-label={`Edit input for test case ${tc.orderIndex}`}
                                  value={editTcInput}
                                  onChange={(e) =>
                                    setEditTcInput(e.target.value)
                                  }
                                  className="rounded border border-border-strong bg-canvas p-2 font-mono text-[11px] text-white"
                                />
                                <textarea
                                  required
                                  rows={2}
                                  aria-label={`Edit expected output for test case ${tc.orderIndex}`}
                                  value={editTcExpected}
                                  onChange={(e) =>
                                    setEditTcExpected(e.target.value)
                                  }
                                  className="rounded border border-border-strong bg-canvas p-2 font-mono text-[11px] text-white"
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                                  <input
                                    type="checkbox"
                                    checked={editTcHidden}
                                    onChange={(e) =>
                                      setEditTcHidden(e.target.checked)
                                    }
                                  />
                                  Hidden test case
                                </label>
                                <div className="flex gap-1.5">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    disabled={savingTc}
                                    onClick={() => setEditingTcId(null)}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    type="submit"
                                    size="sm"
                                    isLoading={savingTc}
                                  >
                                    Save test case
                                  </Button>
                                </div>
                              </div>
                            </form>
                          ) : (
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                    tc.isHidden
                                      ? 'border-warning/40 bg-warning/10 text-amber-300'
                                      : 'border-success/40 bg-success/10 text-emerald-300'
                                  }`}
                                >
                                  #{tc.orderIndex}{' '}
                                  {tc.isHidden ? 'HIDDEN' : 'PUBLIC'}
                                </span>
                                <pre className="mt-1 truncate font-mono text-[11px] text-slate-300">
                                  in: {tc.input.replaceAll('\n', '\\n')} → out:{' '}
                                  {tc.expectedOutput.replaceAll('\n', '\\n')}
                                </pre>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Edit test case ${tc.orderIndex}`}
                                  onClick={() => startEditTestCase(tc)}
                                >
                                  <Pencil
                                    className="h-3.5 w-3.5 text-slate-300"
                                    aria-hidden="true"
                                  />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={`Delete test case ${tc.orderIndex}`}
                                  onClick={() => handleDeleteTestCase(tc.id)}
                                >
                                  <Trash2
                                    className="h-3.5 w-3.5 text-danger"
                                    aria-hidden="true"
                                  />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* USERS */}
        {tab === 'users' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                placeholder="Search username or email..."
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                className="w-full rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-white sm:w-64"
              />
              <select
                aria-label="Filter users by role"
                value={userRoleFilter}
                onChange={(e) => setUserRoleFilter(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All roles</option>
                <option value="USER">USER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <select
                aria-label="Filter users by status"
                value={userStatusFilter}
                onChange={(e) => setUserStatusFilter(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All status</option>
                <option value="false">Active</option>
                <option value="true">Suspended</option>
              </select>
              <select
                aria-label="Filter users by verification"
                value={userVerifiedFilter}
                onChange={(e) => setUserVerifiedFilter(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All verification</option>
                <option value="true">Verified</option>
                <option value="false">Unverified</option>
              </select>
              <select
                aria-label="Sort users"
                value={userSort}
                onChange={(e) => setUserSort(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">Newest first</option>
                <option value="matches">Most matches</option>
                <option value="submissions">Most submissions</option>
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadTab('users')}
              >
                Search
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={users.length === 0}
                onClick={() =>
                  exportRowsToCsv(
                    'admin-users.csv',
                    [
                      'ID',
                      'Username',
                      'Email',
                      'Role',
                      'Suspended',
                      'Verified',
                      'ActiveSessions',
                      'Matches',
                      'Submissions',
                      'CreatedAt',
                    ],
                    users.map((u) => [
                      u.id,
                      u.username,
                      u.email,
                      u.role,
                      u.isSuspended,
                      Boolean(u.emailVerifiedAt),
                      u.activeSessionCount ?? 0,
                      u.matchCount,
                      u.submissionCount,
                      u.createdAt,
                    ]),
                  )
                }
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </Button>
            </div>

            {selectedUserIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-accent/30 bg-accent/10 px-3 py-2 text-xs">
                <span className="font-medium text-white">
                  {selectedUserIds.length} selected
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={userActionBusy}
                  onClick={() => void handleBulkUserAction('SUSPEND')}
                >
                  Bulk suspend
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={userActionBusy}
                  onClick={() => void handleBulkUserAction('UNSUSPEND')}
                >
                  Bulk unsuspend
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={userActionBusy}
                  onClick={() => void handleBulkUserAction('REVOKE_SESSIONS')}
                >
                  Bulk sign-out
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelectedUserIds([])}
                >
                  Clear
                </Button>
              </div>
            )}

            <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
              {users.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-400">
                  No users match the current filters.
                </p>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentAdmin?.id;
                  const checked = selectedUserIds.includes(u.id);
                  return (
                    <div
                      key={u.id}
                      className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select user ${u.username}`}
                          checked={checked}
                          onChange={() =>
                            setSelectedUserIds((prev) =>
                              prev.includes(u.id)
                                ? prev.filter((x) => x !== u.id)
                                : [...prev, u.id],
                            )
                          }
                          className="mt-0.5 rounded border-slate-600 bg-slate-900"
                        />
                        <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-medium text-white">
                            {u.username}
                          </span>
                          <span className="rounded border border-border-strong bg-canvas px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                            {u.role}
                          </span>
                          {u.emailVerifiedAt ? (
                            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" />
                              VERIFIED
                            </span>
                          ) : (
                            <span className="rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                              UNVERIFIED
                            </span>
                          )}
                          {u.isSuspended && (
                            <span className="rounded border border-danger/40 bg-danger/10 px-1.5 py-0.5 font-mono text-[10px] text-red-300">
                              SUSPENDED
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 break-all text-slate-400">
                          {u.email} · {u.matchCount} matches ·{' '}
                          {u.submissionCount} submissions ·{' '}
                          {u.activeSessionCount ?? 0} sessions
                        </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => void handleInspectUser(u.id)}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Inspect
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={userActionBusy}
                          onClick={() => void handleRevokeSessions(u.id)}
                        >
                          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                          Sign out
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={isSelf && u.role === 'ADMIN'}
                          onClick={() => void handleToggleRole(u)}
                        >
                          {u.role === 'ADMIN' ? 'Demote' : 'Make Admin'}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isSelf && !u.isSuspended}
                          onClick={() => void handleToggleSuspend(u)}
                        >
                          <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                          {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* MATCHES */}
        {tab === 'matches' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                placeholder="Search room code or problem..."
                value={matchSearch}
                onChange={(e) => setMatchSearch(e.target.value)}
                className="w-full rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-white sm:w-64"
              />
              <select
                aria-label="Filter matches by status"
                value={matchStatus}
                onChange={(e) => setMatchStatus(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-white"
              >
                <option value="">All statuses</option>
                <option value="WAITING">WAITING</option>
                <option value="COUNTDOWN">COUNTDOWN</option>
                <option value="LIVE">LIVE</option>
                <option value="FINISHED">FINISHED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="EXPIRED">EXPIRED</option>
              </select>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadTab('matches')}
              >
                Search
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={reconcileLoading}
                onClick={() => void handleReconcileMatches()}
              >
                Reconcile overdue matches
              </Button>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={matchAutoRefresh}
                  onChange={(e) => setMatchAutoRefresh(e.target.checked)}
                />
                Auto-refresh (5s)
              </label>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
                {matches.map((m) => {
                  const isActive =
                    m.status === 'WAITING' ||
                    m.status === 'COUNTDOWN' ||
                    m.status === 'LIVE';
                  return (
                    <div
                      key={m.id}
                      className="flex flex-col gap-2 px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                    >
                      <button
                        type="button"
                        onClick={() => void handleInspectMatch(m.id)}
                        className="min-w-0 text-left hover:text-accent"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-white">
                            {m.roomCode}
                          </span>
                          <span className="rounded border border-accent/30 bg-accent-muted px-1.5 py-0.5 font-mono text-[10px] text-accent">
                            {m.status}
                          </span>
                          {m.problemTitle && (
                            <span className="text-slate-300">
                              {m.problemTitle}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-slate-400">
                          Players:{' '}
                          {m.players.map((p) => p.username).join(', ') ||
                            'None'}{' '}
                          · {m.submissionCount} submissions
                        </p>
                      </button>
                      {isActive && (
                        <div className="flex flex-wrap gap-1">
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => handleForceDrawMatch(m.id)}
                          >
                            Force draw
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => void handleCancelMatch(m.id)}
                          >
                            <XCircle
                              className="h-3.5 w-3.5 text-danger"
                              aria-hidden="true"
                            />
                            Force cancel
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="rounded-lg border border-border-subtle bg-surface p-4 text-xs">
                {!selectedMatch ? (
                  <p className="py-10 text-center text-slate-400">
                    Click any match to inspect players and submitted source
                    code.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="border-b border-border-subtle pb-3">
                      <h3 className="font-mono text-sm font-semibold text-white">
                        Room {selectedMatch.roomCode} · {selectedMatch.status}
                      </h3>
                      <p className="mt-0.5 text-slate-400">
                        {selectedMatch.problemTitle ?? 'No problem assigned'} ·{' '}
                        {selectedMatch.submissions.length} submissions
                      </p>
                    </div>

                    {selectedMatch.submissions.length === 0 ? (
                      <p className="text-slate-400">
                        No submissions recorded in this match.
                      </p>
                    ) : (
                      <div className="max-h-[420px] space-y-3 overflow-y-auto pr-1">
                        {selectedMatch.submissions.map((sub) => (
                          <div
                            key={sub.id}
                            className="rounded-md border border-border-subtle bg-[#0B0D12] p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-medium text-white">
                                  {sub.username}
                                </span>
                                <VerdictBadge verdict={sub.verdict} />
                                <span className="font-mono text-[10px] text-slate-400">
                                  {sub.language}
                                </span>
                              </div>
                              <span className="font-mono text-slate-300">
                                {sub.passed}/{sub.total} passed
                              </span>
                            </div>
                            <pre className="mt-2 max-h-56 overflow-auto rounded border border-border-subtle bg-[#11141C] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
                              {sub.code}
                            </pre>
                            {sub.errorMessage && (
                              <pre className="mt-2 overflow-x-auto rounded bg-danger/10 p-2 font-mono text-[11px] text-red-300">
                                {sub.errorMessage}
                              </pre>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SUBMISSIONS */}
        {tab === 'submissions' && (
          <div className="mt-6">
            <AdminSubmissionsTab />
          </div>
        )}

        {/* AI COPILOT */}
        {tab === 'copilot' && <AdminAiCopilotTab />}

        {/* AUDIT LOG */}
        {tab === 'audit' && (
          <div className="mt-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                placeholder="Search action, target ID, or admin..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="w-full rounded-md border border-border-strong bg-surface px-3 py-1.5 text-xs text-white sm:w-64"
              />
              <select
                aria-label="Filter audit logs by action"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All actions</option>
                <option value="USER_ROLE_UPDATED">USER_ROLE_UPDATED</option>
                <option value="USER_SUSPENDED">USER_SUSPENDED</option>
                <option value="USER_UNSUSPENDED">USER_UNSUSPENDED</option>
                <option value="USER_SESSIONS_REVOKED">
                  USER_SESSIONS_REVOKED
                </option>
                <option value="USER_EMAIL_VERIFIED_BY_ADMIN">
                  USER_EMAIL_VERIFIED_BY_ADMIN
                </option>
                <option value="SUBMISSION_INSPECTED">
                  SUBMISSION_INSPECTED
                </option>
                <option value="PROBLEM_CREATED">PROBLEM_CREATED</option>
                <option value="PROBLEM_UPDATED">PROBLEM_UPDATED</option>
                <option value="PROBLEM_DELETED">PROBLEM_DELETED</option>
                <option value="MATCH_FORCE_CANCELLED">
                  MATCH_FORCE_CANCELLED
                </option>
                <option value="MAINTENANCE_TOKENS_CLEANED">
                  MAINTENANCE_TOKENS_CLEANED
                </option>
                <option value="MAINTENANCE_MATCHES_RECONCILED">
                  MAINTENANCE_MATCHES_RECONCILED
                </option>
                <option value="PROBLEM_CLONED">PROBLEM_CLONED</option>
                <option value="PROBLEM_DRY_RUN">PROBLEM_DRY_RUN</option>
                <option value="TEST_CASES_BULK_IMPORTED">
                  TEST_CASES_BULK_IMPORTED
                </option>
                <option value="USER_SESSION_REVOKED">
                  USER_SESSION_REVOKED
                </option>
                <option value="USER_PASSWORD_RESET_SENT">
                  USER_PASSWORD_RESET_SENT
                </option>
              </select>
              <select
                aria-label="Filter audit logs by target type"
                value={auditTargetTypeFilter}
                onChange={(e) => setAuditTargetTypeFilter(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">All targets</option>
                <option value="User">User</option>
                <option value="PROBLEM">Problem</option>
                <option value="MATCH">Match</option>
                <option value="Submission">Submission</option>
                <option value="System">System</option>
              </select>
              <input
                type="date"
                aria-label="Audit log from date"
                value={auditFrom}
                onChange={(e) => setAuditFrom(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              />
              <input
                type="date"
                aria-label="Audit log to date"
                value={auditTo}
                onChange={(e) => setAuditTo(e.target.value)}
                className="rounded-md border border-border-strong bg-surface px-2.5 py-1.5 text-xs text-white"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void loadTab('audit')}
              >
                Filter
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={logs.length === 0}
                onClick={() =>
                  exportRowsToCsv(
                    'admin-audit-logs.csv',
                    [
                      'ID',
                      'Action',
                      'Admin',
                      'TargetType',
                      'TargetId',
                      'CreatedAt',
                    ],
                    logs.map((l) => [
                      l.id,
                      l.action,
                      l.adminUsername,
                      l.targetType,
                      l.targetId,
                      l.createdAt,
                    ]),
                  )
                }
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Export CSV
              </Button>
            </div>

            <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
              {logs.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-slate-400">
                  No admin actions recorded yet.
                </p>
              ) : (
                logs.map((l) => {
                  const hasDetails = l.details !== null && l.details !== undefined;
                  const expanded = expandedAuditId === l.id;
                  return (
                    <div key={l.id} className="px-4 py-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-mono font-semibold text-accent">
                            {l.action}
                          </span>{' '}
                          <span className="text-slate-300">
                            by{' '}
                            <span className="font-mono">{l.adminUsername}</span>{' '}
                            on {l.targetType}:{l.targetId}
                          </span>
                        </div>
                        <div className="flex items-center gap-3">
                          {hasDetails && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedAuditId(expanded ? null : l.id)
                              }
                              className="text-[11px] font-medium text-accent hover:text-blue-400"
                            >
                              {expanded ? 'Hide details' : 'View details'}
                            </button>
                          )}
                          <span className="font-mono text-slate-500">
                            {new Date(l.createdAt).toLocaleString()}
                          </span>
                        </div>
                      </div>
                      {expanded && hasDetails && (
                        <pre className="mt-2 overflow-x-auto rounded border border-slate-800 bg-slate-950 p-2.5 font-mono text-[10px] text-slate-300">
                          {JSON.stringify(l.details, null, 2)}
                        </pre>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {inspectedUser && (
        <AdminUserDetailModal
          user={inspectedUser}
          onClose={() => setInspectedUser(null)}
          onRevokeSessions={(id) => void handleRevokeSessions(id)}
          onVerifyEmail={(id) => void handleVerifyUserEmail(id)}
          busy={userActionBusy}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel ?? 'Confirm'}
        variant="danger"
        isLoading={confirmBusy}
        onConfirm={() => void executeConfirmedAction()}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />
    </div>
  );
}
