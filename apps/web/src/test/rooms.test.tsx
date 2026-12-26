import type { RoomStateDTO, SocketAck } from '@code-battle-arena/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../features/auth/AuthContext';
import { WaitingRoomPage } from '../pages/WaitingRoomPage';

const socketHarness = vi.hoisted(() => {
  type Listener = (...args: unknown[]) => void;
  const listeners = new Map<string, Set<Listener>>();
  let subscribeAck: SocketAck<RoomStateDTO> = { ok: true, data: null as never };
  const refreshMock = vi
    .fn<(socket: unknown) => Promise<boolean>>()
    .mockResolvedValue(true);

  const fakeSocket = {
    connected: false,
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
        const ack = args[1] as ((res: SocketAck<RoomStateDTO>) => void) | undefined;
        if (subscribeAck.ok && subscribeAck.data) {
          ack?.(subscribeAck);
        } else if (!subscribeAck.ok) {
          ack?.(subscribeAck);
        }
      }
      return this;
    },
    connect() {
      this.connected = true;
      listeners.get('connect')?.forEach((cb) => cb());
      return this;
    },
    disconnect() {
      this.connected = false;
      listeners.get('disconnect')?.forEach((cb) => cb());
      return this;
    },
    trigger(event: string, payload?: unknown) {
      listeners.get(event)?.forEach((cb) => cb(payload));
    },
  };

  return {
    fakeSocket,
    listeners,
    refreshMock,
    setSubscribeAck(ack: SocketAck<RoomStateDTO>) {
      subscribeAck = ack;
    },
    reset() {
      listeners.clear();
      fakeSocket.connected = false;
      subscribeAck = { ok: true, data: null as never };
      refreshMock.mockClear();
      refreshMock.mockResolvedValue(true);
    },
  };
});

vi.mock('../services/socket', () => ({
  getAppSocket: () => socketHarness.fakeSocket,
  refreshSocketAuthAndReconnect: (socket: unknown) =>
    socketHarness.refreshMock(socket),
  disconnectAppSocket: () => {},
}));

const mockUser = {
  id: 'user_123',
  username: 'alice_dev',
  email: 'alice@example.com',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function makeRoom(overrides: Partial<RoomStateDTO> = {}): RoomStateDTO {
  const now = new Date().toISOString();
  return {
    id: 'cm_test_room',
    roomCode: 'ABCD2345',
    status: 'WAITING',
    endReason: null,
    hostId: mockUser.id,
    problemId: null,
    waitingExpiresAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    countdownEndsAt: null,
    startedAt: null,
    endsAt: null,
    finishedAt: null,
    winnerId: null,
    createdAt: now,
    serverNow: now,
    maxPlayers: 2,
    bothReady: false,
    players: [
      {
        userId: mockUser.id,
        username: mockUser.username,
        role: 'HOST',
        isReady: false,
        bestPassed: 0,
        bestTotal: 0,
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

function renderWaitingRoom() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/rooms/cm_test_room']}>
        <AuthProvider>
          <Routes>
            <Route path="/rooms/:matchId" element={<WaitingRoomPage />} />
            <Route path="/dashboard" element={<div>Dashboard stub</div>} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('WaitingRoomPage subscription failures, a11y & terminal states', () => {
  beforeEach(() => {
    socketHarness.reset();
    socketHarness.setSubscribeAck({ ok: true, data: makeRoom() });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.includes('/matches/cm_test_room')) {
        return jsonResponse({ ok: true, data: { room: makeRoom() } });
      }
      return jsonResponse(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
        404,
      );
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not show Live sync when room:subscribe ack fails and displays match:error (F1)', async () => {
    socketHarness.setSubscribeAck({
      ok: false,
      error: { code: 'NOT_ROOM_MEMBER', message: 'You are not a member of this room' },
    });

    renderWaitingRoom();
    await screen.findByRole('heading', { name: /private room/i });

    await waitFor(() => {
      expect(screen.getByText(/you are not a member of this room/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/live sync/i)).not.toBeInTheDocument();
    expect(screen.getByText(/reconnecting/i)).toBeInTheDocument();

    act(() => {
      socketHarness.fakeSocket.trigger('match:error', {
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many real-time requests',
      });
    });
    expect(screen.getByText(/too many real-time requests/i)).toBeInTheDocument();
  });

  it('refreshes auth on UNAUTHORIZED subscription error (F1, S1)', async () => {
    socketHarness.setSubscribeAck({
      ok: false,
      error: { code: 'UNAUTHORIZED', message: 'Session expired. Please sign in again.' },
    });

    renderWaitingRoom();
    await screen.findByRole('heading', { name: /private room/i });

    await waitFor(() => {
      expect(socketHarness.refreshMock).toHaveBeenCalledTimes(1);
    });
  });

  it('supports Escape key and focus management on the leave confirmation modal (F3)', async () => {
    const user = userEvent.setup();
    renderWaitingRoom();
    await screen.findByRole('heading', { name: /private room/i });

    await user.click(screen.getByRole('button', { name: /leave room/i }));
    const dialog = screen.getByRole('dialog', { name: /leave waiting room/i });
    expect(dialog).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^stay$/i })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('hides ready banner copy for terminal rooms (F4)', async () => {
    const expiredRoom = makeRoom({
      status: 'EXPIRED',
      endReason: 'ROOM_EXPIRED',
      bothReady: true,
    });
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse({ ok: true, data: { user: mockUser } });
      }
      if (url.includes('/matches/cm_test_room')) {
        return jsonResponse({ ok: true, data: { room: expiredRoom } });
      }
      return jsonResponse(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Not found' } },
        404,
      );
    });

    renderWaitingRoom();
    await screen.findByRole('heading', { name: /private room/i });

    expect(screen.getByText(/this waiting room is closed/i)).toBeInTheDocument();
    expect(screen.queryByText(/both players are ready/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark ready/i })).not.toBeInTheDocument();
  });
});
