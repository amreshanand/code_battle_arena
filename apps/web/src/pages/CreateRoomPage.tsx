import { ArrowRight, PlusSquare, ShieldCheck, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { ApiClientError } from '../services/api';
import { roomsApi } from '../services/rooms';

export function CreateRoomPage() {
  const navigate = useNavigate();
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    setError(null);
    setIsCreating(true);
    try {
      const { room } = await roomsApi.create();
      navigate(`/rooms/${room.id}`, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to create room right now. Please try again.');
      }
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <div className="rounded-lg border border-border-strong bg-surface p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-md border border-accent/30 bg-accent-muted text-accent">
              <PlusSquare className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">
                Create a private 1v1 room
              </h1>
              <p className="text-sm text-slate-400">
                Invite one opponent using a unique room code or shareable link.
              </p>
            </div>
          </div>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <Users className="h-4 w-4 text-accent" aria-hidden="true" />
                Room capacity
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                Strictly limited to 2 players (Host and Guest). Additional
                join attempts are rejected server-side.
              </p>
            </div>
            <div className="rounded-md border border-border-subtle bg-canvas p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
                <ShieldCheck
                  className="h-4 w-4 text-accent"
                  aria-hidden="true"
                />
                Waiting expiry
              </div>
              <p className="mt-1.5 text-xs text-slate-400">
                Waiting rooms expire automatically after their invite TTL if
                no opponent joins.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-5 rounded-md border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-red-300"
            >
              {error}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-6">
            <Link to="/dashboard">
              <Button variant="ghost" type="button">
                Back to dashboard
              </Button>
            </Link>
            <Button
              type="button"
              size="lg"
              onClick={handleCreate}
              isLoading={isCreating}
            >
              Create private room
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
