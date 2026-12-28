export const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const USER_ROLES = ['USER', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const LANGUAGES = ['PYTHON3', 'CPP17'] as const;
export type Language = (typeof LANGUAGES)[number];

export const MATCH_STATUSES = [
  'WAITING',
  'COUNTDOWN',
  'LIVE',
  'FINISHED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const END_REASONS = [
  'ACCEPTED_SOLUTION',
  'TIMEOUT_PROGRESS',
  'TIMEOUT_DRAW',
  'DISCONNECT_FORFEIT',
  'ROOM_EXPIRED',
  'CANCELLED',
] as const;
export type EndReason = (typeof END_REASONS)[number];

export const CONNECTION_STATUSES = ['CONNECTED', 'DISCONNECTED'] as const;
export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number];

export const VERDICTS = [
  'QUEUED',
  'JUDGING',
  'ACCEPTED',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED',
  'COMPILATION_ERROR',
  'RUNTIME_ERROR',
  'JUDGE_ERROR',
] as const;
export type Verdict = (typeof VERDICTS)[number];
