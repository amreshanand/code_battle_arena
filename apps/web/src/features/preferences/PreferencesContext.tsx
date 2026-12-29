import type {
  ThemeMode,
  UpdateUserPreferencesInput,
  UserPreferencesDTO,
} from '@code-battle-arena/shared';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { preferencesApi } from '../../services/preferences';
import { useAuth } from '../auth/AuthContext';
import {
  FALLBACK_PREFERENCES,
  PreferencesContext,
  type PreferencesContextValue,
} from './usePreferences';

const THEME_STORAGE_KEY = 'cba:theme';

function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true;
  const isLight = theme === 'LIGHT' || (theme === 'SYSTEM' && !prefersDark);
  const root = document.documentElement;
  root.classList.toggle('light', isLight);
  root.classList.toggle('dark', !isLight);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

function applyReducedMotion(reduced: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute(
    'data-reduced-motion',
    reduced ? 'true' : 'false',
  );
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user, isLoading: authLoading } = useAuth();
  const [preferences, setPreferences] =
    useState<UserPreferencesDTO>(FALLBACK_PREFERENCES);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const requestSeqRef = useRef(0);
  const userId = user?.id ?? null;

  // Hydrate preferences on auth change; reset cleanly on logout / account switch.
  // Do NOT overwrite the anti-flash theme while AuthContext is still resolving the session.
  useEffect(() => {
    if (authLoading) return;
    const seq = ++requestSeqRef.current;
    if (!userId) {
      setPreferences(FALLBACK_PREFERENCES);
      setError(null);
      setLastSavedAt(null);
      setIsLoading(false);
      applyThemeToDocument(FALLBACK_PREFERENCES.theme);
      applyReducedMotion(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    void preferencesApi
      .get()
      .then((res) => {
        if (requestSeqRef.current !== seq) return;
        setPreferences(res.preferences);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (requestSeqRef.current !== seq) return;
        setError(
          err instanceof Error ? err.message : 'Failed to load preferences',
        );
        setIsLoading(false);
      });
  }, [authLoading, userId]);

  // Apply theme and listen to OS preference changes when SYSTEM is selected.
  useEffect(() => {
    if (authLoading) return;
    applyThemeToDocument(preferences.theme);
    if (
      preferences.theme !== 'SYSTEM' ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return;
    }
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeToDocument('SYSTEM');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [authLoading, preferences.theme]);

  // Apply reduced motion preference globally.
  useEffect(() => {
    applyReducedMotion(preferences.reducedMotion);
  }, [preferences.reducedMotion]);

  const updatePreferences = useCallback(
    async (input: UpdateUserPreferencesInput) => {
      if (!userId) return;
      const seq = ++requestSeqRef.current;
      setIsSaving(true);
      setError(null);
      // Optimistically update UI immediately; server response reconciles.
      setPreferences((prev) => ({ ...prev, ...input }));
      try {
        const res = await preferencesApi.update(input);
        if (requestSeqRef.current !== seq) return;
        setPreferences(res.preferences);
        setLastSavedAt(new Date().toISOString());
      } catch (err: unknown) {
        if (requestSeqRef.current !== seq) return;
        setError(
          err instanceof Error ? err.message : 'Failed to save preferences',
        );
      } finally {
        if (requestSeqRef.current === seq) {
          setIsSaving(false);
        }
      }
    },
    [userId],
  );

  const resetPreferences = useCallback(async () => {
    if (!userId) return;
    const seq = ++requestSeqRef.current;
    setIsSaving(true);
    setError(null);
    try {
      const res = await preferencesApi.reset();
      if (requestSeqRef.current !== seq) return;
      setPreferences(res.preferences);
      setLastSavedAt(new Date().toISOString());
    } catch (err: unknown) {
      if (requestSeqRef.current !== seq) return;
      setError(
        err instanceof Error ? err.message : 'Failed to reset preferences',
      );
    } finally {
      if (requestSeqRef.current === seq) {
        setIsSaving(false);
      }
    }
  }, [userId]);

  const playSound = useCallback(
    (kind: 'success' | 'error') => {
      if (!preferences.soundEnabled || typeof window === 'undefined') return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      try {
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = kind === 'success' ? 'sine' : 'triangle';
        osc.frequency.value = kind === 'success' ? 660 : 240;
        gain.gain.value = 0.05;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.14);
      } catch {
        // Ignore browser autoplay restrictions.
      }
    },
    [preferences.soundEnabled],
  );

  const value = useMemo<PreferencesContextValue>(
    () => ({
      preferences,
      isLoading,
      isSaving,
      error,
      lastSavedAt,
      updatePreferences,
      resetPreferences,
      playSound,
    }),
    [
      preferences,
      isLoading,
      isSaving,
      error,
      lastSavedAt,
      updatePreferences,
      resetPreferences,
      playSound,
    ],
  );

  return (
    <PreferencesContext.Provider value={value}>
      {children}
    </PreferencesContext.Provider>
  );
}
