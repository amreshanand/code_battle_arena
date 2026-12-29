import type {
  AuthSessionResponse,
  ForgotPasswordInput,
  LoginInput,
  ResetPasswordInput,
  SignupInput,
  VerifyEmailInput,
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

  forgotPassword: (input: ForgotPasswordInput) =>
    apiRequest<{ message: string }>('/auth/forgot-password', {
      method: 'POST',
      body: input,
      skipAuthRefresh: true,
    }),

  resetPassword: (input: ResetPasswordInput) =>
    apiRequest<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: input,
      skipAuthRefresh: true,
    }),

  verifyEmail: (input: VerifyEmailInput) =>
    apiRequest<{ message: string; alreadyVerified: boolean }>(
      '/auth/verify-email',
      {
        method: 'POST',
        body: input,
        skipAuthRefresh: true,
      },
    ),

  resendVerification: () =>
    apiRequest<{ message: string }>('/auth/resend-verification', {
      method: 'POST',
    }),

  me: () =>
    apiRequest<AuthSessionResponse>('/auth/me', {
      method: 'GET',
    }),
};
