import type { Difficulty, ProblemSummaryDTO } from '@code-battle-arena/shared';
import { useQuery } from '@tanstack/react-query';
import {
  Check,
  Clock,
  Code2,
  Copy,
  HardDrive,
  Search,
  Swords,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { battleApi } from '../services/battle';

type DifficultyFilter = 'ALL' | Difficulty;

const DIFFICULTY_STYLES: Record<Difficulty, string> = {
  EASY: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400',
  MEDIUM: 'border-amber-500/30 bg-amber-500/10 text-amber-400',
  HARD: 'border-rose-500/30 bg-rose-500/10 text-rose-400',
};

const LANGUAGE_LABELS: Record<string, string> = {
  PYTHON3: 'Python 3',
  CPP17: 'C++17',
};

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label}
      className="inline-flex items-center gap-1 rounded border border-slate-700 px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-slate-500 hover:text-white"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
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

export function ProblemsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyFilter>('ALL');
  const [previewLang, setPreviewLang] = useState<'PYTHON3' | 'CPP17'>(
    'PYTHON3',
  );

  const urlSlug = searchParams.get('slug')?.trim() || null;

  const problemsQuery = useQuery({
    queryKey: ['problems', 'list'],
    queryFn: () => battleApi.listProblems(),
  });

  const allProblems = useMemo(
    () => problemsQuery.data?.problems ?? [],
    [problemsQuery.data?.problems],
  );

  const invalidSlug =
    Boolean(urlSlug) &&
    problemsQuery.isSuccess &&
    !allProblems.some((p) => p.slug === urlSlug);

  const filtered = useMemo<ProblemSummaryDTO[]>(() => {
    const term = search.trim().toLowerCase();
    return allProblems.filter((item) => {
      if (difficulty !== 'ALL' && item.difficulty !== difficulty) return false;
      if (!term) return true;
      return (
        item.title.toLowerCase().includes(term) ||
        item.slug.toLowerCase().includes(term)
      );
    });
  }, [allProblems, search, difficulty]);

  const activeSlug = useMemo(() => {
    if (urlSlug && filtered.some((p) => p.slug === urlSlug)) {
      return urlSlug;
    }
    return filtered[0]?.slug ?? null;
  }, [filtered, urlSlug]);

  const handleSelectProblem = (slug: string) => {
    if (slug === urlSlug) return;
    const next = new URLSearchParams(searchParams);
    next.set('slug', slug);
    setSearchParams(next);
  };

  const handleClearInvalidSlug = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('slug');
    setSearchParams(next, { replace: true });
  };

  const detailQuery = useQuery({
    queryKey: ['problems', 'detail', activeSlug],
    queryFn: () => battleApi.getProblemBySlug(activeSlug as string),
    enabled: Boolean(activeSlug),
  });

  const detail = detailQuery.data?.problem ?? null;

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-accent">
              Practice Hub
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Problem Explorer
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Browse available problems, inspect public examples, and launch a
              1v1 room to compete.
            </p>
          </div>
          <Link to="/rooms/create">
            <Button variant="primary" size="sm">
              <Swords className="h-4 w-4" aria-hidden="true" />
              Create 1v1 Battle
            </Button>
          </Link>
        </div>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search problems by title..."
              aria-label="Search problems"
              className="w-full rounded-md border border-slate-700 bg-slate-900/70 py-2 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent focus:outline-none"
            />
          </div>
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter by difficulty"
          >
            {(['ALL', 'EASY', 'MEDIUM', 'HARD'] as const).map((level) => {
              const active = difficulty === level;
              return (
                <button
                  key={level}
                  type="button"
                  onClick={() => setDifficulty(level)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? 'border-accent bg-accent/15 text-white'
                      : 'border-slate-800 bg-slate-900/50 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  {level === 'ALL'
                    ? 'All'
                    : level.charAt(0) + level.slice(1).toLowerCase()}
                </button>
              );
            })}
          </div>
        </div>

        {invalidSlug && (
          <div
            role="status"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
          >
            <span>
              Problem <span className="font-mono">{urlSlug}</span> was not
              found. Showing the first available problem instead.
            </span>
            <button
              type="button"
              onClick={handleClearInvalidSlug}
              className="font-medium text-amber-100 underline hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {problemsQuery.isLoading ? (
          <div className="mt-6 grid gap-4 lg:grid-cols-[340px_1fr]">
            <div className="space-y-2">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-20 animate-pulse rounded-lg border border-slate-800 bg-slate-900/50"
                />
              ))}
            </div>
            <div className="h-80 animate-pulse rounded-lg border border-slate-800 bg-slate-900/50" />
          </div>
        ) : problemsQuery.isError ? (
          <div className="mt-6 rounded-lg border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-200">
            <p className="font-medium">Unable to load problems right now.</p>
            <p className="mt-1 text-rose-300/80">
              {problemsQuery.error instanceof Error
                ? problemsQuery.error.message
                : 'Please try again.'}
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => void problemsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="mt-6 rounded-lg border border-slate-800 bg-slate-900/40 p-10 text-center">
            <p className="text-sm font-medium text-slate-200">
              No problems match your current filters.
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Try clearing your search or switching difficulty.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-4"
              onClick={() => {
                setSearch('');
                setDifficulty('ALL');
              }}
            >
              Reset filters
            </Button>
          </div>
        ) : (
          <div className="mt-6 grid gap-5 lg:grid-cols-[340px_1fr]">
            <section aria-label="Problem list" className="space-y-2">
              {filtered.map((problem) => {
                const isSelected = problem.slug === activeSlug;
                return (
                  <button
                    key={problem.id}
                    type="button"
                    onClick={() => handleSelectProblem(problem.slug)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full rounded-lg border p-3.5 text-left transition ${
                      isSelected
                        ? 'border-accent bg-accent/10'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="text-sm font-medium text-slate-100">
                        {problem.title}
                      </h2>
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-medium ${DIFFICULTY_STYLES[problem.difficulty]}`}
                      >
                        {problem.difficulty}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {problem.timeLimitMs} ms
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <HardDrive className="h-3 w-3" aria-hidden="true" />
                        {problem.memoryLimitMb} MB
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Code2 className="h-3 w-3" aria-hidden="true" />
                        {problem.supportedLanguages
                          .map((l) => LANGUAGE_LABELS[l] ?? l)
                          .join(' · ')}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>

            <section
              aria-label="Problem details"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5 sm:p-6"
            >
              {detailQuery.isLoading ? (
                <div className="space-y-3">
                  <div className="h-7 w-1/2 animate-pulse rounded bg-slate-800" />
                  <div className="h-24 animate-pulse rounded bg-slate-800/70" />
                  <div className="h-32 animate-pulse rounded bg-slate-800/70" />
                </div>
              ) : detailQuery.isError ? (
                <div className="rounded border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200">
                  Failed to load problem details.
                  <Button
                    variant="secondary"
                    size="sm"
                    className="ml-3"
                    onClick={() => void detailQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : detail ? (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                    <div>
                      <h2 className="text-xl font-semibold text-white">
                        {detail.title}
                      </h2>
                      <p className="mt-1 font-mono text-xs text-slate-400">
                        {detail.slug}
                      </p>
                    </div>
                    <span
                      className={`rounded border px-2 py-0.5 text-xs font-medium ${DIFFICULTY_STYLES[detail.difficulty]}`}
                    >
                      {detail.difficulty}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Statement
                    </h3>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                      {detail.statement}
                    </p>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Input Format
                      </h3>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">
                        {detail.inputFormat}
                      </p>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Output Format
                      </h3>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">
                        {detail.outputFormat}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Constraints
                    </h3>
                    <pre className="mt-1.5 overflow-x-auto rounded-md border border-slate-800 bg-canvas p-3 font-mono text-xs text-slate-300">
                      {detail.constraints}
                    </pre>
                  </div>

                  {detail.examples.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Public Examples
                      </h3>
                      {detail.examples.map((ex, idx) => (
                        <div
                          key={idx}
                          className="rounded-md border border-slate-800 bg-canvas p-3.5"
                        >
                          <div className="grid gap-3 sm:grid-cols-2">
                            <div>
                              <div className="mb-1 flex items-center justify-between">
                                <span className="text-[11px] font-medium text-slate-400">
                                  Example {idx + 1} Input
                                </span>
                                <CopyButton
                                  text={ex.input}
                                  label={`Copy example ${idx + 1} input`}
                                />
                              </div>
                              <pre className="overflow-x-auto rounded border border-slate-800/80 bg-slate-900/60 p-2 font-mono text-xs text-slate-200">
                                {ex.input}
                              </pre>
                            </div>
                            <div>
                              <div className="mb-1 flex items-center justify-between">
                                <span className="text-[11px] font-medium text-slate-400">
                                  Example {idx + 1} Output
                                </span>
                                <CopyButton
                                  text={ex.output}
                                  label={`Copy example ${idx + 1} output`}
                                />
                              </div>
                              <pre className="overflow-x-auto rounded border border-slate-800/80 bg-slate-900/60 p-2 font-mono text-xs text-emerald-300">
                                {ex.output}
                              </pre>
                            </div>
                          </div>
                          {ex.explanation && (
                            <p className="mt-2 text-xs text-slate-400">
                              {ex.explanation}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <div className="mb-2 flex items-center justify-between">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Starter Code Preview
                      </h3>
                      <div className="flex gap-1">
                        {(['PYTHON3', 'CPP17'] as const).map((lang) => (
                          <button
                            key={lang}
                            type="button"
                            onClick={() => setPreviewLang(lang)}
                            className={`rounded border px-2 py-0.5 text-[11px] font-medium transition ${
                              previewLang === lang
                                ? 'border-accent bg-accent/15 text-white'
                                : 'border-slate-700 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {LANGUAGE_LABELS[lang]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <pre className="max-h-56 overflow-auto rounded-md border border-slate-800 bg-canvas p-3 font-mono text-xs text-slate-200">
                      {detail.starterCode[previewLang] || '// No starter code'}
                    </pre>
                  </div>
                </div>
              ) : null}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
