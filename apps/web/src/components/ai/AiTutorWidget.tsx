import type { AiTutorMode } from '@code-battle-arena/shared';
import {
  Bot,
  Check,
  Copy,
  Maximize2,
  Minimize2,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { usePreferences } from '../../features/preferences/usePreferences';
import { aiApi } from '../../services/ai';
import { ApiClientError } from '../../services/api';
import { Button } from '../ui/Button';
import { AiMessageContent } from './AiMessageContent';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const WELCOME_MSG: ChatMsg = {
  role: 'assistant',
  content:
    'Hi! I am your **Code Battle Arena AI Tutor**. Pick a mode above (`Hint`, `Coach`, `Debug`, or `Explain`) and ask anything while practicing.',
};

const MODE_OPTIONS: Array<{ id: AiTutorMode; label: string }> = [
  { id: 'hint', label: 'Hint' },
  { id: 'coach', label: 'Coach' },
  { id: 'debug', label: 'Debug' },
  { id: 'explain', label: 'Explain' },
];

const MODE_PROMPTS: Record<AiTutorMode, string[]> = {
  hint: ['Give me a hint', 'What data structure fits?', 'Next step only'],
  coach: [
    'Review my recent stats',
    'Build a 7-day practice plan',
    'What should I solve next?',
  ],
  debug: [
    'Common WA edge cases',
    'Why am I getting TLE?',
    'C++ overflow checklist',
  ],
  explain: [
    'Explain sliding window',
    'Explain time complexity',
    'BFS vs DFS when to use',
  ],
};

function getStorageKey(userId: string) {
  return `cba_ai_tutor_history_${userId}`;
}

export function AiTutorWidget() {
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<AiTutorMode>('hint');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([WELCOME_MSG]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<'gemini' | 'mock' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!user?.id) return;
    try {
      const saved = window.sessionStorage.getItem(getStorageKey(user.id));
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMsg[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed.slice(-20));
        }
      }
    } catch {
      // Ignore storage errors.
    }
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id || messages.length <= 1) return;
    try {
      window.sessionStorage.setItem(
        getStorageKey(user.id),
        JSON.stringify(messages.slice(-20)),
      );
    } catch {
      // Ignore storage quota errors.
    }
  }, [messages, user?.id]);

  useEffect(() => {
    if (open) {
      endRef.current?.scrollIntoView?.({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  // Competitive integrity: never render the AI Tutor inside a LIVE battle workspace.
  const isBattleRoute = location.pathname.startsWith('/battle/');
  if (!user || isBattleRoute) {
    return null;
  }

  const problemSlug =
    location.pathname === '/problems'
      ? searchParams.get('slug') || undefined
      : undefined;

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const history = messages.slice(-8);
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await aiApi.askTutor({
        message: trimmed,
        mode,
        problemSlug,
        language: preferences.preferredLanguage,
        history,
      });
      setProvider(res.provider);
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach AI Tutor right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleClear = () => {
    setMessages([WELCOME_MSG]);
    setError(null);
    if (user?.id) {
      try {
        window.sessionStorage.removeItem(getStorageKey(user.id));
      } catch {
        // Ignore storage errors.
      }
    }
  };

  const handleCopyMsg = async (content: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedIdx(idx);
      window.setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Clipboard unavailable.
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  return (
    <div className="fixed bottom-4 right-4 z-40">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open AI Tutor"
          className="inline-flex items-center gap-2 rounded-full border border-accent/40 bg-surface px-4 py-2.5 text-xs font-semibold text-white shadow-lg transition hover:border-accent hover:bg-surface-elevated"
        >
          <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
          AI Tutor
        </button>
      ) : (
        <div
          role="dialog"
          aria-label="Code Battle Arena AI Tutor"
          className={`flex flex-col overflow-hidden rounded-xl border border-border-strong bg-surface shadow-2xl transition-all ${
            expanded
              ? 'h-[80vh] w-[calc(100vw-2rem)] max-w-2xl'
              : 'h-[500px] w-[calc(100vw-2rem)] max-w-sm'
          }`}
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="text-sm font-semibold text-white">AI Tutor</span>
              {provider && (
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] uppercase text-emerald-400">
                  {provider}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="Clear chat"
                onClick={handleClear}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label={expanded ? 'Compact AI Tutor' : 'Expand AI Tutor'}
                onClick={() => setExpanded((v) => !v)}
                className="hidden rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white sm:inline-flex"
              >
                {expanded ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                aria-label="Close AI Tutor"
                onClick={() => setOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className="flex gap-1 border-b border-border-subtle bg-canvas/50 px-3 py-2"
            role="tablist"
            aria-label="AI Tutor mode"
          >
            {MODE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={mode === opt.id}
                onClick={() => setMode(opt.id)}
                className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  mode === opt.id
                    ? 'bg-accent text-white'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`group rounded-lg px-3 py-2 ${
                  m.role === 'user'
                    ? 'ml-8 bg-accent/20 text-white'
                    : 'mr-4 border border-slate-800 bg-canvas text-slate-200'
                }`}
              >
                {m.role === 'assistant' ? (
                  <>
                    <AiMessageContent content={m.content} />
                    {idx > 0 && (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void handleCopyMsg(m.content, idx)}
                          className="inline-flex items-center gap-1 text-[10px] text-slate-500 transition hover:text-slate-300"
                        >
                          {copiedIdx === idx ? (
                            <>
                              <Check className="h-2.5 w-2.5 text-emerald-400" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-2.5 w-2.5" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <p className="whitespace-pre-wrap">{m.content}</p>
                )}
              </div>
            ))}
            {loading && (
              <div className="mr-6 rounded-lg border border-slate-800 bg-canvas px-3 py-2 text-slate-400">
                Thinking...
              </div>
            )}
            {error && (
              <p
                role="alert"
                className="rounded border border-danger/40 bg-danger/10 px-2.5 py-1.5 text-red-300"
              >
                {error}
              </p>
            )}
            <div ref={endRef} />
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-border-subtle px-3 py-2">
            {MODE_PROMPTS[mode].map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => void sendMessage(q)}
                className="rounded-full border border-slate-700 px-2.5 py-1 text-[10px] text-slate-300 transition hover:border-accent hover:text-white disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-border-subtle p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask in ${mode} mode...`}
              className="flex-1 rounded-md border border-slate-700 bg-canvas px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-accent focus:outline-none"
            />
            <Button
              type="submit"
              size="sm"
              disabled={!input.trim() || loading}
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </form>
        </div>
      )}
    </div>
  );
}
