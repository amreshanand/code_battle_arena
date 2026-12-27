import type { PublicProblemDTO } from '@code-battle-arena/shared';
import { Clock, Cpu } from 'lucide-react';
import { DifficultyBadge } from './VerdictBadge';

export function ProblemPanel({
  problem,
  isLoading,
}: {
  problem: PublicProblemDTO | null;
  isLoading: boolean;
}) {
  if (isLoading) {
    return (
      <div className="space-y-4 p-5 animate-pulse">
        <div className="h-6 w-2/3 rounded bg-surface-elevated" />
        <div className="h-4 w-1/3 rounded bg-surface-elevated" />
        <div className="h-24 rounded bg-surface-elevated" />
        <div className="h-28 rounded bg-surface-elevated" />
      </div>
    );
  }

  if (!problem) {
    return (
      <div className="p-6 text-sm text-slate-400">
        Waiting for the match problem to be assigned...
      </div>
    );
  }

  return (
    <div className="space-y-6 p-5 text-sm leading-relaxed text-slate-300">
      <div className="border-b border-border-subtle pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <DifficultyBadge difficulty={problem.difficulty} />
          <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-400">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {problem.timeLimitMs} ms
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-xs text-slate-400">
            <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            {problem.memoryLimitMb} MB
          </span>
        </div>
        <h2 className="mt-2.5 text-xl font-semibold tracking-tight text-white">
          {problem.title}
        </h2>
      </div>

      <section aria-labelledby="problem-statement-heading">
        <h3
          id="problem-statement-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Problem Statement
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-slate-200">
          {problem.statement}
        </p>
      </section>

      <section aria-labelledby="input-format-heading">
        <h3
          id="input-format-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Input Format
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-slate-300">
          {problem.inputFormat}
        </p>
      </section>

      <section aria-labelledby="output-format-heading">
        <h3
          id="output-format-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Output Format
        </h3>
        <p className="mt-2 whitespace-pre-wrap text-slate-300">
          {problem.outputFormat}
        </p>
      </section>

      <section aria-labelledby="constraints-heading">
        <h3
          id="constraints-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Constraints
        </h3>
        <pre className="mt-2 overflow-x-auto rounded-md border border-border-subtle bg-canvas p-3 font-mono text-xs text-slate-300">
          {problem.constraints}
        </pre>
      </section>

      <section aria-labelledby="examples-heading" className="space-y-4">
        <h3
          id="examples-heading"
          className="text-xs font-semibold uppercase tracking-wider text-slate-400"
        >
          Public Examples
        </h3>
        {problem.examples.map((example, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-md border border-border-subtle bg-canvas"
          >
            <div className="border-b border-border-subtle bg-surface-elevated px-3 py-1.5 font-mono text-xs font-medium text-slate-300">
              Example {idx + 1}
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2">
              <div className="min-w-0">
                <p className="mb-1 text-[11px] font-medium uppercase text-slate-500">
                  Input
                </p>
                <pre className="overflow-x-auto rounded bg-surface p-2 font-mono text-xs text-slate-200">
                  {example.input}
                </pre>
              </div>
              <div className="min-w-0">
                <p className="mb-1 text-[11px] font-medium uppercase text-slate-500">
                  Output
                </p>
                <pre className="overflow-x-auto rounded bg-surface p-2 font-mono text-xs text-slate-200">
                  {example.output}
                </pre>
              </div>
            </div>
            {example.explanation && (
              <p className="border-t border-border-subtle px-3 py-2 text-xs text-slate-400">
                {example.explanation}
              </p>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
