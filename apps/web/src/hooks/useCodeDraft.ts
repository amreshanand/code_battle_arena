import type { Language } from '@code-battle-arena/shared';
import { useCallback, useEffect, useRef, useState } from 'react';

function draftStorageKey(
  userId: string,
  matchId: string,
  language: Language,
): string {
  return `cba:draft:${userId}:${matchId}:${language}`;
}

function readStoredDraft(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredDraft(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota/privacy mode failures.
  }
}

export function useCodeDraft(params: {
  userId: string | undefined;
  matchId: string | undefined;
  language: Language;
  starterCode: string;
}) {
  const { userId, matchId, language, starterCode } = params;
  const saveTimerRef = useRef<number | null>(null);

  const storageKey =
    userId && matchId ? draftStorageKey(userId, matchId, language) : null;

  const [code, setCodeState] = useState<string>(() => {
    if (storageKey) {
      const saved = readStoredDraft(storageKey);
      if (saved !== null) return saved;
    }
    return starterCode;
  });

  // Load draft (or starter code) whenever key or starterCode arrives/changes.
  useEffect(() => {
    if (storageKey) {
      const saved = readStoredDraft(storageKey);
      if (saved !== null) {
        setCodeState(saved);
        return;
      }
    }
    setCodeState(starterCode);
  }, [storageKey, starterCode]);

  // Debounced persistence to localStorage.
  const setCode = useCallback(
    (next: string) => {
      setCodeState(next);
      if (!storageKey) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        writeStoredDraft(storageKey, next);
        saveTimerRef.current = null;
      }, 250);
    },
    [storageKey],
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const resetToStarter = useCallback(() => {
    setCodeState(starterCode);
    if (storageKey) {
      writeStoredDraft(storageKey, starterCode);
    }
  }, [storageKey, starterCode]);

  return { code, setCode, resetToStarter };
}
