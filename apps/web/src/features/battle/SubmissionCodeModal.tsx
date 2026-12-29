import type {
  AiCodeReviewResponse,
  EditorTheme,
  Language,
  SubmissionCodeDTO,
} from '@code-battle-arena/shared';
import { Check, Clock, Copy, Cpu, Sparkles, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { aiApi } from '../../services/ai';
import { ApiClientError } from '../../services/api';
import { usePreferences } from '../preferences/usePreferences';
import { VerdictBadge } from './VerdictBadge';

const LazyMonacoEditor = lazy(() => import('@monaco-editor/react'));

const MONACO_LANGUAGE: Record<Language, string> = {
  PYTHON3: 'python',
  CPP17: 'cpp',
};

const MONACO_THEME: Record<EditorTheme, string> = {
  VS_DARK: 'vs-dark',
  HC_BLACK: 'hc-black',
  VS_LIGHT: 'vs',
};

function formatLang(lang: Language): string {
  return lang === 'PYTHON3' ? 'Python 3' : 'C++17';
}

export function SubmissionCodeModal({
  open,
  submission,
  isLoading,
  error,
  onClose,
}: {
  open: boolean;
  submission: SubmissionCodeDTO | null;
  isLoading: boolean;
  error: string | null;
  onClose: () => void;
}) {
  const { preferences } = usePreferences();
  const [copied, setCopied] = useState(false);
  const [review, setReview] = useState<AiCodeReviewResponse | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const prevFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      setCopied(false);
      setReview(null);
      setReviewError(null);
      return;
    }

    prevFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const timer = window.setTimeout(() => closeRef.current?.focus(), 0);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocusRef.current?.focus();
    };
  }, [open, onClose]);

  const handleCopy = async () => {
    if (!submission?.sourceCode) return;
    try {
      await navigator.clipboard.writeText(submission.sourceCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleReviewWithAi = async () => {
    if (!submission?.submissionId || reviewLoading) return;
    setReviewLoading(true);
    setReviewError(null);
    try {
      const res = await aiApi.reviewSubmission({
        submissionId: submission.submissionId,
      });
      setReview(res.review);
    } catch (err) {
      setReviewError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to review submission right now.',
      );
    } finally {
      setReviewLoading(false);
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Submitted source code"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <h2 className="text-sm font-semibold text-white">
              Your submitted code
            </h2>
            {submission && (
              <>
                <VerdictBadge verdict={submission.verdict} />
                <span className="rounded border border-border-strong bg-canvas px-2 py-0.5 font-mono text-[11px] text-slate-300">
                  {formatLang(submission.language)}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2">
            {submission && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  isLoading={reviewLoading}
                  onClick={() => void handleReviewWithAi()}
                >
                  <Sparkles
                    className="h-3.5 w-3.5 text-accent"
                    aria-hidden="true"
                  />
                  Review with AI
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void handleCopy()}
                  aria-label="Copy source code"
                >
                {copied ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy code
                  </>
                )}
              </Button>
              </>
            )}
            <button
              ref={closeRef}
              type="button"
              onClick={onClose}
              aria-label="Close code viewer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border-subtle text-slate-300 transition hover:bg-surface-elevated hover:text-white"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Metadata bar */}
        {submission && !isLoading && !error && (
          <div className="flex shrink-0 flex-wrap items-center gap-4 border-b border-border-subtle bg-canvas/70 px-4 py-2 font-mono text-[11px] text-slate-400 sm:px-5">
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Clock className="h-3 w-3" aria-hidden="true" />
              {submission.executionTimeMs != null
                ? `${submission.executionTimeMs} ms`
                : '—'}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Cpu className="h-3 w-3" aria-hidden="true" />
              {submission.memoryKb != null ? `${submission.memoryKb} KB` : '—'}
            </span>
            <span>
              Submitted{' '}
              {new Date(submission.createdAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          </div>
        )}

        {/* AI Review panel */}
        {(review || reviewError) && (
          <div className="max-h-48 shrink-0 overflow-y-auto border-b border-border-subtle bg-slate-950/90 px-4 py-3 text-xs sm:px-5">
            {reviewError ? (
              <p role="alert" className="text-red-300">
                {reviewError}
              </p>
            ) : review ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-white">
                    AI Code Review ({review.provider})
                  </p>
                  <span className="font-mono text-[11px] text-slate-400">
                    Time: {review.timeComplexity} · Space:{' '}
                    {review.spaceComplexity}
                  </span>
                </div>
                <p className="text-slate-300">{review.summary}</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {review.strengths.length > 0 && (
                    <div>
                      <p className="font-medium text-emerald-400">Strengths</p>
                      <ul className="mt-0.5 list-inside list-disc text-slate-300">
                        {review.strengths.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {review.improvements.length > 0 && (
                    <div>
                      <p className="font-medium text-amber-300">
                        Improvements
                      </p>
                      <ul className="mt-0.5 list-inside list-disc text-slate-300">
                        {review.improvements.map((s, i) => (
                          <li key={i}>{s}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-hidden bg-[#0B0D12]">
          {isLoading ? (
            <div className="space-y-3 p-5" aria-busy="true">
              <div className="h-4 w-3/4 animate-pulse rounded bg-slate-800" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-slate-800" />
              <div className="h-4 w-5/6 animate-pulse rounded bg-slate-800" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-slate-800" />
              <p className="pt-2 font-mono text-xs text-slate-400">
                Loading source code...
              </p>
            </div>
          ) : error ? (
            <div className="flex h-full items-center justify-center p-6 text-center">
              <div className="max-w-sm rounded-lg border border-danger/30 bg-danger/10 p-5 text-sm text-red-200">
                <p className="font-medium">Unable to load submission code</p>
                <p className="mt-1 text-xs text-red-300/80">{error}</p>
              </div>
            </div>
          ) : submission ? (
            <Suspense
              fallback={
                <pre className="h-full overflow-auto p-4 font-mono text-xs text-slate-200">
                  {submission.sourceCode}
                </pre>
              }
            >
              <LazyMonacoEditor
                height="100%"
                language={MONACO_LANGUAGE[submission.language]}
                value={submission.sourceCode}
                theme={MONACO_THEME[preferences.editorTheme]}
                options={{
                  readOnly: true,
                  domReadOnly: true,
                  minimap: { enabled: false },
                  fontSize: preferences.editorFontSize,
                  tabSize: preferences.tabSize,
                  fontFamily:
                    "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  wordWrap: 'off',
                  padding: { top: 12, bottom: 12 },
                }}
              />
            </Suspense>
          ) : null}
        </div>
      </div>
    </div>
  );
}
