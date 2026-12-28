import type {
  MatchHistoryResponse,
  UserInsightsResponse,
  UserStatsResponse,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export interface ListMatchesParams {
  page?: number;
  limit?: number;
  status?: string;
  outcome?: 'WIN' | 'LOSS' | 'DRAW' | '';
}

export const historyApi = {
  getStats: () =>
    apiRequest<UserStatsResponse>('/users/me/stats', { method: 'GET' }),

  getInsights: () =>
    apiRequest<UserInsightsResponse>('/users/me/insights', { method: 'GET' }),

  listMatches: (params: ListMatchesParams = {}) => {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.status) search.set('status', params.status);
    if (params.outcome) search.set('outcome', params.outcome);
    const qs = search.toString();
    return apiRequest<MatchHistoryResponse>(
      qs ? `/matches?${qs}` : '/matches',
      { method: 'GET' },
    );
  },
};
