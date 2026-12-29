import type {
  AdminAuditLogDTO,
  AdminCreateProblemInput,
  AdminCreateTestCaseInput,
  AdminMatchDetailDTO,
  AdminMatchItemDTO,
  AdminOverviewDTO,
  AdminPagination,
  AdminProblemDetailDTO,
  AdminProblemListItemDTO,
  AdminTestCaseDTO,
  AdminUpdateProblemInput,
  AdminUpdateTestCaseInput,
  AdminUserDTO,
  UserRole,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const adminApi = {
  getOverview: () =>
    apiRequest<{ overview: AdminOverviewDTO }>('/admin/overview', {
      method: 'GET',
    }),

  listUsers: (params: { page?: number; limit?: number; search?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.search) qs.set('search', params.search);
    const suffix = qs.toString();
    return apiRequest<{ users: AdminUserDTO[]; pagination: AdminPagination }>(
      suffix ? `/admin/users?${suffix}` : '/admin/users',
      { method: 'GET' },
    );
  },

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

  listMatches: (params: { page?: number; status?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.status) qs.set('status', params.status);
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

  listAuditLogs: (page = 1) =>
    apiRequest<{ logs: AdminAuditLogDTO[]; pagination: AdminPagination }>(
      `/admin/audit-logs?page=${page}&limit=20`,
      { method: 'GET' },
    ),
};
