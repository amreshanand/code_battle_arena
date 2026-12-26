import {
  ArrowRight,
  Clock,
  Code2,
  Lock,
  Server,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { useAuth } from '../features/auth/AuthContext';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Create a private room',
    description:
      'Generate an unpredictable invite link for a 1v1 match. Room capacity is enforced server-side at exactly two players.',
  },
  {
    step: '02',
    title: 'Compete on the same problem',
    description:
      'Both players receive the same problem statement with a server-authoritative 15-minute countdown timer.',
  },
  {
    step: '03',
    title: 'Run, submit, and resolve fairly',
    description:
      'Code executes in an isolated sandbox against public and hidden test cases. Winners are decided strictly by server receipt order.',
  },
];

const HIGHLIGHTS = [
  {
    icon: Clock,
    title: 'Server-authoritative clock',
    description:
      'Match start and end timestamps live in PostgreSQL. Refreshing or reconnecting never resets or pauses the timer.',
  },
  {
    icon: ShieldCheck,
    title: 'Deterministic winner resolution',
    description:
      'Every submission receives an atomic sequence number before judging so slow provider responses never change who won.',
  },
  {
    icon: Lock,
    title: 'Protected hidden test cases',
    description:
      'Hidden inputs, expected outputs, and test case identifiers never leave the backend API or socket payloads.',
  },
  {
    icon: Code2,
    title: 'Python 3 and C++17',
    description:
      'Focused Version 1 language support designed around predictable compilation, CPU limits, and memory limits.',
  },
  {
    icon: Server,
    title: 'Isolated execution boundary',
    description:
      'Untrusted submissions are never executed inside the Node.js API server. All runs go through a dedicated judge adapter.',
  },
  {
    icon: Terminal,
    title: 'Real-time state sync',
    description:
      'REST handles durable commands while authenticated Socket.IO connections keep both players synchronized.',
  },
];

const TECH_STACK = [
  'React',
  'TypeScript',
  'Vite',
  'Tailwind CSS',
  'Node.js',
  'Express',
  'PostgreSQL',
  'Prisma',
  'Socket.IO',
  'Judge0',
];

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />

      <main>
        {/* Hero */}
        <section className="border-b border-border-subtle">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-12 lg:items-center lg:py-24">
            <div className="lg:col-span-7">
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface px-3 py-1 text-xs font-medium text-slate-300">
                <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                Version 1 Core Platform
              </div>
              <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">
                Head-to-head coding battles built on strict server integrity.
              </h1>
              <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
                Code Battle Arena is a real-time 1v1 competitive programming
                platform. Open a private room, receive the same algorithmic
                problem, and race the clock in Python 3 or C++17.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to={user ? '/dashboard' : '/signup'}>
                  <Button size="lg">
                    {user ? 'Open Dashboard' : 'Create free account'}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </Link>
                {!user && (
                  <Link to="/login">
                    <Button variant="secondary" size="lg">
                      Sign in
                    </Button>
                  </Link>
                )}
              </div>
            </div>

            <div className="min-w-0 lg:col-span-5">
              <div className="overflow-hidden rounded-lg border border-border-strong bg-surface">
                <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
                  <span className="font-mono text-xs text-slate-400">
                    match-engine.contract.ts
                  </span>
                  <span className="font-mono text-xs text-accent">
                    SERVER AUTHORITATIVE
                  </span>
                </div>
                <pre className="overflow-x-auto p-5 font-mono text-xs leading-6 text-slate-300">
                  <code>{`MATCH_LIFECYCLE =
  WAITING -> COUNTDOWN -> LIVE -> FINISHED

DURATION:  15 minutes (DB startedAt / endsAt)
ORDERING:  atomic sequenceNumber per match
RECONNECT: 60s grace window (timer runs)
SANDBOX:   isolated judge adapter (no local exec)
LANGUAGES: PYTHON3 | CPP17`}</code>
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="border-b border-border-subtle">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                How it works
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Private 1v1 matches engineered for fair timing and reliable
                verdicts.
              </p>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="rounded-lg border border-border-subtle bg-surface p-6"
                >
                  <span className="font-mono text-xs font-medium text-accent">
                    STEP {item.step}
                  </span>
                  <h3 className="mt-3 text-base font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {item.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Feature Highlights */}
        <section className="border-b border-border-subtle">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight text-white">
                Engineering highlights
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Built with clear trust boundaries rather than client-side
                shortcuts.
              </p>
            </div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
                <div
                  key={title}
                  className="rounded-lg border border-border-subtle bg-surface p-5"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border-strong bg-canvas text-accent">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-white">
                    {title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Tech stack */}
        <section className="border-b border-border-subtle">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Platform stack
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {TECH_STACK.map((tech) => (
                <span
                  key={tech}
                  className="rounded-md border border-border-subtle bg-surface px-3 py-1.5 font-mono text-xs text-slate-300"
                >
                  {tech}
                </span>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6">
          <p>Code Battle Arena — Real-time 1v1 competitive coding platform.</p>
          <div className="flex items-center gap-5">
            <Link to="/login" className="hover:text-slate-300">
              Sign in
            </Link>
            <Link to="/signup" className="hover:text-slate-300">
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
