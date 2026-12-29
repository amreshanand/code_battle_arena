import { Bot, Send, Sparkles, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import { usePreferences } from '../../features/preferences/usePreferences';
import { aiApi } from '../../services/ai';
import { ApiClientError } from '../../services/api';
import { Button } from '../ui/Button';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  'Give me a hint',
  'Explain time complexity',
  'How do I debug WA?',
];

export function AiTutorWidget() {
  const { user } = useAuth();
  const { preferences } = usePreferences();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content:
        'Hi! I am the Code Battle Arena AI Tutor. Ask me for hints, complexity analysis, or debugging tips while practicing.',
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [provider, setProvider] = useState<'gemini' | 'mock' | null>(null);
  const [error, setError] = useState<string | null>(null);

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

    const history = messages.slice(-6);
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setInput('');
    setLoading(true);
    setError(null);

    try {
      const res = await aiApi.askTutor({
        message: trimmed,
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
          className="flex h-[460px] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-xl border border-border-strong bg-surface shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 text-accent" aria-hidden="true" />
              <span className="text-sm font-semibold text-white">AI Tutor</span>
              {provider && (
                <span className="rounded border border-slate-700 bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                  {provider}
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label="Close AI Tutor"
              onClick={() => setOpen(false)}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3 text-xs">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-3 py-2 whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'ml-8 bg-accent/20 text-white'
                    : 'mr-6 border border-slate-800 bg-canvas text-slate-200'
                }`}
              >
                {m.content}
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
          </div>

          <div className="flex flex-wrap gap-1.5 border-t border-border-subtle px-3 py-2">
            {QUICK_PROMPTS.map((q) => (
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
              placeholder="Ask for a hint..."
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
