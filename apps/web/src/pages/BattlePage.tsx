import type {
  Language,
  PublicProblemDTO,
  RoomStateDTO,
  RunCodeResponse,
  SocketErrorPayload,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import {
  ArrowLeft,
  Clock,
  Code2,
  FileText,
  Terminal,
  Trophy,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../features/auth/AuthContext';
import { usePreferences } from '../features/preferences/usePreferences';
import { CodeEditorPanel } from '../features/battle/CodeEditorPanel';
import { OutputPanel, type OutputTab } from '../features/battle/OutputPanel';
import { ProblemPanel } from '../features/battle/ProblemPanel';
import { useCodeDraft } from '../hooks/useCodeDraft';
import { formatMsAsMMSS, useServerTimer } from '../hooks/useServerTimer';
import { ApiClientError } from '../services/api';
import { battleApi } from '../services/battle';
import { roomsApi } from '../services/rooms';
import { getAppSocket, refreshSocketAuthAndReconnect } from '../services/socket';

type MobilePane = 'problem' | 'code' | 'output';

function upsertSubmission(
  list: SubmissionSummaryDTO[],
  incoming: SubmissionSummaryDTO,
): SubmissionSummaryDTO[] {
  const idx = list.findIndex((s) => s.id === incoming.id);
  if (idx === -1) {
    return [incoming, ...list].sort(
      (a, b) => b.sequenceNumber - a.sequenceNumber,
    );
  }
  const next = [...list];
  next[idx] = incoming;
  return next;
}

export function BattlePage() {
  const { matchId } = useParams<{ matchId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { preferences, playSound } = usePreferences();
  const playSoundRef = useRef(playSound);
  playSoundRef.current = playSound;

  const [room, setRoom] = useState<RoomStateDTO | null>(null);
  const [problem, setProblem] = useState<PublicProblemDTO | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const [language, setLanguage] = useState<Language>(
    preferences.preferredLanguage,
  );
  const [outputTab, setOutputTab] = useState<OutputTab>('run');
  const [mobilePane, setMobilePane] = useState<MobilePane>('problem');

  const [runResult, setRunResult] = useState<RunCodeResponse | null>(null);
  const [submissions, setSubmissions] = useState<SubmissionSummaryDTO[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [splitPercent, setSplitPercent] = useState<number>(42);
  const workspaceRef = useRef<HTMLElement | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current || !workspaceRef.current) return;
      const rect = workspaceRef.current.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPercent(Math.min(65, Math.max(28, pct)));
    };
    const onMouseUp = () => {
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, []);

  const authRetryCountRef = useRef(0);
  const loadedProblemIdRef = useRef<string | null>(null);
  const unsubscribeTimerRef = useRef<{ matchId: string; id: number } | null>(
    null,
  );

  const applyRoomState = useCallback((nextRoom: RoomStateDTO) => {
    setRoom(nextRoom);
    const serverTime = new Date(nextRoom.serverNow).getTime();
    if (!Number.isNaN(serverTime)) {
      setServerOffsetMs(serverTime - Date.now());
    }
  }, []);

  const starterCode = useMemo(
    () => problem?.starterCode[language] ?? '',
    [problem, language],
  );

  const { code, setCode, resetToStarter } = useCodeDraft({
    userId: user?.id,
    matchId,
    language,
    starterCode,
  });

  // Load problem details whenever room.problemId is assigned/changed.
  useEffect(() => {
    const pid = room?.problemId ?? null;
    if (!pid || loadedProblemIdRef.current === pid) return;
    let cancelled = false;
    loadedProblemIdRef.current = pid;

    void battleApi
      .getProblemById(pid)
      .then((loaded) => {
        if (!cancelled) setProblem(loaded);
      })
      .catch(() => {
        if (!cancelled) loadedProblemIdRef.current = null;
      });

    return () => {
      cancelled = true;
    };
  }, [room?.problemId]);

  useEffect(() => {
    if (!matchId) {
      setLoadError('Invalid match URL.');
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const socket = getAppSocket();

    if (
      unsubscribeTimerRef.current &&
      unsubscribeTimerRef.current.matchId === matchId
    ) {
      window.clearTimeout(unsubscribeTimerRef.current.id);
      unsubscribeTimerRef.current = null;
    }

    const loadInitial = async () => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const [{ room: initialRoom }, subsRes] = await Promise.all([
          roomsApi.getById(matchId),
          battleApi.listSubmissions(matchId),
        ]);
        if (cancelled) return;
        if (initialRoom.status === 'FINISHED') {
          navigate(`/matches/${matchId}/results`, { replace: true });
          return;
        }
        applyRoomState(initialRoom);
        setSubmissions(subsRes.submissions);
      } catch (err) {
        if (cancelled) return;
        setLoadError(
          err instanceof ApiClientError
            ? err.message
            : 'Unable to load battle workspace.',
        );
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void loadInitial();

    const navigateIfFinished = (state: RoomStateDTO) => {
      if (state.status === 'FINISHED') {
        navigate(`/matches/${matchId}/results`, { replace: true });
      }
    };

    const attemptAuthRecovery = async (): Promise<void> => {
      if (cancelled || authRetryCountRef.current >= 3) return;
      authRetryCountRef.current += 1;
      const refreshed = await refreshSocketAuthAndReconnect(socket);
      if (!cancelled && !refreshed) {
        setSocketConnected(false);
        setActionError('Your session expired. Please sign in again.');
      }
    };

    const handleConnect = () => {
      socket.emit('room:subscribe', { matchId }, (ack) => {
        if (cancelled) return;
        if (ack.ok) {
          authRetryCountRef.current = 0;
          setSocketConnected(true);
          applyRoomState(ack.data);
          navigateIfFinished(ack.data);
          return;
        }
        setSocketConnected(false);
        setActionError(ack.error.message);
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
      setActionError(payload.message);
      if (payload.code === 'UNAUTHORIZED') {
        void attemptAuthRecovery();
      }
    };

    const handleState = (state: RoomStateDTO) => {
      if (state.id === matchId) applyRoomState(state);
    };

    const handlePresence = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) applyRoomState(payload.state);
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

    const handleMatchProgress = (payload: {
      matchId: string;
      userId: string;
      bestPassed: number;
      bestTotal: number;
    }) => {
      if (payload.matchId !== matchId) return;
      setRoom((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          players: prev.players.map((p) =>
            p.userId === payload.userId
              ? {
                  ...p,
                  bestPassed: Math.max(p.bestPassed, payload.bestPassed),
                  bestTotal: payload.bestTotal,
                }
              : p,
          ),
        };
      });
    };

    const handleMatchEnd = (payload: {
      matchId: string;
      state: RoomStateDTO;
    }) => {
      if (payload.matchId === matchId) {
        applyRoomState(payload.state);
        navigate(`/matches/${matchId}/results`, { replace: true });
      }
    };

    const handleSubmissionQueued = (payload: {
      matchId: string;
      submission: SubmissionSummaryDTO;
    }) => {
      if (payload.matchId !== matchId) return;
      setSubmissions((prev) => upsertSubmission(prev, payload.submission));
    };

    const handleSubmissionResult = (payload: {
      matchId: string;
      submission: SubmissionSummaryDTO;
    }) => {
      if (payload.matchId !== matchId) return;
      setSubmissions((prev) => upsertSubmission(prev, payload.submission));
      if (payload.submission.verdict === 'ACCEPTED') {
        playSoundRef.current('success');
      } else if (
        payload.submission.verdict !== 'QUEUED' &&
        payload.submission.verdict !== 'JUDGING'
      ) {
        playSoundRef.current('error');
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('match:error', handleMatchError);
    socket.on('room:state', handleState);
    socket.on('room:presence', handlePresence);
    socket.on('match:countdown', handleMatchCountdown);
    socket.on('match:start', handleMatchStart);
    socket.on('match:timer', handleMatchTimer);
    socket.on('match:progress', handleMatchProgress);
    socket.on('match:end', handleMatchEnd);
    socket.on('submission:queued', handleSubmissionQueued);
    socket.on('submission:result', handleSubmissionResult);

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
      socket.off('room:presence', handlePresence);
      socket.off('match:countdown', handleMatchCountdown);
      socket.off('match:start', handleMatchStart);
      socket.off('match:timer', handleMatchTimer);
      socket.off('match:progress', handleMatchProgress);
      socket.off('match:end', handleMatchEnd);
      socket.off('submission:queued', handleSubmissionQueued);
      socket.off('submission:result', handleSubmissionResult);
    };
  }, [matchId, applyRoomState, navigate]);

  const timerTargetIso =
    room?.status === 'COUNTDOWN'
      ? room.countdownEndsAt
      : room?.status === 'LIVE'
        ? room.endsAt
        : null;
  const remainingMs = useServerTimer(timerTargetIso, serverOffsetMs);

  const opponent = useMemo(
    () => room?.players.find((p) => p.userId !== user?.id) ?? null,
    [room, user?.id],
  );

  const handleRun = async () => {
    if (!matchId) return;
    setActionError(null);
    setOutputTab('run');
    setMobilePane('output');
    setIsRunning(true);
    try {
      const result = await battleApi.runCode(matchId, { language, code });
      setRunResult(result);
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to run sample tests.',
      );
    } finally {
      setIsRunning(false);
    }
  };

  const handleSubmit = async () => {
    if (!matchId) return;
    setActionError(null);
    setOutputTab('submissions');
    setMobilePane('output');
    setIsSubmitting(true);
    try {
      const clientRequestId =
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await battleApi.submitCode(matchId, {
        language,
        code,
        clientRequestId,
      });
      setSubmissions((prev) => upsertSubmission(prev, res.submission));
    } catch (err) {
      setActionError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to submit solution.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
        Loading battle workspace...
      </div>
    );
  }

  if (loadError || !room) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 text-center">
        <h1 className="text-lg font-semibold text-white">Battle unavailable</h1>
        <p className="mt-2 text-sm text-slate-400">
          {loadError ?? 'Unable to load this match.'}
        </p>
        <Link to="/dashboard" className="mt-6">
          <Button variant="secondary">Return to dashboard</Button>
        </Link>
      </div>
    );
  }

  const isLive = room.status === 'LIVE';
  const isFinished = room.status === 'FINISHED';
  const userWon = isFinished && room.winnerId === user?.id;
  const isDraw = isFinished && room.winnerId === null;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas text-slate-100">
      {/* Top Battle Bar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3 py-2 sm:px-4">
        <div className="flex items-center gap-3 min-w-0">
          <Logo to="/dashboard" />
          <span className="hidden rounded border border-border-strong bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-300 sm:inline">
            {room.roomCode}
          </span>
          <span className="rounded border border-accent/30 bg-accent-muted px-2 py-0.5 font-mono text-[11px] font-medium text-accent">
            {room.status}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {timerTargetIso && (
            <div
              className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-canvas px-2.5 py-1 font-mono text-xs font-semibold text-white"
              aria-label="Match timer"
            >
              <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              {formatMsAsMMSS(remainingMs)}
            </div>
          )}

          {opponent && (
            <div className="hidden items-center gap-2 rounded-md border border-border-subtle bg-canvas px-2.5 py-1 text-xs md:flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  opponent.connectionStatus === 'CONNECTED'
                    ? 'bg-success'
                    : 'bg-warning'
                }`}
              />
              <span className="max-w-[120px] truncate font-mono text-slate-200">
                {opponent.username}
              </span>
              <span className="font-mono text-slate-400">
                {opponent.bestPassed}/{opponent.bestTotal}
              </span>
            </div>
          )}

          <span
            className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-400"
            title={socketConnected ? 'Live sync connected' : 'Reconnecting'}
          >
            {socketConnected ? (
              <Wifi className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            ) : (
              <WifiOff
                className="h-3.5 w-3.5 text-warning"
                aria-hidden="true"
              />
            )}
          </span>

          <Link to="/dashboard">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Exit</span>
            </Button>
          </Link>
        </div>
      </header>

      {/* Finished summary bar (dedicated Result screen arrives in M5) */}
      {isFinished && (
        <div
          role="status"
          className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface-elevated px-4 py-2 text-xs"
        >
          <span className="inline-flex items-center gap-2 font-medium text-white">
            <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
            {isDraw
              ? `Match ended in a draw (${room.endReason ?? 'TIMEOUT_DRAW'}).`
              : userWon
                ? `Victory! (${room.endReason ?? 'ACCEPTED_SOLUTION'})`
                : `Match finished — ${opponent?.username ?? 'Opponent'} won (${room.endReason ?? 'FINISHED'}).`}
          </span>
          <Link to="/dashboard" className="font-medium text-accent hover:underline">
            Return to dashboard
          </Link>
        </div>
      )}

      {/* Mobile Tab Bar */}
      <div className="flex shrink-0 border-b border-border-subtle bg-surface lg:hidden">
        {(
          [
            { id: 'problem', label: 'Problem', Icon: FileText },
            { id: 'code', label: 'Code', Icon: Code2 },
            { id: 'output', label: 'Output', Icon: Terminal },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobilePane(id)}
            className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-medium ${
              mobilePane === id
                ? 'border-accent text-white'
                : 'border-transparent text-slate-400'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* Main Workspace (Resizable Split Pane on Desktop) */}
      <main
        ref={workspaceRef}
        className="flex min-h-0 flex-1 flex-col lg:flex-row"
      >
        {/* Left: Problem Statement */}
        <section
          aria-label="Problem description"
          style={{ flexBasis: `${splitPercent}%` }}
          className={`min-h-0 overflow-y-auto border-border-subtle bg-surface lg:block lg:shrink-0 lg:grow-0 lg:border-r ${
            mobilePane === 'problem' ? 'block flex-1' : 'hidden'
          }`}
        >
          <ProblemPanel
            problem={problem}
            isLoading={!problem && Boolean(room.problemId)}
          />
        </section>

        {/* Draggable Splitter (Desktop only) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize problem and editor panels"
          onMouseDown={() => {
            draggingRef.current = true;
            document.body.style.cursor = 'col-resize';
            document.body.style.userSelect = 'none';
          }}
          className="hidden w-1.5 shrink-0 cursor-col-resize bg-[#11141C] transition-colors hover:bg-accent/60 lg:block"
        />

        {/* Right: Code Editor + Output */}
        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div
            className={`min-h-0 flex-[3] border-b border-border-subtle lg:block ${
              mobilePane === 'code' ? 'flex flex-1 flex-col' : 'hidden'
            }`}
          >
            <CodeEditorPanel
              language={language}
              onLanguageChange={setLanguage}
              supportedLanguages={
                problem?.supportedLanguages ?? ['PYTHON3', 'CPP17']
              }
              code={code}
              onCodeChange={setCode}
              onReset={resetToStarter}
              onRun={handleRun}
              onSubmit={handleSubmit}
              isRunning={isRunning}
              isSubmitting={isSubmitting}
              disabled={!isLive}
            />
          </div>

          <div
            className={`min-h-0 flex-[2] lg:block ${
              mobilePane === 'output' ? 'flex flex-1 flex-col' : 'hidden'
            }`}
          >
            <OutputPanel
              activeTab={outputTab}
              onTabChange={setOutputTab}
              runResult={runResult}
              isRunning={isRunning}
              submissions={submissions}
              isSubmitting={isSubmitting}
              actionError={actionError}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
