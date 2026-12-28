import type { EditorTheme, Language } from '@code-battle-arena/shared';
import { Minus, Play, Plus, RotateCcw, Send } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { usePreferences } from '../preferences/usePreferences';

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
  const { preferences, updatePreferences } = usePreferences();
  const [fontSize, setFontSize] = useState<number>(preferences.editorFontSize);

  useEffect(() => {
    setFontSize(preferences.editorFontSize);
  }, [preferences.editorFontSize]);

  const changeFontSize = (delta: number) => {
    const next = Math.min(20, Math.max(12, fontSize + delta));
    setFontSize(next);
    void updatePreferences({ editorFontSize: next });
  };

  // Keyboard shortcuts: Cmd/Ctrl+Enter -> Run, Cmd/Ctrl+Shift+Enter -> Submit
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (e.shiftKey) {
          if (!isSubmitting && !isRunning) onSubmit();
        } else {
          if (!isRunning && !isSubmitting) onRun();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, isRunning, isSubmitting, onRun, onSubmit]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0B0D12]">
      {/* Minimal IDE Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-[#11141C] px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <label htmlFor="battle-language" className="sr-only">
            Language
          </label>
          <select
            id="battle-language"
            value={language}
            onChange={(e) => onLanguageChange(e.target.value as Language)}
            className="rounded border border-border-strong bg-[#0B0D12] px-2.5 py-1 font-mono text-xs text-slate-100 focus:border-accent focus:outline-none"
          >
            {supportedLanguages.map((lang) => (
              <option key={lang} value={lang}>
                {lang === 'PYTHON3' ? 'Python 3' : 'C++17'}
              </option>
            ))}
          </select>

          <div
            className="hidden items-center rounded border border-border-subtle bg-[#0B0D12] sm:inline-flex"
            aria-label="Editor font size"
          >
            <button
              type="button"
              onClick={() => changeFontSize(-1)}
              aria-label="Decrease font size"
              className="px-1.5 py-1 text-slate-400 hover:text-white"
            >
              <Minus className="h-3 w-3" aria-hidden="true" />
            </button>
            <span className="px-1 font-mono text-[11px] text-slate-300">
              {fontSize}
            </span>
            <button
              type="button"
              onClick={() => changeFontSize(1)}
              aria-label="Increase font size"
              className="px-1.5 py-1 text-slate-400 hover:text-white"
            >
              <Plus className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onReset}
            title="Reset to starter code"
            aria-label="Reset code"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Reset</span>
          </Button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden font-mono text-[10px] text-slate-500 xl:inline">
            ⌘↵ Run · ⌘⇧↵ Submit
          </span>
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
      <div className="min-h-[260px] flex-1 overflow-hidden bg-[#1E1E1E]">
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center bg-[#0B0D12] font-mono text-xs text-slate-400">
              Loading editor...
            </div>
          }
        >
          <LazyMonacoEditor
            height="100%"
            language={MONACO_LANGUAGE[language]}
            value={code}
            theme={MONACO_THEME[preferences.editorTheme]}
            onChange={(value) => onCodeChange(value ?? '')}
            options={{
              minimap: { enabled: false },
              fontSize,
              fontFamily:
                "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
              fontLigatures: true,
              lineNumbers: 'on',
              lineNumbersMinChars: 3,
              padding: { top: 12, bottom: 12 },
              renderLineHighlight: 'line',
              smoothScrolling: !preferences.reducedMotion,
              cursorSmoothCaretAnimation: preferences.reducedMotion
                ? 'off'
                : 'on',
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: preferences.tabSize,
              wordWrap: 'off',
              readOnly: disabled,
            }}
          />
        </Suspense>
      </div>
    </div>
  );
}
