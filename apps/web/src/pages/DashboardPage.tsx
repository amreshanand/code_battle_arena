import {
  ArrowRight,
  CheckCircle2,
  Code2,
  KeyRound,
  Lock,
  PlusSquare,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';

export function DashboardPage() {
  const { user } = useAuth();

  if (!user) {
    return null;
  }

  const joinedDate = new Date(user.createdAt).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
        <div className="flex flex-col gap-4 border-b border-border-subtle pb-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs uppercase tracking-wider text-accent">
              Authenticated Workspace
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Welcome, {user.username}
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Your account session is active and verified via HTTP-only cookies.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 self-start rounded-md border border-success/30 bg-success/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Session active
          </div>
        </div>

        {/* Private 1v1 Room Actions */}
        <section className="mt-8 grid gap-4 sm:grid-cols-2" aria-label="Room actions">
          <div className="flex flex-col justify-between rounded-lg border border-border-strong bg-surface p-6">
            <div>
              <div className="flex items-center gap-2.5">
                <PlusSquare className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Create Battle Room
                </h2>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                Open a private 1v1 room and share an invite code or link with
                your opponent.
              </p>
            </div>
            <div className="mt-5">
              <Link to="/rooms/create">
                <Button type="button">
                  Create room
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-lg border border-border-strong bg-surface p-6">
            <div>
              <div className="flex items-center gap-2.5">
                <KeyRound className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2 className="text-base font-semibold text-white">
                  Join Battle Room
                </h2>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                Enter an 8-character invite code from another player to enter
                their waiting room.
              </p>
            </div>
            <div className="mt-5">
              <Link to="/rooms/join">
                <Button variant="secondary" type="button">
                  Join with code
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        </section>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {/* Account summary (real backend data only) */}
          <section className="rounded-lg border border-border-subtle bg-surface p-6 lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <User className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                Account details
              </h2>
            </div>

            <dl className="mt-6 grid gap-5 sm:grid-cols-2">
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs font-medium text-slate-500">Username</dt>
                <dd className="mt-1 font-mono text-sm text-slate-100">
                  {user.username}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs font-medium text-slate-500">Email</dt>
                <dd className="mt-1 truncate text-sm text-slate-100">
                  {user.email}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs font-medium text-slate-500">
                  Account ID
                </dt>
                <dd className="mt-1 truncate font-mono text-xs text-slate-300">
                  {user.id}
                </dd>
              </div>
              <div className="rounded-md border border-border-subtle bg-canvas p-4">
                <dt className="text-xs font-medium text-slate-500">
                  Member since
                </dt>
                <dd className="mt-1 text-sm text-slate-100">{joinedDate}</dd>
              </div>
            </dl>
          </section>

          {/* Supported languages */}
          <section className="rounded-lg border border-border-subtle bg-surface p-6">
            <div className="flex items-center gap-2.5">
              <Code2 className="h-4 w-4 text-accent" aria-hidden="true" />
              <h2 className="text-base font-semibold text-white">
                Supported languages
              </h2>
            </div>
            <p className="mt-2 text-sm text-slate-400">
              Configured for Version 1 coding battles.
            </p>
            <div className="mt-5 space-y-3">
              <div className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-4 py-3">
                <span className="font-mono text-sm text-slate-100">
                  Python 3
                </span>
                <span className="font-mono text-xs text-slate-500">
                  PYTHON3
                </span>
              </div>
              <div className="flex items-center justify-between rounded-md border border-border-subtle bg-canvas px-4 py-3">
                <span className="font-mono text-sm text-slate-100">C++17</span>
                <span className="font-mono text-xs text-slate-500">CPP17</span>
              </div>
            </div>
          </section>
        </div>

        {/* Honest delivery status */}
        <section className="mt-6 rounded-lg border border-border-subtle bg-surface p-6">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-strong bg-canvas text-slate-400">
              <Lock className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-white">
                What is available now
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-400">
                Create or join private 1v1 rooms with invite codes, live ready
                state, and presence sync. Problems, the Monaco battle editor,
                isolated code execution, and match history arrive in subsequent
                approved phases. No placeholder match metrics are displayed
                here.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
