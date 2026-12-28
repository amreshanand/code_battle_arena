import type {
  PublicProfileResponse,
  UpdateUserPreferencesInput,
  UserPreferencesResponse,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const preferencesApi = {
  get: () =>
    apiRequest<UserPreferencesResponse>('/users/me/preferences', {
      method: 'GET',
    }),

  update: (input: UpdateUserPreferencesInput) =>
    apiRequest<UserPreferencesResponse>('/users/me/preferences', {
      method: 'PATCH',
      body: input,
    }),

  reset: () =>
    apiRequest<UserPreferencesResponse>('/users/me/preferences/reset', {
      method: 'POST',
    }),

  getPublicProfile: (username: string) =>
    apiRequest<PublicProfileResponse>(
      `/users/${encodeURIComponent(username)}/profile`,
      { method: 'GET' },
    ),
};
