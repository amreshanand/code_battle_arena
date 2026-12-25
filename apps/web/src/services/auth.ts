import type {
  AuthSessionResponse,
  LoginInput,
  SignupInput,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const authApi = {
  signup: (input: SignupInput) =>
    apiRequest<AuthSessionResponse>('/auth/signup', {
      method: 'POST',
      body: input,
      skipAuthRefresh: true,
    }),

  login: (input: LoginInput) =>
    apiRequest<AuthSessionResponse>('/auth/login', {
      method: 'POST',
      body: input,
      skipAuthRefresh: true,
    }),

  logout: () =>
    apiRequest<{ message: string }>('/auth/logout', {
      method: 'POST',
      skipAuthRefresh: true,
    }),

  me: () =>
    apiRequest<AuthSessionResponse>('/auth/me', {
      method: 'GET',
    }),
};
