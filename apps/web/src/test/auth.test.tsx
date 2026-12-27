import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../app/App';
import { AuthProvider } from '../features/auth/AuthContext';

function renderWithRoute(initialRoute: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialRoute]}>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Frontend auth & protected routes', () => {
  it('redirects unauthenticated users from /dashboard to /login', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me') || url.endsWith('/auth/refresh')) {
        return jsonResponse(
          { ok: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
          401,
        );
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithRoute('/dashboard');

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /sign in to your account/i }),
      ).toBeInTheDocument();
    });
  });

  it('shows validation errors on signup form before hitting the API', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() =>
        jsonResponse(
          { ok: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
          401,
        ),
      );

    renderWithRoute('/signup');
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /create your account/i });
    const callsBeforeSubmit = fetchSpy.mock.calls.length;

    await user.type(screen.getByLabelText(/username/i), 'a!');
    await user.type(screen.getByLabelText(/email/i), 'invalid');
    await user.type(screen.getByLabelText(/password/i), 'weak');
    await user.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText(/at least 3 characters/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/valid email address/i),
    ).toBeInTheDocument();
    expect(fetchSpy.mock.calls.length).toBe(callsBeforeSubmit);
  });

  it('renders protected dashboard with authenticated user info and allows sign out', async () => {
    const mockUser = {
      id: 'user_123',
      username: 'alice_dev',
      email: 'alice@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/users/me/stats')) {
        return jsonResponse({
          ok: true,
          data: {
            stats: {
              totalMatches: 0,
              finishedMatches: 0,
              activeMatches: 0,
              wins: 0,
              losses: 0,
              draws: 0,
              winRate: 0,
              totalSubmissions: 0,
              acceptedSubmissions: 0,
            },
          },
        });
      }
      if (url.includes('/matches?')) {
        return jsonResponse({
          ok: true,
          data: {
            matches: [],
            pagination: { page: 1, limit: 5, total: 0, totalPages: 1 },
          },
        });
      }
      if (url.endsWith('/auth/logout')) {
        return jsonResponse({ ok: true, data: { message: 'Signed out' } });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithRoute('/dashboard');
    const user = userEvent.setup();

    expect(
      await screen.findByRole('heading', { name: /welcome, alice_dev/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/session active/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /sign out/i }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', {
          name: /head-to-head coding battles/i,
        }),
      ).toBeInTheDocument();
    });
  });

  it('logs in through /login and navigates to /dashboard', async () => {
    const mockUser = {
      id: 'user_456',
      username: 'bob_dev',
      email: 'bob@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/login')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      return jsonResponse(
        { ok: false, error: { code: 'UNAUTHORIZED', message: 'Unauthorized' } },
        401,
      );
    });

    renderWithRoute('/login');
    const user = userEvent.setup();

    await screen.findByRole('heading', { name: /sign in to your account/i });
    await user.type(screen.getByLabelText(/email or username/i), 'bob@example.com');
    await user.type(screen.getByLabelText(/password/i), 'Password123');
    await user.click(screen.getByRole('button', { name: /^sign in$/i }));

    expect(
      await screen.findByRole('heading', { name: /welcome, bob_dev/i }),
    ).toBeInTheDocument();
  });
});
