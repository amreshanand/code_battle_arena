import type { PublicProblemDTO } from '@code-battle-arena/shared';
import { Check, Clock, Copy, Cpu } from 'lucide-react';
import { useState } from 'react';
import { DifficultyBadge } from './VerdictBadge';

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-400 transition-colors hover:bg-surface-elevated hover:text-white"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-success" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" aria-hidden="true" />
          Copy
        </>
      )}
    </button>
  );
}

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
    <div className="space-y-5 p-5 text-[13.5px] leading-relaxed text-slate-300">
      <div className="border-b border-border-subtle pb-4">
        <h2 className="text-xl font-semibold tracking-tight text-white">
          {problem.title}
        </h2>
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <DifficultyBadge difficulty={problem.difficulty} />
          <span className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-400">
            <Clock className="h-3 w-3" aria-hidden="true" />
            Time Limit: {problem.timeLimitMs} ms
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-400">
            <Cpu className="h-3 w-3" aria-hidden="true" />
            Memory: {problem.memoryLimitMb} MB
          </span>
        </div>
      </div>

      <section aria-labelledby="problem-statement-heading">
        <h3
          id="problem-statement-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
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
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
        >
          Input Format
        </h3>
        <p className="mt-1.5 whitespace-pre-wrap text-slate-300">
          {problem.inputFormat}
        </p>
      </section>

      <section aria-labelledby="output-format-heading">
        <h3
          id="output-format-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
        >
          Output Format
        </h3>
        <p className="mt-1.5 whitespace-pre-wrap text-slate-300">
          {problem.outputFormat}
        </p>
      </section>

      <section aria-labelledby="constraints-heading">
        <h3
          id="constraints-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
        >
          Constraints
        </h3>
        <pre className="mt-2 overflow-x-auto rounded-md border border-border-subtle bg-[#0B0D12] p-3 font-mono text-xs text-slate-300">
          {problem.constraints}
        </pre>
      </section>

      <section aria-labelledby="examples-heading" className="space-y-3.5">
        <h3
          id="examples-heading"
          className="text-[11px] font-semibold uppercase tracking-wider text-slate-400"
        >
          Public Examples
        </h3>
        {problem.examples.map((example, idx) => (
          <div
            key={idx}
            className="overflow-hidden rounded-md border border-border-subtle bg-[#0B0D12]"
          >
            <div className="border-b border-border-subtle bg-[#11141C] px-3 py-1.5 font-mono text-[11px] font-medium text-slate-300">
              Sample Example {idx + 1}
            </div>
            <div className="grid gap-3 p-3 sm:grid-cols-2">
              <div className="min-w-0">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Input
                  </p>
                  <CopyButton
                    text={example.input}
                    label={`Copy sample ${idx + 1} input`}
                  />
                </div>
                <pre className="overflow-x-auto rounded border border-border-subtle bg-[#11141C] p-2 font-mono text-xs text-slate-200">
                  {example.input}
                </pre>
              </div>
              <div className="min-w-0">
                <div className="mb-1 flex items-center justify-between">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Output
                  </p>
                  <CopyButton
                    text={example.output}
                    label={`Copy sample ${idx + 1} output`}
                  />
                </div>
                <pre className="overflow-x-auto rounded border border-border-subtle bg-[#11141C] p-2 font-mono text-xs text-slate-200">
                  {example.output}
                </pre>
              </div>
            </div>
            {example.explanation && (
              <p className="border-t border-border-subtle bg-[#0E1117] px-3 py-2 text-xs text-slate-400">
                <span className="font-semibold text-slate-300">
                  Explanation:{' '}
                </span>
                {example.explanation}
              </p>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
