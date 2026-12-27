import type { Difficulty, Verdict } from '@code-battle-arena/shared';

const VERDICT_STYLES: Record<Verdict, string> = {
  ACCEPTED: 'border-success/40 bg-success/10 text-emerald-300',
  WRONG_ANSWER: 'border-danger/40 bg-danger/10 text-red-300',
  COMPILATION_ERROR: 'border-danger/40 bg-danger/10 text-red-300',
  RUNTIME_ERROR: 'border-danger/40 bg-danger/10 text-red-300',
  TIME_LIMIT_EXCEEDED: 'border-warning/40 bg-warning/10 text-amber-300',
  MEMORY_LIMIT_EXCEEDED: 'border-warning/40 bg-warning/10 text-amber-300',
  JUDGE_ERROR: 'border-warning/40 bg-warning/10 text-amber-300',
  QUEUED: 'border-accent/40 bg-accent-muted text-blue-300',
  JUDGING: 'border-accent/40 bg-accent-muted text-blue-300',
};

const VERDICT_LABELS: Record<Verdict, string> = {
  ACCEPTED: 'Accepted',
  WRONG_ANSWER: 'Wrong Answer',
  COMPILATION_ERROR: 'Compilation Error',
  RUNTIME_ERROR: 'Runtime Error',
  TIME_LIMIT_EXCEEDED: 'Time Limit',
  MEMORY_LIMIT_EXCEEDED: 'Memory Limit',
  JUDGE_ERROR: 'Judge Error',
  QUEUED: 'Queued',
  JUDGING: 'Judging...',
};

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  EASY: 'border-success/30 bg-success/10 text-emerald-300',
  MEDIUM: 'border-warning/30 bg-warning/10 text-amber-300',
  HARD: 'border-danger/30 bg-danger/10 text-red-300',
};

export function VerdictBadge({ verdict }: { verdict: Verdict }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${VERDICT_STYLES[verdict]}`}
    >
      {VERDICT_LABELS[verdict]}
    </span>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: Difficulty }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${DIFFICULTY_STYLES[difficulty]}`}
    >
      {difficulty}
    </span>
  );
}
