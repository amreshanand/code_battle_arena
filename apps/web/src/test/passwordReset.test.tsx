import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

function LocationSearchProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

vi.mock('../services/auth', () => ({
  authApi: {
    forgotPassword: vi.fn(),
    resetPassword: vi.fn(),
  },
}));

describe('Milestone C3.1 — Forgot & Reset Password UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('validates email and shows generic confirmation on ForgotPasswordPage', async () => {
    vi.mocked(authApi.forgotPassword).mockResolvedValue({
      message:
        'If an account matches that email, a password reset link has been sent.',
    });

    render(
      <MemoryRouter initialEntries={['/forgot-password']}>
        <Routes>
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/login" element={<div>Login View</div>} />
        </Routes>
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(
      await screen.findByText(/please enter a valid email address/i),
    ).toBeInTheDocument();
    expect(authApi.forgotPassword).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email address/i), 'alice@example.com');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));

    await waitFor(() => {
      expect(authApi.forgotPassword).toHaveBeenCalledWith({
        email: 'alice@example.com',
      });
    });
    expect(
      await screen.findByText(/if an account matches that email/i),
    ).toBeInTheDocument();
  });

  it('shows missing-token error when ResetPasswordPage has no token query param', () => {
    render(
      <MemoryRouter initialEntries={['/reset-password']}>
        <Routes>
          <Route path="/reset-password" element={<ResetPasswordPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/missing a token or is invalid/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /request a new reset link/i }),
    ).toHaveAttribute('href', '/forgot-password');
  });

  it('validates password match/policy, shows expired token error, and renders success state', async () => {
    vi.mocked(authApi.resetPassword)
      .mockRejectedValueOnce(
        new ApiClientError(400, {
          code: 'RESET_TOKEN_EXPIRED',
          message:
            'This password reset link has expired. Please request a new one.',
        }),
      )
      .mockResolvedValueOnce({
        message:
          'Your password has been reset successfully. Please sign in with your new password.',
      });

    render(
      <MemoryRouter initialEntries={['/reset-password?token=valid-token-123']}>
        <Routes>
          <Route
            path="/reset-password"
            element={
              <>
                <ResetPasswordPage />
                <LocationSearchProbe />
              </>
            }
          />
          <Route path="/login" element={<div>Login View</div>} />
        </Routes>
      </MemoryRouter>,
    );

    // Token must be stripped from URL search immediately after capture.
    await waitFor(() => {
      expect(screen.getByTestId('location-search')).toHaveTextContent(/^$/);
    });

    const user = userEvent.setup();

    await user.type(screen.getByLabelText(/^new password$/i), 'short');
    await user.type(screen.getByLabelText(/confirm new password/i), 'different');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(
      await screen.findByText(/at least 8 characters/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
    expect(authApi.resetPassword).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText(/^new password$/i));
    await user.clear(screen.getByLabelText(/confirm new password/i));
    await user.type(screen.getByLabelText(/^new password$/i), 'StrongPass123');
    await user.type(screen.getByLabelText(/confirm new password/i), 'StrongPass123');
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    expect(
      await screen.findByText(/link has expired/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /request a new reset link/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /reset password/i }));
    expect(
      await screen.findByText(/password has been reset successfully/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /sign in/i })).toHaveAttribute(
      'href',
      '/login',
    );
  });
});
