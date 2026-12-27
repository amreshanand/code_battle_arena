import type { MatchResultsDTO } from '@code-battle-arena/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/AuthContext';
import { MatchResultPage } from '../pages/MatchResultPage';

const mockUser = {
  id: 'u_alice',
  username: 'alice_dev',
  email: 'alice@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeResult(overrides: Partial<MatchResultsDTO> = {}): MatchResultsDTO {
  return {
    id: 'm_res_1',
    roomCode: 'WXYZ2345',
    status: 'FINISHED',
    endReason: 'ACCEPTED_SOLUTION',
    winnerId: 'u_alice',
    startedAt: '2026-12-26T10:00:00.000Z',
    finishedAt: '2026-12-26T10:03:25.000Z',
    durationMs: 205_000,
    problem: {
      id: 'prob_1',
      slug: 'sum-of-even-squares',
      title: 'Sum of Even Squares',
      difficulty: 'EASY',
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      supportedLanguages: ['PYTHON3', 'CPP17'],
    },
    players: [
      {
        userId: 'u_alice',
        username: 'alice_dev',
        role: 'HOST',
        outcome: 'WIN',
        bestPassed: 7,
        bestTotal: 7,
        totalSubmissions: 2,
        acceptedSubmissions: 1,
        bestAcceptedSubmission: {
          id: 'sub_2',
          matchId: 'm_res_1',
          userId: 'u_alice',
          language: 'PYTHON3',
          verdict: 'ACCEPTED',
          passed: 7,
          total: 7,
          sequenceNumber: 2,
          receivedAt: '2026-12-26T10:03:24.000Z',
          judgedAt: '2026-12-26T10:03:25.000Z',
          executionTime: 18,
          memoryUsed: 4096,
          errorMessage: null,
          isEligible: true,
        },
      },
      {
        userId: 'u_bob',
        username: 'bob_dev',
        role: 'GUEST',
        outcome: 'LOSS',
        bestPassed: 2,
        bestTotal: 7,
        totalSubmissions: 1,
        acceptedSubmissions: 0,
        bestAcceptedSubmission: null,
      },
    ],
    mySubmissions: [
      {
        id: 'sub_2',
        matchId: 'm_res_1',
        userId: 'u_alice',
        language: 'PYTHON3',
        verdict: 'ACCEPTED',
        passed: 7,
        total: 7,
        sequenceNumber: 2,
        receivedAt: '2026-12-26T10:03:24.000Z',
        judgedAt: '2026-12-26T10:03:25.000Z',
        executionTime: 18,
        memoryUsed: 4096,
        errorMessage: null,
        isEligible: true,
      },
      {
        id: 'sub_1',
        matchId: 'm_res_1',
        userId: 'u_alice',
        language: 'PYTHON3',
        verdict: 'WRONG_ANSWER',
        passed: 1,
        total: 7,
        sequenceNumber: 1,
        receivedAt: '2026-12-26T10:01:10.000Z',
        judgedAt: '2026-12-26T10:01:11.000Z',
        executionTime: 14,
        memoryUsed: 3900,
        errorMessage: null,
        isEligible: true,
      },
    ],
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

function renderResults() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/matches/m_res_1/results']}>
        <AuthProvider>
          <Routes>
            <Route
              path="/matches/:matchId/results"
              element={<MatchResultPage />}
            />
            <Route path="/dashboard" element={<div>Dashboard</div>} />
            <Route path="/rooms/create" element={<div>Create room</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('MatchResultPage (Phase 3 M5)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders winner screen with player stats and submission history', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/matches/m_res_1/results')) {
        return jsonResponse({ ok: true, data: { result: makeResult() } });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderResults();

    expect(await screen.findByRole('heading', { name: /you won/i })).toBeInTheDocument();
    expect(screen.getByText('Sum of Even Squares')).toBeInTheDocument();
    expect(screen.getByText('EASY')).toBeInTheDocument();
    expect(screen.getByText(/03:25/)).toBeInTheDocument();
    expect(screen.getByText('alice_dev')).toBeInTheDocument();
    expect(screen.getByText('bob_dev')).toBeInTheDocument();
    const historySection = screen.getByLabelText(/your submission history/i);
    expect(historySection).toHaveTextContent('Accepted');
    expect(historySection).toHaveTextContent('Wrong Answer');
    expect(screen.getByRole('link', { name: /return to dashboard/i })).toHaveAttribute('href', '/dashboard');
    expect(screen.getByRole('link', { name: /create another room/i })).toHaveAttribute('href', '/rooms/create');
  });

  it('renders loser screen when opponent won', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/matches/m_res_1/results')) {
        return jsonResponse({
          ok: true,
          data: {
            result: makeResult({
              winnerId: 'u_bob',
              players: [
                {
                  ...makeResult().players[0]!,
                  outcome: 'LOSS',
                  acceptedSubmissions: 0,
                  bestAcceptedSubmission: null,
                },
                {
                  ...makeResult().players[1]!,
                  outcome: 'WIN',
                },
              ],
            }),
          },
        });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderResults();
    expect(await screen.findByRole('heading', { name: /you lost/i })).toBeInTheDocument();
  });

  it('renders draw screen with empty submission state', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/matches/m_res_1/results')) {
        return jsonResponse({
          ok: true,
          data: {
            result: makeResult({
              winnerId: null,
              endReason: 'TIMEOUT_DRAW',
              players: makeResult().players.map((p) => ({
                ...p,
                outcome: 'DRAW' as const,
                acceptedSubmissions: 0,
                bestAcceptedSubmission: null,
              })),
              mySubmissions: [],
            }),
          },
        });
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    renderResults();
    expect(await screen.findByRole('heading', { name: /^draw$/i })).toBeInTheDocument();
    expect(
      screen.getByText(/did not submit any solutions/i),
    ).toBeInTheDocument();
  });

  it('renders error state when results request fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      return jsonResponse(
        { ok: false, error: { code: 'FORBIDDEN', message: 'Not a match participant.' } },
        403,
      );
    });

    renderResults();
    expect(
      await screen.findByRole('heading', { name: /results unavailable/i }),
    ).toBeInTheDocument();
    expect(screen.getByText(/not a match participant/i)).toBeInTheDocument();
  });
});
