import { Check, Copy } from 'lucide-react';
import { useState, type ReactNode } from 'react';

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable.
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label="Copy code snippet"
      className="inline-flex items-center gap-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 transition hover:border-slate-500 hover:text-white"
    >
      {copied ? (
        <>
          <Check className="h-2.5 w-2.5 text-emerald-400" aria-hidden="true" />
          Copied
        </>
      ) : (
        <>
          <Copy className="h-2.5 w-2.5" aria-hidden="true" />
          Copy
        </>
      )}
    </button>
  );
}

function renderInline(text: string): ReactNode[] {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800/90 px-1 py-0.5 font-mono text-[11px] text-sky-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**') && part.length >= 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('*') && part.endsWith('*') && part.length >= 2) {
      return (
        <em key={idx} className="italic text-slate-300">
          {part.slice(1, -1)}
        </em>
      );
    }
    return part;
  });
}

export function AiMessageContent({ content }: { content: string }) {
  const blocks = content.split(/(```[\w+-]*\n[\s\S]*?```)/g);

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, blockIdx) => {
        const fence = block.match(/^```([\w+-]*)\n([\s\S]*?)```$/);
        if (fence) {
          const lang = fence[1] || 'code';
          const code = (fence[2] ?? '').replace(/\n$/, '');
          return (
            <div
              key={blockIdx}
              className="overflow-hidden rounded-md border border-slate-700/80 bg-[#0B0D12]"
            >
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-2.5 py-1">
                <span className="font-mono text-[10px] uppercase text-slate-400">
                  {lang}
                </span>
                <CopyCodeButton code={code} />
              </div>
              <pre className="overflow-x-auto p-2.5 font-mono text-[11px] text-slate-200">
                {code}
              </pre>
            </div>
          );
        }

        const lines = block.split('\n');
        return (
          <div key={blockIdx} className="space-y-1">
            {lines.map((line, lineIdx) => {
              const trimmed = line.trim();
              if (!trimmed) return null;
              if (/^#{1,3}\s+/.test(trimmed)) {
                return (
                  <p key={lineIdx} className="pt-1 font-semibold text-white">
                    {renderInline(trimmed.replace(/^#{1,3}\s+/, ''))}
                  </p>
                );
              }
              if (/^[-*]\s+/.test(trimmed)) {
                return (
                  <p key={lineIdx} className="flex gap-1.5 pl-1">
                    <span className="text-accent">•</span>
                    <span>{renderInline(trimmed.replace(/^[-*]\s+/, ''))}</span>
                  </p>
                );
              }
              return <p key={lineIdx}>{renderInline(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}
