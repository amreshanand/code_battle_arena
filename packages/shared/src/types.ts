import type { Difficulty, Language, MatchStatus, Verdict } from './enums.js';

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
  meta?: PaginationMeta;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiFailure {
  ok: false;
  error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface AuthUserDTO {
  id: string;
  username: string;
  email: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSessionResponse {
  user: AuthUserDTO;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  database: 'connected' | 'disconnected';
  judgeProvider: 'mock' | 'judge0';
  timestamp: string;
}

export interface ProblemExampleDTO {
  input: string;
  output: string;
  explanation?: string;
}

export interface PublicTestCaseDTO {
  orderIndex: number;
  input: string;
  expectedOutput: string;
}

export interface ProblemSummaryDTO {
  id: string;
  slug: string;
  title: string;
  difficulty: Difficulty;
  timeLimitMs: number;
  memoryLimitMb: number;
  supportedLanguages: Language[];
}

export interface PublicProblemDTO extends ProblemSummaryDTO {
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  starterCode: Record<Language, string>;
  examples: ProblemExampleDTO[];
  sampleTestCases: PublicTestCaseDTO[];
}

export interface ProblemsListResponse {
  problems: ProblemSummaryDTO[];
}

export interface ProblemDetailResponse {
  problem: PublicProblemDTO;
}

export interface RunCaseResultDTO {
  orderIndex: number;
  passed: boolean;
  verdict: Verdict;
  stdout: string | null;
  expectedOutput: string;
  stderr: string | null;
  executionTime: number | null;
  memoryUsed: number | null;
}

export interface RunCodeResponse {
  verdict: Verdict;
  passed: number;
  total: number;
  cases: RunCaseResultDTO[];
  executionTime: number | null;
  memoryUsed: number | null;
  errorMessage: string | null;
}

export interface SubmissionSummaryDTO {
  id: string;
  matchId: string;
  userId: string;
  language: Language;
  verdict: Verdict;
  passed: number;
  total: number;
  sequenceNumber: number;
  receivedAt: string;
  judgedAt: string | null;
  executionTime: number | null;
  memoryUsed: number | null;
  errorMessage: string | null;
  isEligible: boolean;
}

export interface SubmitCodeResponse {
  submission: SubmissionSummaryDTO;
  deduplicated: boolean;
}

export interface MatchSubmissionsResponse {
  submissions: SubmissionSummaryDTO[];
}

export type PlayerMatchOutcome = 'WIN' | 'LOSS' | 'DRAW';

export interface MatchResultPlayerDTO {
  userId: string;
  username: string;
  role: 'HOST' | 'GUEST';
  outcome: PlayerMatchOutcome;
  bestPassed: number;
  bestTotal: number;
  totalSubmissions: number;
  acceptedSubmissions: number;
  bestAcceptedSubmission: SubmissionSummaryDTO | null;
}

export interface MatchResultsDTO {
  id: string;
  roomCode: string;
  status: 'FINISHED';
  endReason: string | null;
  winnerId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  problem: ProblemSummaryDTO | null;
  players: MatchResultPlayerDTO[];
  mySubmissions: SubmissionSummaryDTO[];
}

export interface MatchResultsResponse {
  result: MatchResultsDTO;
}

export interface UserStatsDTO {
  totalMatches: number;
  finishedMatches: number;
  activeMatches: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  totalSubmissions: number;
  acceptedSubmissions: number;
}

export interface UserStatsResponse {
  stats: UserStatsDTO;
}

export interface MatchHistoryItemDTO {
  id: string;
  roomCode: string;
  status: MatchStatus;
  endReason: string | null;
  outcome: PlayerMatchOutcome | null;
  problem: {
    id: string;
    slug: string;
    title: string;
    difficulty: Difficulty;
  } | null;
  opponent: {
    userId: string;
    username: string;
  } | null;
  myBestPassed: number;
  myBestTotal: number;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  createdAt: string;
}

export interface MatchHistoryResponse {
  matches: MatchHistoryItemDTO[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
