import type {
  PublicProblemDTO,
  RoomStateDTO,
  RunCodeResponse,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/AuthContext';
import { BattlePage } from '../pages/BattlePage';

vi.mock('@monaco-editor/react', () => ({
  default: ({
    value,
    onChange,
    language,
  }: {
    value: string;
    onChange?: (val: string) => void;
    language: string;
  }) => (
    <textarea
      data-testid="monaco-mock"
      data-language={language}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
    />
  ),
}));

const socketHarness = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void;
  const listeners = new Map<string, Set<Listener>>();
  const fakeSocket = {
    connected: true,
    on(event: string, cb: Listener) {
      let set = listeners.get(event);
      if (!set) {
        set = new Set();
        listeners.set(event, set);
      }
      set.add(cb);
      return this;
    },
    off(event: string, cb: Listener) {
      listeners.get(event)?.delete(cb);
      return this;
    },
    emit(event: string, ...args: unknown[]) {
      if (event === 'room:subscribe') {
        const ack = args[1] as ((res: unknown) => void) | undefined;
        ack?.({ ok: true, data: makeRoom() });
      }
      return this;
    },
    connect() {
      this.connected = true;
      return this;
    },
    disconnect() {
      this.connected = false;
      return this;
    },
    trigger(event: string, payload?: unknown) {
      listeners.get(event)?.forEach((cb) => cb(payload));
    },
  };
  return {
    fakeSocket,
    reset() {
      listeners.clear();
      fakeSocket.connected = true;
    },
  };
});

vi.mock('../services/socket', () => ({
  getAppSocket: () => socketHarness.fakeSocket,
  refreshSocketAuthAndReconnect: vi.fn().mockResolvedValue(true),
  disconnectAppSocket: () => {},
}));

const mockUser = {
  id: 'u_alice',
  username: 'alice_dev',
  email: 'alice@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const mockProblem: PublicProblemDTO = {
  id: 'prob_1',
  slug: 'sum-of-even-squares',
  title: 'Sum of Even Squares',
  difficulty: 'EASY',
  timeLimitMs: 2000,
  memoryLimitMb: 256,
  supportedLanguages: ['PYTHON3', 'CPP17'],
  statement: 'Compute the sum of squares of even integers.',
  inputFormat: 'n followed by n integers.',
  outputFormat: 'Single integer.',
  constraints: '1 <= n <= 100000',
  starterCode: {
    PYTHON3: 'print("py-starter")',
    CPP17: '// cpp-starter',
  },
  examples: [{ input: '5\n1 2 3 4 5', output: '20', explanation: '4 + 16 = 20' }],
  sampleTestCases: [{ orderIndex: 0, input: '5\n1 2 3 4 5', expectedOutput: '20' }],
};

function makeRoom(overrides: Partial<RoomStateDTO> = {}): RoomStateDTO {
  const now = new Date().toISOString();
  const endsAt = new Date(Date.now() + 10 * 60_000).toISOString();
  return {
    id: 'm_battle_1',
    roomCode: 'ABCD2345',
    status: 'LIVE',
    endReason: null,
    hostId: mockUser.id,
    problemId: mockProblem.id,
    waitingExpiresAt: endsAt,
    countdownEndsAt: now,
    startedAt: now,
    endsAt,
    finishedAt: null,
    winnerId: null,
    createdAt: now,
    serverNow: now,
    maxPlayers: 2,
    bothReady: true,
    players: [
      {
        userId: mockUser.id,
        username: mockUser.username,
        role: 'HOST',
        isReady: true,
        bestPassed: 0,
        bestTotal: 7,
        connectionStatus: 'CONNECTED',
        disconnectedAt: null,
        joinedAt: now,
      },
      {
        userId: 'u_bob',
        username: 'bob_dev',
        role: 'GUEST',
        isReady: true,
        bestPassed: 1,
        bestTotal: 7,
        connectionStatus: 'CONNECTED',
        disconnectedAt: null,
        joinedAt: now,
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

function renderBattle() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/battle/m_battle_1']}>
        <AuthProvider>
          <Routes>
            <Route path="/battle/:matchId" element={<BattlePage />} />
            <Route
              path="/matches/:matchId/results"
              element={<div>Match results page</div>}
            />
            <Route path="/dashboard" element={<div>Dashboard stub</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('BattlePage (Phase 3 M4)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    socketHarness.reset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads problem, switches language starter code, runs samples, submits, and handles live socket updates', async () => {
    const runResp: RunCodeResponse = {
      verdict: 'ACCEPTED',
      passed: 1,
      total: 1,
      cases: [
        {
          orderIndex: 0,
          passed: true,
          verdict: 'ACCEPTED',
          stdout: '20',
          expectedOutput: '20',
          stderr: null,
          executionTime: 12,
          memoryUsed: 4096,
        },
      ],
      executionTime: 12,
      memoryUsed: 4096,
      errorMessage: null,
    };

    const queuedSub: SubmissionSummaryDTO = {
      id: 'sub_1',
      matchId: 'm_battle_1',
      userId: mockUser.id,
      language: 'CPP17',
      verdict: 'QUEUED',
      passed: 0,
      total: 7,
      sequenceNumber: 1,
      receivedAt: new Date().toISOString(),
      judgedAt: null,
      executionTime: null,
      memoryUsed: null,
      errorMessage: null,
      isEligible: true,
    };

    let submittedBody: Record<string, unknown> | null = null;

    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.endsWith('/matches/m_battle_1')) {
        return jsonResponse({ ok: true, data: { room: makeRoom() } });
      }
      if (url.endsWith('/matches/m_battle_1/submissions')) {
        return jsonResponse({ ok: true, data: { submissions: [] } });
      }
      if (url.endsWith('/api/problems')) {
        return jsonResponse({
          ok: true,
          data: {
            problems: [
              {
                id: mockProblem.id,
                slug: mockProblem.slug,
                title: mockProblem.title,
                difficulty: mockProblem.difficulty,
                timeLimitMs: mockProblem.timeLimitMs,
                memoryLimitMb: mockProblem.memoryLimitMb,
                supportedLanguages: mockProblem.supportedLanguages,
              },
            ],
          },
        });
      }
      if (url.endsWith('/api/problems/sum-of-even-squares')) {
        return jsonResponse({ ok: true, data: { problem: mockProblem } });
      }
      if (url.endsWith('/matches/m_battle_1/run')) {
        return jsonResponse({ ok: true, data: runResp });
      }
      if (url.endsWith('/matches/m_battle_1/submit')) {
        submittedBody = JSON.parse(String(init?.body ?? '{}'));
        return jsonResponse(
          { ok: true, data: { submission: queuedSub, deduplicated: false } },
          202,
        );
      }
      return jsonResponse({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const user = userEvent.setup();
    renderBattle();

    // Problem & Python starter loaded
    expect(
      await screen.findByRole('heading', { name: /sum of even squares/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('EASY')).toBeInTheDocument();
    expect(screen.getByText('4 + 16 = 20')).toBeInTheDocument();

    const editor = (await screen.findByTestId(
      'monaco-mock',
    )) as HTMLTextAreaElement;
    await waitFor(() => {
      expect(editor.value).toBe('print("py-starter")');
    });

    // Switch language to C++17 -> starter code swaps
    await user.selectOptions(screen.getByLabelText(/language/i), 'CPP17');
    await waitFor(() => {
      expect(editor.value).toBe('// cpp-starter');
    });
    expect(editor.dataset.language).toBe('cpp');

    // Run samples
    await user.click(screen.getByRole('button', { name: /^run$/i }));
    expect(await screen.findByText(/1\/1 samples passed/i)).toBeInTheDocument();

    // Submit solution -> clientRequestId included, Queued shown
    await user.click(screen.getByRole('button', { name: /^submit$/i }));
    expect(await screen.findByText('Queued')).toBeInTheDocument();
    expect(submittedBody).not.toBeNull();
    expect(typeof submittedBody!.clientRequestId).toBe('string');

    // Real-time submission:result updates verdict in place
    act(() => {
      socketHarness.fakeSocket.trigger('submission:result', {
        matchId: 'm_battle_1',
        submission: {
          ...queuedSub,
          verdict: 'ACCEPTED',
          passed: 7,
          judgedAt: new Date().toISOString(),
          executionTime: 18,
          memoryUsed: 5120,
        },
      });
    });
    expect(await screen.findByText('Accepted')).toBeInTheDocument();
    expect(screen.getByText('7/7 passed')).toBeInTheDocument();

    // Real-time match:progress updates opponent score
    act(() => {
      socketHarness.fakeSocket.trigger('match:progress', {
        matchId: 'm_battle_1',
        userId: 'u_bob',
        bestPassed: 4,
        bestTotal: 7,
      });
    });
    expect(screen.getByText('4/7')).toBeInTheDocument();

    // Real-time match:end navigates to the dedicated results screen
    act(() => {
      socketHarness.fakeSocket.trigger('match:end', {
        matchId: 'm_battle_1',
        state: makeRoom({
          status: 'FINISHED',
          winnerId: mockUser.id,
          endReason: 'ACCEPTED_SOLUTION',
          finishedAt: new Date().toISOString(),
        }),
      });
    });
    expect(await screen.findByText('Match results page')).toBeInTheDocument();
  });
});
