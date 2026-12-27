import { useEffect, useState } from 'react';

export function formatMsAsMMSS(msRemaining: number): string {
  if (msRemaining <= 0) return '00:00';
  const totalSeconds = Math.ceil(msRemaining / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Server-authoritative countdown hook.
 * Computes remaining time from server-issued target ISO timestamp + clock offset
 * so browser refreshes never reset or drift the timer.
 */
export function useServerTimer(
  targetIso: string | null,
  serverOffsetMs: number,
): number {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!targetIso) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(interval);
  }, [targetIso]);

  if (!targetIso) return 0;
  const targetMs = new Date(targetIso).getTime();
  if (Number.isNaN(targetMs)) return 0;
  return Math.max(0, targetMs - (nowMs + serverOffsetMs));
}
