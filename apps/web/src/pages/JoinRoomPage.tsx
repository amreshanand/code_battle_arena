import {
  roomCodeSchema,
  type RoomPreviewDTO,
} from '@code-battle-arena/shared';
import { ArrowRight, KeyRound, Users } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { ApiClientError } from '../services/api';
import { roomsApi } from '../services/rooms';

export function JoinRoomPage() {
  const { roomCode: routeRoomCode } = useParams<{ roomCode?: string }>();
  const navigate = useNavigate();

  const [codeInput, setCodeInput] = useState(
    routeRoomCode ? routeRoomCode.toUpperCase() : '',
  );
  const [preview, setPreview] = useState<RoomPreviewDTO | null>(null);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const previewRequestVersion = useRef(0);

  const loadPreview = async (rawCode: string) => {
    const version = ++previewRequestVersion.current;
    setFieldError(undefined);
    setFormError(null);
    setPreview(null);

    const parsed = roomCodeSchema.safeParse(rawCode);
    if (!parsed.success) {
      setIsLoadingPreview(false);
      setFieldError(parsed.error.issues[0]?.message ?? 'Invalid invite code');
      return;
    }

    setIsLoadingPreview(true);
    try {
      const data = await roomsApi.previewByCode(parsed.data);
      if (version !== previewRequestVersion.current) return;
      setPreview(data.preview);
    } catch (err) {
      if (version !== previewRequestVersion.current) return;
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to look up room invite. Please try again.');
      }
    } finally {
      if (version === previewRequestVersion.current) {
        setIsLoadingPreview(false);
      }
    }
  };

  useEffect(() => {
    if (routeRoomCode) {
      const normalized = routeRoomCode.toUpperCase();
      setCodeInput(normalized);
      void loadPreview(normalized);
    }
    return () => {
      previewRequestVersion.current += 1;
    };
  }, [routeRoomCode]);

  const handleLookup = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await loadPreview(codeInput);
  };

  const handleJoin = async () => {
    if (!preview) return;
    if (preview.isMember) {
      navigate(`/rooms/${preview.id}`, { replace: true });
      return;
    }

    setFormError(null);
    setIsJoining(true);
    try {
      const { room } = await roomsApi.joinByCode(preview.roomCode);
      navigate(`/rooms/${room.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
        await loadPreview(preview.roomCode);
      } else {
        setFormError('Unable to join room right now. Please try again.');
      }
    } finally {
      setIsJoining(false);
    }
  };

  const canJoin =
    preview !== null &&
    (preview.isMember ||
      (preview.status === 'WAITING' &&
        preview.playerCount < preview.maxPlayers));

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <div className="rounded-lg border border-border-strong bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md border border-accent/30 bg-accent-muted text-accent">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">
                Join a private room
              </h1>
              <p className="text-sm text-slate-400">
                Enter your room invite code to join your opponent.
              </p>
            </div>
          </div>

          <form onSubmit={handleLookup} className="mt-6 space-y-4" noValidate>
            <Input
              label="Invite code"
              name="roomCode"
              type="text"
              placeholder="ABCD2345"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              error={fieldError}
              className="font-mono uppercase tracking-widest"
              required
            />

            <Button
              type="submit"
              variant="secondary"
              className="w-full"
              isLoading={isLoadingPreview}
            >
              Find room
            </Button>
          </form>

          {formError && (
            <div
              role="alert"
              className="mt-5 rounded-md border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-red-300"
            >
              {formError}
            </div>
          )}

          {preview && (
            <div className="mt-6 rounded-md border border-border-strong bg-canvas p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-xs text-slate-400">
                    ROOM {preview.roomCode}
                  </p>
                  <p className="mt-1 text-sm font-medium text-white">
                    Hosted by{' '}
                    <span className="font-mono">{preview.hostUsername}</span>
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 py-1 font-mono text-xs text-slate-200">
                  <Users className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  {preview.playerCount}/{preview.maxPlayers}
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 border-t border-border-subtle pt-4">
                <span className="font-mono text-xs text-slate-400">
                  Status: {preview.status}
                </span>

                {canJoin ? (
                  <Button
                    type="button"
                    onClick={handleJoin}
                    isLoading={isJoining}
                  >
                    {preview.isMember ? 'Return to room' : 'Join room'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : (
                  <span className="text-xs font-medium text-red-400">
                    {preview.playerCount >= preview.maxPlayers
                      ? 'Room is full'
                      : `Room is ${preview.status.toLowerCase()}`}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="mt-6 border-t border-border-subtle pt-5">
            <Link to="/dashboard">
              <Button variant="ghost" size="sm" type="button">
                Back to dashboard
              </Button>
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
