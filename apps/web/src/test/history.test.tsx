import type {
  MatchHistoryResponse,
  ProblemsListResponse,
  UserInsightsResponse,
  UserStatsResponse,
} from '@code-battle-arena/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/AuthContext';
import { DashboardPage } from '../pages/DashboardPage';
import { HistoryPage } from '../pages/HistoryPage';
import { ProfilePage } from '../pages/ProfilePage';

const mockUser = {
  id: 'u_alice',
  username: 'alice_dev',
  email: 'alice@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const statsPayload: UserStatsResponse = {
  stats: {
    totalMatches: 4,
    finishedMatches: 3,
    activeMatches: 1,
    wins: 2,
    losses: 1,
    draws: 0,
    winRate: 67,
    totalSubmissions: 7,
    acceptedSubmissions: 2,
  },
};

const insightsPayload: UserInsightsResponse = {
  insights: {
    solvedProblemsCount: 2,
    activeStreakDays: 3,
    longestStreakDays: 4,
    activityDays: [
      { date: '2026-12-27', matches: 1, submissions: 2, total: 3 },
      { date: '2026-12-28', matches: 1, submissions: 1, total: 2 },
    ],
    languageBreakdown: [
      { language: 'PYTHON3', submissions: 5, accepted: 2 },
      { language: 'CPP17', submissions: 2, accepted: 0 },
    ],
    difficultyBreakdown: [
      { difficulty: 'EASY', solved: 2 },
      { difficulty: 'MEDIUM', solved: 0 },
      { difficulty: 'HARD', solved: 0 },
    ],
    milestones: [
      {
        id: 'first-victory',
        title: 'First Victory',
        description: 'Won your first 1v1 coding battle.',
      },
    ],
  },
};

const problemsPayload: ProblemsListResponse = {
  problems: [
    {
      id: 'p_1',
      slug: 'sum-of-even-squares',
      title: 'Sum of Even Squares',
      difficulty: 'EASY',
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      supportedLanguages: ['PYTHON3', 'CPP17'],
    },
  ],
};

const historyPayload: MatchHistoryResponse = {
  matches: [
    {
      id: 'm_1',
      roomCode: 'ABCD1234',
      status: 'FINISHED',
      endReason: 'ACCEPTED_SOLUTION',
      outcome: 'WIN',
      problem: {
        id: 'p_1',
        slug: 'sum-of-even-squares',
        title: 'Sum of Even Squares',
        difficulty: 'EASY',
      },
      opponent: { userId: 'u_bob', username: 'bob_dev' },
      myBestPassed: 5,
      myBestTotal: 5,
      startedAt: '2026-12-26T10:00:00.000Z',
      finishedAt: '2026-12-26T10:02:15.000Z',
      durationMs: 135_000,
      createdAt: '2026-12-26T10:00:00.000Z',
    },
  ],
  pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
};

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function renderWithAuth(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <AuthProvider>
          <Routes>
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('Phase 4 M1 — Dashboard, History & Profile', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders real stats and recent matches on DashboardPage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/users/me/stats')) {
        return jsonResponse({ ok: true, data: statsPayload });
      }
      if (url.endsWith('/users/me/insights')) {
        return jsonResponse({ ok: true, data: insightsPayload });
      }
      if (url.endsWith('/problems')) {
        return jsonResponse({ ok: true, data: problemsPayload });
      }
      if (url.includes('/matches?')) {
        return jsonResponse({ ok: true, data: historyPayload });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithAuth('/dashboard');

    expect(await screen.findByText('67%')).toBeInTheDocument();
    expect(screen.getAllByText('Sum of Even Squares').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('vs bob_dev')).toBeInTheDocument();
    expect(screen.getByText('Activity calendar')).toBeInTheDocument();
    expect(screen.getByText('First Victory')).toBeInTheDocument();
  });

  it('supports filtering matches on HistoryPage', async () => {
    const requestedUrls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      requestedUrls.push(url);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.includes('/matches?')) {
        return jsonResponse({ ok: true, data: historyPayload });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const user = userEvent.setup();
    renderWithAuth('/history');

    expect(await screen.findByText('Sum of Even Squares')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/filter by outcome/i), 'WIN');

    expect(
      requestedUrls.some((u) => u.includes('outcome=WIN')),
    ).toBe(true);
  });

  it('renders lifetime statistics and account details on ProfilePage', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/users/me/stats')) {
        return jsonResponse({ ok: true, data: statsPayload });
      }
      if (url.endsWith('/users/me/insights')) {
        return jsonResponse({ ok: true, data: insightsPayload });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderWithAuth('/profile');

    expect(
      await screen.findByRole('heading', { name: /alice_dev/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('alice@example.com')).toBeInTheDocument();
    expect(await screen.findByText('7')).toBeInTheDocument();
    expect(screen.getByText('First Victory')).toBeInTheDocument();
    expect(screen.getByText('Activity timeline')).toBeInTheDocument();
  });
});
