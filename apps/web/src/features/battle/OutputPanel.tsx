import type {
  CustomRunResponse,
  CustomRunStatus,
  RunCodeResponse,
  SubmissionSummaryDTO,
} from '@code-battle-arena/shared';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  History,
  Play,
  Terminal,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { VerdictBadge } from './VerdictBadge';

export type OutputTab = 'run' | 'submissions';

const CUSTOM_STATUS_META: Record<
  CustomRunStatus,
  { label: string; className: string }
> = {
  EXECUTED: {
    label: 'Executed',
    className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  },
  COMPILATION_ERROR: {
    label: 'Compilation Error',
    className: 'border-danger/40 bg-danger/10 text-red-300',
  },
  RUNTIME_ERROR: {
    label: 'Runtime Error',
    className: 'border-danger/40 bg-danger/10 text-red-300',
  },
  TIME_LIMIT_EXCEEDED: {
    label: 'Time Limit Exceeded',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  MEMORY_LIMIT_EXCEEDED: {
    label: 'Memory Limit Exceeded',
    className: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  },
  JUDGE_ERROR: {
    label: 'Judge Error',
    className: 'border-danger/40 bg-danger/10 text-red-300',
  },
};

export function OutputPanel({
  activeTab,
  onTabChange,
  runResult,
  isRunning,
  customResult,
  isRunningCustom,
  onRunCustom,
  onClearCustomResult,
  submissions,
  isSubmitting,
  actionError,
  disabled,
}: {
  activeTab: OutputTab;
  onTabChange: (tab: OutputTab) => void;
  runResult: RunCodeResponse | null;
  isRunning: boolean;
  customResult?: CustomRunResponse | null;
  isRunningCustom?: boolean;
  onRunCustom?: (stdin: string) => void;
  onClearCustomResult?: () => void;
  submissions: SubmissionSummaryDTO[];
  isSubmitting: boolean;
  actionError: string | null;
  disabled?: boolean;
}) {
  const [showErrorPane, setShowErrorPane] = useState(false);
  const [showInputPane, setShowInputPane] = useState(false);
  const [customInput, setCustomInput] = useState('');
  const [copiedStdout, setCopiedStdout] = useState(false);

  const collectedError =
    actionError ||
    customResult?.compileOutput ||
    customResult?.stderr ||
    customResult?.errorMessage ||
    runResult?.errorMessage ||
    runResult?.cases.find((c) => c.stderr)?.stderr ||
    submissions[0]?.errorMessage ||
    null;

  const isRunSelected = activeTab === 'run' && !showErrorPane && !showInputPane;
  const isSubsSelected =
    activeTab === 'submissions' && !showErrorPane && !showInputPane;

  const handleCopyStdout = async () => {
    if (!customResult?.stdout) return;
    try {
      await navigator.clipboard.writeText(customResult.stdout);
      setCopiedStdout(true);
      window.setTimeout(() => setCopiedStdout(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0E1117]">
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border-subtle bg-[#11141C] px-3 pt-1.5">
        <button
          type="button"
          onClick={() => {
            setShowErrorPane(false);
            setShowInputPane(false);
            onTabChange('run');
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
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
          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
            showInputPane
              ? 'border-accent text-white'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          Custom Input
        </button>

        <button
          type="button"
          onClick={() => {
            setShowInputPane(false);
            setShowErrorPane(true);
          }}
          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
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
          className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider transition-colors ${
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
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400">
                Custom Run executes via the judge sandbox without creating a
                submission or exposing hidden tests.
              </p>
              <div className="flex items-center gap-2">
                {customInput && (
                  <button
                    type="button"
                    onClick={() => setCustomInput('')}
                    className="text-[11px] text-slate-400 hover:text-white"
                  >
                    Clear input
                  </button>
                )}
                {onRunCustom && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    isLoading={Boolean(isRunningCustom)}
                    disabled={disabled || Boolean(isRunning) || Boolean(isSubmitting)}
                    onClick={() => onRunCustom(customInput)}
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    Run Custom Input
                  </Button>
                )}
              </div>
            </div>

            <textarea
              aria-label="Custom stdin input"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              rows={4}
              placeholder="Enter custom stdin (max 16 KB)..."
              className="w-full resize-y rounded-md border border-border-subtle bg-[#0B0D12] p-3 font-mono text-xs text-slate-200 focus:border-accent focus:outline-none"
            />

            {isRunningCustom ? (
              <p className="font-mono text-slate-400" role="status">
                Running with custom input...
              </p>
            ) : customResult ? (
              <div className="space-y-2.5 rounded-md border border-border-subtle bg-[#0B0D12] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[10px] font-semibold ${CUSTOM_STATUS_META[customResult.status].className}`}
                    >
                      Custom Run: {CUSTOM_STATUS_META[customResult.status].label}
                    </span>
                    {customResult.executionTime !== null && (
                      <span className="font-mono text-[11px] text-slate-400">
                        {customResult.executionTime} ms
                      </span>
                    )}
                    {customResult.memoryUsed !== null && (
                      <span className="font-mono text-[11px] text-slate-400">
                        {customResult.memoryUsed} KB
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {customResult.stdout && (
                      <button
                        type="button"
                        onClick={() => void handleCopyStdout()}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 hover:text-white"
                      >
                        {copiedStdout ? (
                          <>
                            <Check
                              className="h-3 w-3 text-emerald-400"
                              aria-hidden="true"
                            />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            Copy output
                          </>
                        )}
                      </button>
                    )}
                    {onClearCustomResult && (
                      <button
                        type="button"
                        onClick={onClearCustomResult}
                        className="text-[11px] text-slate-400 hover:text-white"
                      >
                        Clear output
                      </button>
                    )}
                  </div>
                </div>

                {customResult.stdout !== null && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-500">
                      Stdout
                    </p>
                    <pre className="mt-1 overflow-x-auto rounded border border-border-subtle bg-[#11141C] p-2 font-mono text-[11px] text-slate-200">
                      {customResult.stdout || '(empty)'}
                    </pre>
                  </div>
                )}

                {customResult.compileOutput && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-red-400">
                      Compile Output
                    </p>
                    <pre className="mt-1 overflow-x-auto rounded border border-danger/30 bg-[#11141C] p-2 font-mono text-[11px] text-red-300">
                      {customResult.compileOutput}
                    </pre>
                  </div>
                )}

                {customResult.stderr && (
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-red-400">
                      Stderr
                    </p>
                    <pre className="mt-1 overflow-x-auto rounded border border-danger/30 bg-[#11141C] p-2 font-mono text-[11px] text-red-300">
                      {customResult.stderr}
                    </pre>
                  </div>
                )}

                {customResult.errorMessage &&
                  !customResult.compileOutput &&
                  !customResult.stderr && (
                    <pre className="overflow-x-auto rounded border border-danger/30 bg-[#11141C] p-2 font-mono text-[11px] text-red-300">
                      {customResult.errorMessage}
                    </pre>
                  )}
              </div>
            ) : (
              <p className="text-slate-500">
                Enter optional stdin above and click{' '}
                <span className="font-medium text-slate-300">
                  Run Custom Input
                </span>{' '}
                to execute against the judge sandbox.
              </p>
            )}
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
              press{' '}
              <kbd className="rounded border border-border-strong px-1 font-mono text-[10px]">
                ⌘↵
              </kbd>
              ) to test against public sample cases.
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
