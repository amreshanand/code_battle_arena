import { Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';

export function Logo({ to = '/' }: { to?: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2.5 text-slate-100 transition-opacity hover:opacity-90"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-md border border-accent/30 bg-accent-muted text-accent">
        <Terminal className="h-4 w-4" aria-hidden="true" />
      </span>
      <span className="font-mono text-sm font-semibold tracking-tight">
        Code Battle Arena
      </span>
    </Link>
  );
}
