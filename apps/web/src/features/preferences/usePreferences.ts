import {
  DEFAULT_USER_PREFERENCES,
  type UpdateUserPreferencesInput,
  type UserPreferencesDTO,
} from '@code-battle-arena/shared';
import { createContext, useContext } from 'react';

export const FALLBACK_PREFERENCES: UserPreferencesDTO = {
  ...DEFAULT_USER_PREFERENCES,
  updatedAt: null,
};

export interface PreferencesContextValue {
  preferences: UserPreferencesDTO;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  lastSavedAt: string | null;
  updatePreferences: (input: UpdateUserPreferencesInput) => Promise<void>;
  resetPreferences: () => Promise<void>;
  playSound: (kind: 'success' | 'error') => void;
}

export const PreferencesContext =
  createContext<PreferencesContextValue | null>(null);

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    return {
      preferences: FALLBACK_PREFERENCES,
      isLoading: false,
      isSaving: false,
      error: null,
      lastSavedAt: null,
      updatePreferences: async () => undefined,
      resetPreferences: async () => undefined,
      playSound: () => undefined,
    };
  }
  return ctx;
}
