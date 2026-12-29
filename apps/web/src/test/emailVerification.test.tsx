import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VerifyEmailPage } from '../pages/VerifyEmailPage';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

vi.mock('../services/auth', () => ({
  authApi: {
    verifyEmail: vi.fn(),
    resendVerification: vi.fn(),
  },
}));

function LocationSearchProbe() {
  const location = useLocation();
  return <div data-testid="location-search">{location.search}</div>;
}

describe('Milestone C3.2 — VerifyEmailPage UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows error state when verification token is missing', () => {
    render(
      <MemoryRouter initialEntries={['/verify-email']}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/missing a token or is invalid/i),
    ).toBeInTheDocument();
  });

  it('strips token from URL immediately and displays success state', async () => {
    vi.mocked(authApi.verifyEmail).mockResolvedValue({
      message: 'Your email address has been verified.',
      alreadyVerified: false,
    });

    render(
      <MemoryRouter initialEntries={['/verify-email?token=verify-abc-123']}>
        <Routes>
          <Route
            path="/verify-email"
            element={
              <>
                <VerifyEmailPage />
                <LocationSearchProbe />
              </>
            }
          />
          <Route path="/settings" element={<div>Settings View</div>} />
          <Route path="/login" element={<div>Login View</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('location-search')).toHaveTextContent(/^$/);
    });
    expect(authApi.verifyEmail).toHaveBeenCalledWith({
      token: 'verify-abc-123',
    });
    expect(
      await screen.findByText(/your email address has been verified/i),
    ).toBeInTheDocument();
  });

  it('displays error message when verification token is expired', async () => {
    vi.mocked(authApi.verifyEmail).mockRejectedValue(
      new ApiClientError(400, {
        code: 'VERIFICATION_TOKEN_EXPIRED',
        message: 'This verification link has expired. Please request a new one.',
      }),
    );

    render(
      <MemoryRouter initialEntries={['/verify-email?token=expired-123']}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/verification link has expired/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /manage verification in settings/i }),
    ).toHaveAttribute('href', '/settings');
  });
});
