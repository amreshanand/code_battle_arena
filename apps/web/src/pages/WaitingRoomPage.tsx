import type {
  RoomPlayerDTO,
  RoomStateDTO,
  SocketErrorPayload,
} from '@code-battle-arena/shared';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  LogOut,
  UserCheck,
  UserPlus,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError } from '../services/api';
import { roomsApi } from '../services/rooms';
import { getAppSocket, refreshSocketAuthAndReconnect } from '../services/socket';

function formatCountdown(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSeconds = Math.floor(msRemaining / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function WaitingRoomPage() {
  const { matchId } = useParams<{ matchId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [room, setRoom] = useState<RoomStateDTO | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState(Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [isUpdatingReady, setIsUpdatingReady] = useState(false);
  const [isLeaving, setIsLeaving] = useState(false);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const authRetryCountRef = useRef(0);
  const copyTimeoutRef = useRef<number | null>(null);
  const stayButtonRef = useRef<HTMLButtonElement | null>(null);
  const leaveTriggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const unsubscribeTimerRef = useRef<{ matchId: string; id: number } | null>(null);

  useEffect(() => {
    if (!showLeaveConfirm) return;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const fallbackFocusTarget = leaveTriggerRef.current;
    stayButtonRef.current?.focus();

    const handleDialogKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowLeaveConfirm(false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusables = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled])',
        ),
      );
      if (focusables.length === 0) return;
      const first = focusables[0]!;
      const last = focusables[focusables.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleDialogKeyDown);
    return () => {
      document.removeEventListener('keydown', handleDialogKeyDown);
      (previouslyFocused ?? fallbackFocusTarget)?.focus();
    };
  }, [showLeaveConfirm]);

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
    };
  }, []);

  const applyRoomState = useCallback((nextRoom: RoomStateDTO) => {
    setRoom(nextRoom);
    const serverTime = new Date(nextRoom.serverNow).getTime();
    if (!Number.isNaN(serverTime)) {
      setServerOffsetMs(serverTime - Date.now());
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!matchId) {
      setError('Invalid room URL.');
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const socket = getAppSocket();

    // Cancel any pending unmount unsubscribe if React StrictMode remounts immediately.
    if (
      unsubscribeTimerRef.current &&
      unsubscribeTimerRef.current.matchId === matchId
    ) {
      window.clearTimeout(unsubscribeTimerRef.current.id);
      unsubscribeTimerRef.current = null;
    }

    const loadInitial = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await roomsApi.getById(matchId);
        if (cancelled) return;
        applyRoomState(data.room);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiClientError) {
          setError(err.message);
        } else {
          setError('Unable to load room.');
        }
        setIsLoading(false);
        return;
      }
      if (!cancelled) {
        setIsLoading(false);
      }
    };

    void loadInitial();

    const attemptAuthRecovery = async (): Promise<void> => {
      if (cancelled || authRetryCountRef.current >= 3) return;
      authRetryCountRef.current += 1;
      const refreshed = await refreshSocketAuthAndReconnect(socket);
      if (!cancelled && !refreshed) {
        setSocketConnected(false);
        setError('Your session has expired. Please sign in again.');
      }
    };

    const handleConnect = () => {
      socket.emit('room:subscribe', { matchId }, (ack) => {
        if (cancelled) return;
        if (ack.ok) {
          authRetryCountRef.current = 0;
          setSocketConnected(true);
          setError(null);
          applyRoomState(ack.data);
          return;
        }
        setSocketConnected(false);
        setError(ack.error.message);
        if (ack.error.code === 'UNAUTHORIZED') {
          void attemptAuthRecovery();
        }
      });
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
      void attemptAuthRecovery();
    };

    const handleConnectError = (err: Error) => {
      setSocketConnected(false);
      if (err.message === 'UNAUTHORIZED') {
        void attemptAuthRecovery();
      }
    };

    const handleMatchError = (payload: SocketErrorPayload) => {
      setError(payload.message);
      if (payload.code === 'UNAUTHORIZED') {
        void attemptAuthRecovery();
      }
    };

    const handleState = (state: RoomStateDTO) => {
      if (state.id === matchId) applyRoomState(state);
    };

    const handlePlayerJoined = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handlePlayerLeft = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handleReadyState = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handlePresence = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handleExpired = (payload: {
      matchId: string;
      status: RoomStateDTO['status'];
      endReason: NonNullable<RoomStateDTO['endReason']>;
    }) => {
      if (payload.matchId !== matchId) return;
      setRoom((prev) =>
        prev
          ? { ...prev, status: payload.status, endReason: payload.endReason }
          : prev,
      );
      void roomsApi
        .getById(matchId)
        .then((data) => {
          if (!cancelled) applyRoomState(data.room);
        })
        .catch(() => {
          // Local status patch above remains the fallback.
        });
    };

    const handleMatchCountdown = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handleMatchStart = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    const handleMatchTimer = (payload: {
      matchId: string;
      startedAt: string;
      endsAt: string;
      serverNow: string;
    }) => {
      if (payload.matchId !== matchId) return;
      const serverTime = new Date(payload.serverNow).getTime();
      if (!Number.isNaN(serverTime)) {
        setServerOffsetMs(serverTime - Date.now());
      }
      setRoom((prev) =>
        prev
          ? { ...prev, startedAt: payload.startedAt, endsAt: payload.endsAt }
          : prev,
      );
    };

    const handleMatchEnd = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('match:error', handleMatchError);
    socket.on('room:state', handleState);
    socket.on('room:player-joined', handlePlayerJoined);
    socket.on('room:player-left', handlePlayerLeft);
    socket.on('room:ready-state', handleReadyState);
    socket.on('room:presence', handlePresence);
    socket.on('room:expired', handleExpired);
    socket.on('match:countdown', handleMatchCountdown);
    socket.on('match:start', handleMatchStart);
    socket.on('match:timer', handleMatchTimer);
    socket.on('match:end', handleMatchEnd);

    if (socket.connected) {
      handleConnect();
    } else {
      socket.connect();
    }

    return () => {
      cancelled = true;
      const pendingUnsubscribe = window.setTimeout(() => {
        socket.emit('room:unsubscribe', { matchId });
        if (unsubscribeTimerRef.current?.id === pendingUnsubscribe) {
          unsubscribeTimerRef.current = null;
        }
      }, 0);
      unsubscribeTimerRef.current = { matchId, id: pendingUnsubscribe };
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('match:error', handleMatchError);
      socket.off('room:state', handleState);
      socket.off('room:player-joined', handlePlayerJoined);
      socket.off('room:player-left', handlePlayerLeft);
      socket.off('room:ready-state', handleReadyState);
      socket.off('room:presence', handlePresence);
      socket.off('room:expired', handleExpired);
      socket.off('match:countdown', handleMatchCountdown);
      socket.off('match:start', handleMatchStart);
      socket.off('match:timer', handleMatchTimer);
      socket.off('match:end', handleMatchEnd);
    };
  }, [matchId, applyRoomState]);

  const currentPlayer = useMemo(
    () => room?.players.find((p) => p.userId === user?.id) ?? null,
    [room, user?.id],
  );

  const hostPlayer = useMemo(
    () => room?.players.find((p) => p.role === 'HOST') ?? null,
    [room],
  );

  const guestPlayer = useMemo(
    () => room?.players.find((p) => p.role === 'GUEST') ?? null,
    [room],
  );

  const inviteUrl = room
    ? `${window.location.origin}/join/${room.roomCode}`
    : '';

  const msUntilExpiry = room
    ? new Date(room.waitingExpiresAt).getTime() - (nowMs + serverOffsetMs)
    : 0;

  const handleCopy = async (type: 'code' | 'link', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current);
      }
      copyTimeoutRef.current = window.setTimeout(() => {
        setCopiedType(null);
        copyTimeoutRef.current = null;
      }, 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  const handleToggleReady = async () => {
    if (!room || !currentPlayer) return;
    setIsUpdatingReady(true);
    setError(null);
    try {
      const data = await roomsApi.setReady(room.id, !currentPlayer.isReady);
      applyRoomState(data.room);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Failed to update ready state.');
      }
    } finally {
      setIsUpdatingReady(false);
    }
  };

  const handleLeave = async () => {
    if (!room) return;
    setIsLeaving(true);
    setError(null);
    try {
      await roomsApi.leave(room.id);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Failed to leave room.');
      }
      setShowLeaveConfirm(false);
    } finally {
      setIsLeaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
          <div className="animate-pulse space-y-6">
            <div className="h-24 rounded-lg border border-border-subtle bg-surface" />
            <div className="grid gap-6 md:grid-cols-2">
              <div className="h-44 rounded-lg border border-border-subtle bg-surface" />
              <div className="h-44 rounded-lg border border-border-subtle bg-surface" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!room) {
    return (
      <div className="min-h-screen bg-canvas text-slate-100">
        <Navbar />
        <main className="mx-auto max-w-xl px-4 py-16 sm:px-6">
          <div className="rounded-lg border border-danger/40 bg-surface p-8 text-center">
            <h1 className="text-lg font-semibold text-white">
              Room unavailable
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {error ?? 'This waiting room could not be loaded.'}
            </p>
            <Link to="/dashboard" className="mt-6 inline-block">
              <Button variant="secondary">Return to dashboard</Button>
            </Link>
          </div>
        </main>
      </div>
    );
  }

  const isWaiting = room.status === 'WAITING' && msUntilExpiry > 0;
  const isCountdown = room.status === 'COUNTDOWN';
  const isLive = room.status === 'LIVE';
  const isActiveLobby = isWaiting || isCountdown;
  const isTerminal =
    room.status === 'EXPIRED' ||
    room.status === 'CANCELLED' ||
    room.status === 'FINISHED' ||
    (room.status === 'WAITING' && msUntilExpiry <= 0);

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
        {/* Room Header */}
        <section className="rounded-lg border border-border-strong bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded border border-accent/30 bg-accent-muted px-2.5 py-0.5 font-mono text-xs font-medium text-accent">
                  {isWaiting ? 'WAITING' : room.status}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400">
                  {socketConnected ? (
                    <>
                      <Wifi
                        className="h-3.5 w-3.5 text-success"
                        aria-hidden="true"
                      />
                      Live sync
                    </>
                  ) : (
                    <>
                      <WifiOff
                        className="h-3.5 w-3.5 text-warning"
                        aria-hidden="true"
                      />
                      Reconnecting...
                    </>
                  )}
                </span>
              </div>
              <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-white">
                Private Room{' '}
                <span className="font-mono text-accent">{room.roomCode}</span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {isWaiting && (
                <div className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-canvas px-3 py-1.5 font-mono text-xs text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                  Expires in {formatCountdown(msUntilExpiry)}
                </div>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleCopy('code', room.roomCode)}
              >
                {copiedType === 'code' ? (
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedType === 'code' ? 'Code copied' : 'Copy code'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => handleCopy('link', inviteUrl)}
              >
                {copiedType === 'link' ? (
                  <Check className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedType === 'link' ? 'Link copied' : 'Copy invite link'}
              </Button>
            </div>
          </div>

          <div className="mt-4 rounded-md border border-border-subtle bg-canvas px-3.5 py-2 font-mono text-xs text-slate-400 break-all">
            {inviteUrl}
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="mt-5 rounded-md border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-red-300"
          >
            {error}
          </div>
        )}

        {isTerminal && (
          <div
            role="status"
            className="mt-5 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-amber-200"
          >
            This room is {room.status.toLowerCase()} (
            {room.endReason ?? 'closed'}). Return to your dashboard to create or
            join another room.
          </div>
        )}

        {/* Two Player Slots */}
        <section
          className="mt-6 grid gap-6 md:grid-cols-2"
          aria-label="Player slots"
        >
          <PlayerSlotCard
            label="Player 1"
            player={hostPlayer}
            isCurrentUser={hostPlayer?.userId === user?.id}
          />
          <PlayerSlotCard
            label="Player 2"
            player={guestPlayer}
            isCurrentUser={guestPlayer?.userId === user?.id}
          />
        </section>

        {/* Ready Banner & Controls */}
        <section className="mt-6 rounded-lg border border-border-subtle bg-surface p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {isTerminal ? (
                <p className="text-sm font-medium text-slate-200">
                  This waiting room is closed.
                </p>
              ) : isLive ? (
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Both players are ready. Match is LIVE (
                  {formatCountdown(
                    room.endsAt
                      ? new Date(room.endsAt).getTime() - (nowMs + serverOffsetMs)
                      : 0,
                  )}{' '}
                  remaining).
                </div>
              ) : isCountdown || room.bothReady ? (
                <div className="flex items-center gap-2 text-sm font-medium text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Both players are ready.
                  {room.countdownEndsAt && (
                    <span className="font-mono text-xs text-accent">
                      Starting in{' '}
                      {Math.max(
                        0,
                        Math.ceil(
                          (new Date(room.countdownEndsAt).getTime() -
                            (nowMs + serverOffsetMs)) /
                            1000,
                        ),
                      )}
                      s...
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-sm font-medium text-slate-200">
                  {room.players.length < 2
                    ? 'Waiting for a second player to join...'
                    : 'Waiting for both players to mark ready.'}
                </p>
              )}
              <p className="mt-1 text-xs text-slate-400">
                {isTerminal
                  ? 'Return to your dashboard to create or join another room.'
                  : isLive
                    ? 'Server timer is running. The coding editor arrives in Milestone M4.'
                    : isCountdown || room.bothReady
                      ? 'You can still unready or leave before the countdown finishes.'
                      : 'Share the invite code or link above with your opponent.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isLive && (
                <Link to={`/battle/${room.id}`}>
                  <Button type="button" variant="primary">
                    Enter battle
                  </Button>
                </Link>
              )}

              {isActiveLobby && currentPlayer && (
                <Button
                  type="button"
                  variant={currentPlayer.isReady ? 'secondary' : 'primary'}
                  onClick={handleToggleReady}
                  isLoading={isUpdatingReady}
                >
                  <UserCheck className="h-4 w-4" aria-hidden="true" />
                  {currentPlayer.isReady ? 'Unready' : 'Mark ready'}
                </Button>
              )}

              {isActiveLobby ? (
                <Button
                  ref={leaveTriggerRef}
                  type="button"
                  variant="danger"
                  onClick={() => setShowLeaveConfirm(true)}
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  Leave room
                </Button>
              ) : (
                <Link to="/dashboard">
                  <Button variant="secondary" type="button">
                    Back to dashboard
                  </Button>
                </Link>
              )}
            </div>
          </div>
        </section>

        {/* Leave Confirmation Modal */}
        {showLeaveConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-room-title"
          >
            <div
              ref={dialogRef}
              className="w-full max-w-md rounded-lg border border-border-strong bg-surface p-6"
            >
              <h2
                id="leave-room-title"
                className="text-base font-semibold text-white"
              >
                Leave waiting room?
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                {room.players.length === 1
                  ? 'You are the only player in this room. Leaving will cancel the room.'
                  : currentPlayer?.role === 'HOST'
                    ? 'Host ownership will transfer to the remaining player.'
                    : 'Your slot will open for another player.'}
              </p>
              <div className="mt-6 flex justify-end gap-3">
                <Button
                  ref={stayButtonRef}
                  type="button"
                  variant="ghost"
                  onClick={() => setShowLeaveConfirm(false)}
                  disabled={isLeaving}
                >
                  Stay
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={handleLeave}
                  isLoading={isLeaving}
                >
                  Confirm leave
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function PlayerSlotCard({
  label,
  player,
  isCurrentUser,
}: {
  label: string;
  player: RoomPlayerDTO | null;
  isCurrentUser: boolean;
}) {
  if (!player) {
    return (
      <div className="flex min-h-[168px] flex-col items-center justify-center rounded-lg border border-dashed border-border-strong bg-surface/50 p-6 text-center">
        <UserPlus className="h-6 w-6 text-slate-500" aria-hidden="true" />
        <p className="mt-3 text-sm font-medium text-slate-300">
          {label} — Empty slot
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Waiting for opponent to join via invite link.
        </p>
      </div>
    );
  }

  const isConnected = player.connectionStatus === 'CONNECTED';

  return (
    <div className="flex min-h-[168px] flex-col justify-between rounded-lg border border-border-strong bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs uppercase text-slate-400">
              {label}
            </span>
            <span className="inline-flex items-center gap-1 rounded border border-border-strong bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-300">
              {player.role === 'HOST' && (
                <Crown className="h-3 w-3 text-warning" aria-hidden="true" />
              )}
              {player.role}
            </span>
            {isCurrentUser && (
              <span className="rounded bg-accent-muted px-2 py-0.5 font-mono text-[11px] text-accent">
                YOU
              </span>
            )}
          </div>
          <p className="mt-2.5 break-all font-mono text-lg font-semibold text-white">
            {player.username}
          </p>
        </div>

        <span
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
            isConnected
              ? 'border-success/30 bg-success/10 text-emerald-300'
              : 'border-warning/30 bg-warning/10 text-amber-300'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isConnected ? 'bg-success' : 'bg-warning'
            }`}
          />
          {isConnected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-border-subtle pt-4">
        <span className="text-xs text-slate-400">Readiness</span>
        <span
          className={`rounded px-2.5 py-0.5 font-mono text-xs font-medium ${
            player.isReady
              ? 'bg-success/15 text-emerald-300'
              : 'bg-canvas text-slate-400'
          }`}
        >
          {player.isReady ? 'READY' : 'NOT READY'}
        </span>
      </div>
    </div>
  );
}
