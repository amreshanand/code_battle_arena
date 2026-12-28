import type {
  RunCodeResponse,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import {
  AlertCircle,
  CheckCircle2,
  History,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { VerdictBadge } from './VerdictBadge';

export type OutputTab = 'run' | 'submissions';

export function OutputPanel({
  activeTab,
  onTabChange,
  runResult,
  isRunning,
  submissions,
  isSubmitting,
  actionError,
}: {
  activeTab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
  runResult: RunCodeResponse | null;
  isRunning: boolean;
  submissions: SubmissionSummaryDTO[];
  isSubmitting: boolean;
  actionError: string | null;
}) {
  const [showErrorPane, setShowErrorPane] = useState(false);
  const [showInputPane, setShowInputPane] = useState(false);
  const [customInput, setCustomInput] = useState('');

  const collectedError =
    actionError ||
    runResult?.errorMessage ||
    runResult?.cases.find((c) => c.stderr)?.stderr ||
    submissions[0]?.errorMessage ||
    null;

  const isRunSelected = activeTab === 'run' && !showErrorPane && !showInputPane;
  const isSubsSelected =
    activeTab === 'submissions' && !showErrorPane && !showInputPane;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0E1117]">
      <div className="flex shrink-0 items-center gap-1 border-b border-border-subtle bg-[#11141C] px-3 pt-1.5">
        <button
          type="button"
          onClick={() => {
            setShowErrorPane(false);
            setShowInputPane(false);
            onTabChange('run');
          }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            isRunSelected
              ? 'border-accent text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
          Sample Results
        </button>

        <button
          type="button"
          onClick={() => {
            setShowErrorPane(false);
            setShowInputPane(true);
          }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            showInputPane
              ? 'border-accent text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Input
        </button>

        <button
          type="button"
          onClick={() => {
            setShowInputPane(false);
            setShowErrorPane(true);
          }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            showErrorPane
              ? 'border-danger text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Error
          {collectedError && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-danger"
              aria-label="Error present"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setShowErrorPane(false);
            setShowInputPane(false);
            onTabChange('submissions');
          }}
          className={`inline-flex items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            isSubsSelected
              ? 'border-accent text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="h-3.5 w-3.5" aria-hidden="true" />
          Submissions ({submissions.length})
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4 text-xs">
        {actionError && !showErrorPane && (
          <div
            role="alert"
            className="mb-3 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-red-300"
          >
            {actionError}
          </div>
        )}

        {showInputPane ? (
          <div className="flex h-full flex-col gap-2">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Scratchpad (paste sample input to trace edge cases)</span>
              {customInput && (
                <button
                  type="button"
                  onClick={() => setCustomInput('')}
                  className="text-slate-400 hover:text-white"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              aria-label="Custom stdin scratchpad"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              rows={5}
              placeholder="Paste test input here..."
              className="min-h-[110px] w-full flex-1 resize-none rounded-md border border-border-subtle bg-[#0B0D12] p-3 font-mono text-xs text-slate-200 focus:border-accent focus:outline-none"
            />
          </div>
        ) : showErrorPane ? (
          collectedError ? (
            <pre className="overflow-x-auto rounded-md border border-danger/30 bg-[#0B0D12] p-3.5 font-mono text-[11px] leading-relaxed text-red-300">
              {collectedError}
            </pre>
          ) : (
            <p className="text-slate-400">
              No compilation or runtime errors recorded.
            </p>
          )
        ) : activeTab === 'run' ? (
          isRunning ? (
            <p className="font-mono text-slate-400">Running sample cases...</p>
          ) : !runResult ? (
            <p className="text-slate-400">
              Click <span className="font-medium text-slate-200">Run</span> (or
              press <kbd className="rounded border border-border-strong px-1 font-mono text-[10px]">⌘↵</kbd>) to
              test against public sample cases.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <VerdictBadge verdict={runResult.verdict} />
                <span className="font-mono text-slate-300">
                  {runResult.passed}/{runResult.total} samples passed
                </span>
                {runResult.executionTime !== null && (
                  <span className="font-mono text-slate-400">
                    {runResult.executionTime} ms
                  </span>
                )}
              </div>

              {runResult.errorMessage && (
                <pre className="overflow-x-auto rounded-md border border-danger/30 bg-[#0B0D12] p-3 font-mono text-[11px] text-red-300">
                  {runResult.errorMessage}
                </pre>
              )}

              <div className="space-y-2.5">
                {runResult.cases.map((tc) => (
                  <div
                    key={tc.orderIndex}
                    className="rounded-md border border-border-subtle bg-[#0B0D12] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono font-medium text-slate-200">
                        {tc.passed ? (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-success"
                            aria-hidden="true"
                          />
                        ) : (
                          <XCircle
                            className="h-3.5 w-3.5 text-danger"
                            aria-hidden="true"
                          />
                        )}
                        Sample {tc.orderIndex + 1}
                      </span>
                      <VerdictBadge verdict={tc.verdict} />
                    </div>
                    {tc.stdout !== null && (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">
                            Your output
                          </p>
                          <pre className="mt-1 overflow-x-auto rounded border border-border-subtle bg-[#11141C] p-2 font-mono text-[11px] text-slate-200">
                            {tc.stdout}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] uppercase tracking-wider text-slate-500">
                            Expected
                          </p>
                          <pre className="mt-1 overflow-x-auto rounded border border-border-subtle bg-[#11141C] p-2 font-mono text-[11px] text-slate-200">
                            {tc.expectedOutput}
                          </pre>
                        </div>
                      </div>
                    )}
                    {tc.stderr && (
                      <pre className="mt-2 overflow-x-auto rounded border border-danger/20 bg-[#11141C] p-2 font-mono text-[11px] text-red-300">
                        {tc.stderr}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        ) : (
          <div className="space-y-2.5">
            {isSubmitting && (
              <p className="font-mono text-accent">Submitting solution...</p>
            )}
            {submissions.length === 0 ? (
              <p className="text-slate-400">
                No submissions yet. Hidden test results appear here privately
                after you click Submit.
              </p>
            ) : (
              submissions.map((sub) => (
                <div
                  key={sub.id}
                  className="rounded-md border border-border-subtle bg-[#0B0D12] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-slate-400">
                        #{sub.sequenceNumber}
                      </span>
                      <VerdictBadge verdict={sub.verdict} />
                    </div>
                    <span className="font-mono text-slate-300">
                      {sub.passed}/{sub.total} passed
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-500">
                    <span>{sub.language}</span>
                    {sub.executionTime !== null && (
                      <span>{sub.executionTime} ms</span>
                    )}
                    {sub.memoryUsed !== null && (
                      <span>{sub.memoryUsed} KB</span>
                    )}
                    <span>
                      {new Date(sub.receivedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  {sub.errorMessage && (
                    <pre className="mt-2 overflow-x-auto rounded bg-[#11141C] p-2 font-mono text-[11px] text-red-300">
                      {sub.errorMessage}
                    </pre>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
