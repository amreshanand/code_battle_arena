import { z } from 'zod';
import { LANGUAGES } from '../enums.js';

export const THEME_MODES = ['DARK', 'LIGHT', 'SYSTEM'] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export const EDITOR_THEMES = ['VS_DARK', 'HC_BLACK', 'VS_LIGHT'] as const;
export type EditorTheme = (typeof EDITOR_THEMES)[number];

export const DEFAULT_USER_PREFERENCES = {
  theme: 'DARK' as ThemeMode,
  editorTheme: 'VS_DARK' as EditorTheme,
  editorFontSize: 14,
  tabSize: 4 as 2 | 4,
  preferredLanguage: 'PYTHON3' as (typeof LANGUAGES)[number],
  reducedMotion: false,
  soundEnabled: false,
  profilePublic: true,
};

export const updateUserPreferencesSchema = z
  .object({
    theme: z.enum(THEME_MODES).optional(),
    editorTheme: z.enum(EDITOR_THEMES).optional(),
    editorFontSize: z.number().int().min(12).max(20).optional(),
    tabSize: z.union([z.literal(2), z.literal(4)]).optional(),
    preferredLanguage: z.enum(LANGUAGES).optional(),
    reducedMotion: z.boolean().optional(),
    soundEnabled: z.boolean().optional(),
    profilePublic: z.boolean().optional(),
  })
  .strict()
  .refine((obj) => Object.keys(obj).length > 0, {
    message: 'At least one preference field must be provided',
  });

export type UpdateUserPreferencesInput = z.infer<
  typeof updateUserPreferencesSchema
>;

export const publicProfileUsernameParamSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(24)
    .regex(/^[a-zA-Z0-9_]+$/),
});

export interface UserPreferencesDTO {
  theme: ThemeMode;
  editorTheme: EditorTheme;
  editorFontSize: number;
  tabSize: 2 | 4;
  preferredLanguage: (typeof LANGUAGES)[number];
  reducedMotion: boolean;
  soundEnabled: boolean;
  profilePublic: boolean;
  updatedAt: string | null;
}

export interface UserPreferencesResponse {
  preferences: UserPreferencesDTO;
}

export interface PublicProfileDTO {
  username: string;
  createdAt: string;
  stats: {
    finishedMatches: number;
    wins: number;
    losses: number;
    draws: number;
    winRate: number;
    acceptedSubmissions: number;
  };
}

export interface PublicProfileResponse {
  profile: PublicProfileDTO;
}
