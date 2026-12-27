import type { Language } from '@code-battle-arena/shared';
import { Play, RotateCcw, Send } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { Button } from '../../components/ui/Button';

const LazyMonacoEditor = lazy(() => import('@monaco-editor/react'));

const MONACO_LANGUAGE: Record<Language, string> = {
  PYTHON3: 'python',
  CPP17: 'cpp',
};

export function CodeEditorPanel({
  language,
  onLanguageChange,
  supportedLanguages,
  code,
  onCodeChange,
  onReset,
  onRun,
  onSubmit,
  isRunning,
  isSubmitting,
  disabled,
}: {
  language: Language;
  onLanguageChange: (next: Language) => void;
  supportedLanguages: Language[];
  code: string;
  onCodeChange: (next: string) => void;
  onReset: () => void;
  onRun: () => void;
  onSubmit: () => void;
  isRunning: boolean;
  isSubmitting: boolean;
  disabled: boolean;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      {/* Editor Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-surface px-3 py-2">
        <div className="flex items-center gap-2">
          <label htmlFor="battle-language" className="sr-only">
            Language
          </label>
          <select
            id="battle-language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as Language)}
            className="rounded-md border border-border-strong bg-canvas px-2.5 py-1.5 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {supportedLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang === 'PYTHON3' ? 'Python 3' : 'C++17'}
              </option>
            ))}
          </select>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            title="Reset to starter code"
            aria-label="Reset code"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Reset</span>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onRun}
            isLoading={isRunning}
            disabled={disabled || isSubmitting}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Run
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={onSubmit}
            isLoading={isSubmitting}
            disabled={disabled || isRunning}
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Submit
          </Button>
        </div>
      </div>

      {/* Lazy-loaded Monaco Editor */}
      <div className="min-h-[260px] flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-canvas font-mono text-xs text-slate-400">
              Loading editor...
            </div>
          }
        >
          <LazyMonacoEditor
            height="100%"
            language={MONACO_LANGUAGE[language]}
            value={code}
            theme="vs-dark"
            onChange={(value) => onCodeChange(value ?? '')}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
              lineNumbers: 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: language === 'PYTHON3' ? 4 : 2,
              wordWrap: 'off',
              readOnly: disabled,
            }}
          />
        </Suspense>
      </div>
    </div>
  );
}
