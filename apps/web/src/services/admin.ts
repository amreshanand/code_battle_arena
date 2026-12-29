import type {
  AdminAnalyticsDTO,
  AdminAuditLogDTO,
  AdminBulkTestCasesInput,
  AdminCloneProblemInput,
  AdminCreateProblemInput,
  AdminCreateTestCaseInput,
  AdminDryRunInput,
  AdminDryRunResultDTO,
  AdminMatchDetailDTO,
  AdminMatchItemDTO,
  AdminOverviewDTO,
  AdminPagination,
  AdminProblemDetailDTO,
  AdminProblemListItemDTO,
  AdminSubmissionInspectDTO,
  AdminSubmissionListItemDTO,
  AdminTestCaseDTO,
  AdminTokenCleanupResultDTO,
  AdminUpdateProblemInput,
  AdminUpdateTestCaseInput,
  AdminUserDetailDTO,
  AdminUserDTO,
  AdminUserSessionDTO,
  UserRole,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const adminApi = {
  getOverview: () =>
    apiRequest<{ overview: AdminOverviewDTO }>('/admin/overview', {
      method: 'GET',
    }),

  getAnalytics: () =>
    apiRequest<{ analytics: AdminAnalyticsDTO }>('/admin/analytics', {
      method: 'GET',
    }),

  reconcileMatches: () =>
    apiRequest<{
      result: {
        started: number;
        timedOut: number;
        forfeited: number;
        expiredWaiting: number;
      };
    }>('/admin/maintenance/reconcile-matches', { method: 'POST' }),

  listUsers: (
    params: {
      page?: number;
      limit?: number;
      search?: string;
      role?: string;
      suspended?: string;
      verified?: string;
      sort?: string;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search) qs.set('search', params.search);
    if (params.role) qs.set('role', params.role);
    if (params.suspended) qs.set('suspended', params.suspended);
    if (params.verified) qs.set('verified', params.verified);
    if (params.sort) qs.set('sort', params.sort);
    const suffix = qs.toString();
    return apiRequest<{ users: AdminUserDTO[]; pagination: AdminPagination }>(
      suffix ? `/admin/users?${suffix}` : '/admin/users',
      { method: 'GET' },
    );
  },

  bulkUserAction: (input: {
    userIds: string[];
    action: 'SUSPEND' | 'UNSUSPEND' | 'REVOKE_SESSIONS';
    reason?: string;
  }) =>
    apiRequest<{ affectedCount: number; skippedIds: string[] }>(
      '/admin/users/bulk-action',
      { method: 'POST', body: input },
    ),

  getUser: (userId: string) =>
    apiRequest<{ user: AdminUserDetailDTO }>(
      `/admin/users/${encodeURIComponent(userId)}`,
      { method: 'GET' },
    ),

  revokeUserSessions: (userId: string) =>
    apiRequest<{ revokedCount: number }>(
      `/admin/users/${encodeURIComponent(userId)}/revoke-sessions`,
      { method: 'POST' },
    ),

  verifyUserEmail: (userId: string) =>
    apiRequest<{ user: AdminUserDTO }>(
      `/admin/users/${encodeURIComponent(userId)}/verify-email`,
      { method: 'POST' },
    ),

  listUserSessions: (userId: string) =>
    apiRequest<{ sessions: AdminUserSessionDTO[] }>(
      `/admin/users/${encodeURIComponent(userId)}/sessions`,
      { method: 'GET' },
    ),

  revokeSingleUserSession: (userId: string, sessionId: string) =>
    apiRequest<{ revoked: boolean }>(
      `/admin/users/${encodeURIComponent(userId)}/sessions/${encodeURIComponent(sessionId)}`,
      { method: 'DELETE' },
    ),

  sendUserPasswordReset: (userId: string) =>
    apiRequest<{ message: string }>(
      `/admin/users/${encodeURIComponent(userId)}/send-password-reset`,
      { method: 'POST' },
    ),

  updateUserRole: (userId: string, role: UserRole) =>
    apiRequest<{ user: AdminUserDTO }>(
      `/admin/users/${encodeURIComponent(userId)}/role`,
      { method: 'PATCH', body: { role } },
    ),

  updateUserSuspension: (
    userId: string,
    isSuspended: boolean,
    reason?: string,
  ) =>
    apiRequest<{ user: AdminUserDTO }>(
      `/admin/users/${encodeURIComponent(userId)}/suspension`,
      { method: 'PATCH', body: { isSuspended, reason } },
    ),

  listProblems: () =>
    apiRequest<{ problems: AdminProblemListItemDTO[] }>('/admin/problems', {
      method: 'GET',
    }),

  getProblem: (problemId: string) =>
    apiRequest<{ problem: AdminProblemDetailDTO }>(
      `/admin/problems/${encodeURIComponent(problemId)}`,
      { method: 'GET' },
    ),

  createProblem: (input: AdminCreateProblemInput) =>
    apiRequest<{ problem: AdminProblemDetailDTO }>('/admin/problems', {
      method: 'POST',
      body: input,
    }),

  updateProblem: (problemId: string, input: AdminUpdateProblemInput) =>
    apiRequest<{ problem: AdminProblemDetailDTO }>(
      `/admin/problems/${encodeURIComponent(problemId)}`,
      { method: 'PATCH', body: input },
    ),

  deleteProblem: (problemId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/admin/problems/${encodeURIComponent(problemId)}`,
      { method: 'DELETE' },
    ),

  createTestCase: (problemId: string, input: AdminCreateTestCaseInput) =>
    apiRequest<{ testCase: AdminTestCaseDTO }>(
      `/admin/problems/${encodeURIComponent(problemId)}/test-cases`,
      { method: 'POST', body: input },
    ),

  updateTestCase: (testCaseId: string, input: AdminUpdateTestCaseInput) =>
    apiRequest<{ testCase: AdminTestCaseDTO }>(
      `/admin/test-cases/${encodeURIComponent(testCaseId)}`,
      { method: 'PATCH', body: input },
    ),

  deleteTestCase: (testCaseId: string) =>
    apiRequest<{ deleted: boolean }>(
      `/admin/test-cases/${encodeURIComponent(testCaseId)}`,
      { method: 'DELETE' },
    ),

  cloneProblem: (problemId: string, input: AdminCloneProblemInput = {}) =>
    apiRequest<{ problem: AdminProblemDetailDTO }>(
      `/admin/problems/${encodeURIComponent(problemId)}/clone`,
      { method: 'POST', body: input },
    ),

  bulkImportTestCases: (problemId: string, input: AdminBulkTestCasesInput) =>
    apiRequest<{ importedCount: number; testCases: AdminTestCaseDTO[] }>(
      `/admin/problems/${encodeURIComponent(problemId)}/test-cases/bulk`,
      { method: 'POST', body: input },
    ),

  dryRunProblem: (problemId: string, input: AdminDryRunInput) =>
    apiRequest<{ result: AdminDryRunResultDTO }>(
      `/admin/problems/${encodeURIComponent(problemId)}/dry-run`,
      { method: 'POST', body: input },
    ),

  listMatches: (
    params: { page?: number; status?: string; search?: string } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.status) qs.set('status', params.status);
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString();
    return apiRequest<{
      matches: AdminMatchItemDTO[];
      pagination: AdminPagination;
    }>(suffix ? `/admin/matches?${suffix}` : '/admin/matches', {
      method: 'GET',
    });
  },

  getMatch: (matchId: string) =>
    apiRequest<{ match: AdminMatchDetailDTO }>(
      `/admin/matches/${encodeURIComponent(matchId)}`,
      { method: 'GET' },
    ),

  cancelMatch: (matchId: string) =>
    apiRequest<{ match: AdminMatchItemDTO }>(
      `/admin/matches/${encodeURIComponent(matchId)}/cancel`,
      { method: 'POST' },
    ),

  forceDrawMatch: (matchId: string, reason?: string) =>
    apiRequest<{ match: AdminMatchItemDTO }>(
      `/admin/matches/${encodeURIComponent(matchId)}/force-draw`,
      { method: 'POST', body: { reason } },
    ),

  rejudgeSubmission: (submissionId: string) =>
    apiRequest<{ queued: boolean; submissionId: string }>(
      `/admin/submissions/${encodeURIComponent(submissionId)}/rejudge`,
      { method: 'POST' },
    ),

  listSubmissions: (
    params: {
      page?: number;
      limit?: number;
      verdict?: string;
      language?: string;
      search?: string;
    } = {},
  ) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.verdict) qs.set('verdict', params.verdict);
    if (params.language) qs.set('language', params.language);
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString();
    return apiRequest<{
      submissions: AdminSubmissionListItemDTO[];
      pagination: AdminPagination;
    }>(suffix ? `/admin/submissions?${suffix}` : '/admin/submissions', {
      method: 'GET',
    });
  },

  getSubmission: (submissionId: string) =>
    apiRequest<{ submission: AdminSubmissionInspectDTO }>(
      `/admin/submissions/${encodeURIComponent(submissionId)}`,
      { method: 'GET' },
    ),

  cleanupTokens: () =>
    apiRequest<{ result: AdminTokenCleanupResultDTO }>(
      '/admin/maintenance/cleanup-tokens',
      { method: 'POST' },
    ),

  listAuditLogs: (
    params:
      | number
      | {
          page?: number;
          action?: string;
          targetType?: string;
          search?: string;
          from?: string;
          to?: string;
        } = 1,
  ) => {
    const opts = typeof params === 'number' ? { page: params } : params;
    const qs = new URLSearchParams();
    qs.set('page', String(opts.page ?? 1));
    qs.set('limit', '20');
    if (opts.action) qs.set('action', opts.action);
    if (opts.targetType) qs.set('targetType', opts.targetType);
    if (opts.search) qs.set('search', opts.search);
    if (opts.from) qs.set('from', opts.from);
    if (opts.to) qs.set('to', opts.to);
    return apiRequest<{ logs: AdminAuditLogDTO[]; pagination: AdminPagination }>(
      `/admin/audit-logs?${qs.toString()}`,
      { method: 'GET' },
    );
  },
};
