import type {
  AiGeneratedProblemDraft,
  Difficulty,
} from '@code-battle-arena/shared';
import { CheckCircle2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { adminApi } from '../../services/admin';
import { aiApi } from '../../services/ai';
import { ApiClientError } from '../../services/api';
import { Button } from '../ui/Button';

export function AdminAiGenerator({
  onProblemCreated,
}: {
  onProblemCreated: () => void;
}) {
  const [topic, setTopic] = useState('Sliding Window');
  const [difficulty, setDifficulty] = useState<Difficulty>('MEDIUM');
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<AiGeneratedProblemDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    setError(null);
    setNotice(null);
    try {
      const res = await aiApi.generateProblem({ topic, difficulty });
      setDraft(res.draft);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to generate problem draft.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const { problem } = await adminApi.createProblem({
        title: draft.title,
        slug: draft.slug,
        difficulty: draft.difficulty,
        statement: draft.statement,
        inputFormat: draft.inputFormat,
        outputFormat: draft.outputFormat,
        constraints: draft.constraints,
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        supportedLanguages: ['PYTHON3', 'CPP17'],
        starterCode: draft.starterCode,
        examples: draft.examples,
      });

      if (draft.testCases.length > 0) {
        await adminApi.bulkImportTestCases(problem.id, {
          testCases: draft.testCases,
        });
      }

      setNotice(
        `Saved "${problem.title}" with ${draft.testCases.length} test cases.`,
      );
      setDraft(null);
      onProblemCreated();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save generated problem.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          <span className="font-semibold text-white">
            AI Problem Generator
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            aria-label="Problem topic"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic (e.g. Two Pointers)"
            className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
          />
          <select
            aria-label="Problem difficulty"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-white"
          >
            <option value="EASY">EASY</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HARD">HARD</option>
          </select>
          <Button
            type="button"
            size="sm"
            isLoading={generating}
            disabled={topic.trim().length < 2}
            onClick={() => void handleGenerate()}
          >
            Generate with AI
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-red-400">
          {error}
        </p>
      )}
      {notice && (
        <p
          role="status"
          className="mt-2 flex items-center gap-1.5 text-emerald-400"
        >
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {notice}
        </p>
      )}

      {draft && (
        <div className="mt-3 space-y-2 rounded border border-slate-800 bg-slate-950/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-semibold text-white">
                {draft.title}{' '}
                <span className="font-mono text-[10px] text-slate-400">
                  ({draft.slug})
                </span>
              </p>
              <p className="font-mono text-[10px] text-slate-400">
                {draft.difficulty} · {draft.examples.length} examples ·{' '}
                {draft.testCases.length} test cases · provider: {draft.provider}
              </p>
            </div>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                isLoading={saving}
                onClick={() => void handleSaveDraft()}
              >
                Save to Problem Bank
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDraft(null)}
              >
                Discard
              </Button>
            </div>
          </div>
          <p className="whitespace-pre-wrap text-slate-300">
            {draft.statement}
          </p>
        </div>
      )}
    </div>
  );
}
