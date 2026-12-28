import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/AuthContext';
import { AdminRoute } from '../features/auth/RouteGuards';
import { AdminPage } from '../pages/AdminPage';

const adminUser = {
  id: 'u_admin',
  username: 'admin_boss',
  email: 'admin@example.com',
  role: 'ADMIN' as const,
  isSuspended: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function renderAdmin() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/admin']}>
        <AuthProvider>
          <Routes>
            <Route element={<AdminRoute />}>
              <Route path="/admin" element={<AdminPage />} />
            </Route>
            <Route path="/dashboard" element={<div>Dashboard redirected</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('AdminPage & AdminRoute', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('redirects non-admin users to /dashboard', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      jsonResponse({
        ok: true,
        data: { user: { ...adminUser, role: 'USER' } },
      }),
    );

    renderAdmin();
    expect(await screen.findByText('Dashboard redirected')).toBeInTheDocument();
  });

  it('renders admin overview and switches between tabs', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: adminUser } });
      }
      if (url.endsWith('/admin/overview')) {
        return jsonResponse({
          ok: true,
          data: {
            overview: {
              users: { total: 5, admins: 1, suspended: 0 },
              problems: { total: 4, testCases: 31, hiddenTestCases: 22 },
              matches: {
                total: 2,
                waiting: 1,
                countdown: 0,
                live: 0,
                finished: 1,
                cancelled: 0,
                expired: 0,
              },
              submissions: { total: 10, accepted: 4 },
            },
          },
        });
      }
      if (url.endsWith('/admin/problems')) {
        return jsonResponse({
          ok: true,
          data: {
            problems: [
              {
                id: 'p_1',
                slug: 'sum-of-even-squares',
                title: 'Sum of Even Squares',
                difficulty: 'EASY',
                timeLimitMs: 2000,
                memoryLimitMb: 256,
                supportedLanguages: ['PYTHON3', 'CPP17'],
                publicTestCases: 2,
                hiddenTestCases: 5,
                matchCount: 1,
                updatedAt: '2026-01-01T00:00:00.000Z',
              },
            ],
          },
        });
      }
      return jsonResponse({ ok: true, data: { users: [], matches: [], logs: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } } });
    });

    const user = userEvent.setup();
    renderAdmin();

    expect(
      await screen.findByRole('heading', { name: /platform control panel/i }),
    ).toBeInTheDocument();
    expect(await screen.findByText('31 tests (22 hidden)')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /problems/i }));
    expect(await screen.findByText('Sum of Even Squares')).toBeInTheDocument();
  });
});
