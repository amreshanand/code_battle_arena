import type { Difficulty, Language, MatchStatus, UserRole, Verdict } from './enums.js';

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
  role?: UserRole;
  isSuspended?: boolean;
  emailVerifiedAt?: string | null;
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

export interface MatchTimelineEntryDTO {
  id: string;
  userId: string;
  username: string;
  language: Language;
  verdict: Verdict;
  passed: number;
  total: number;
  sequenceNumber: number;
  executionTimeMs: number | null;
  memoryKb: number | null;
  receivedAt: string;
  isMine: boolean;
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
  timeline?: MatchTimelineEntryDTO[];
}

export interface MatchResultsResponse {
  result: MatchResultsDTO;
}

export interface SubmissionCodeDTO {
  submissionId: string;
  language: Language;
  sourceCode: string;
  verdict: Verdict;
  executionTimeMs: number | null;
  memoryKb: number | null;
  createdAt: string;
}

export interface SubmissionCodeResponse {
  submission: SubmissionCodeDTO;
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

export interface AdminOverviewDTO {
  users: {
    total: number;
    admins: number;
    suspended: number;
    verified?: number;
    unverified?: number;
  };
  sessions?: {
    active: number;
  };
  problems: {
    total: number;
    testCases: number;
    hiddenTestCases: number;
  };
  matches: {
    total: number;
    waiting: number;
    countdown: number;
    live: number;
    finished: number;
    cancelled: number;
    expired: number;
  };
  submissions: {
    total: number;
    accepted: number;
  };
  runtime?: {
    nodeEnv: string;
    database: 'connected' | 'disconnected';
    judgeProvider: 'mock' | 'judge0';
    emailProvider: string;
    matchDurationMinutes: number;
    countdownSeconds: number;
    disconnectGraceSeconds: number;
    rateLimitAuthMax: number;
    rateLimitJudgeMax: number;
  };
}

export interface AdminUserDTO {
  id: string;
  username: string;
  email: string;
  role: UserRole;
  isSuspended: boolean;
  emailVerifiedAt?: string | null;
  activeSessionCount?: number;
  createdAt: string;
  matchCount: number;
  submissionCount: number;
}

export interface AdminUserDetailDTO extends AdminUserDTO {
  updatedAt: string;
  recentMatches: Array<{
    id: string;
    roomCode: string;
    status: MatchStatus;
    endReason: string | null;
    problemTitle: string | null;
    isWinner: boolean;
    createdAt: string;
  }>;
  recentSubmissions: Array<{
    id: string;
    matchId: string;
    problemTitle: string | null;
    language: Language;
    verdict: Verdict;
    passed: number;
    total: number;
    executionTime: number | null;
    receivedAt: string;
  }>;
}

export interface AdminSubmissionListItemDTO {
  id: string;
  matchId: string;
  roomCode: string;
  problemTitle: string | null;
  userId: string;
  username: string;
  language: Language;
  verdict: Verdict;
  passed: number;
  total: number;
  sequenceNumber: number;
  executionTime: number | null;
  memoryUsed: number | null;
  receivedAt: string;
  judgedAt: string | null;
}

export interface AdminSubmissionInspectDTO extends AdminSubmissionListItemDTO {
  code: string;
  errorMessage: string | null;
}

export interface AdminTokenCleanupResultDTO {
  revokedOrExpiredRefreshSessions: number;
  expiredOrUsedPasswordResetTokens: number;
  expiredOrUsedEmailVerificationTokens: number;
}

export interface AdminUserSessionDTO {
  id: string;
  userAgent: string | null;
  ipAddress: string | null;
  createdAt: string;
  expiresAt: string;
}

export interface AdminAnalyticsDTO {
  window7d: {
    newUsers: number;
    matches: number;
    submissions: number;
    acceptedSubmissions: number;
  };
  window30d: {
    newUsers: number;
    matches: number;
    submissions: number;
    acceptedSubmissions: number;
  };
  verdictBreakdown: Array<{ verdict: Verdict; count: number }>;
  languageBreakdown: Array<{ language: Language; count: number }>;
  problemStats: Array<{
    problemId: string;
    title: string;
    slug: string;
    difficulty: Difficulty;
    matchCount: number;
    submissionCount: number;
    acceptedCount: number;
    acceptanceRate: number;
  }>;
}

export interface AdminDryRunResultDTO {
  verdict: Verdict;
  passed: number;
  total: number;
  executionTimeMs: number | null;
  memoryKb: number | null;
  errorMessage: string | null;
  cases: Array<{
    orderIndex: number;
    isHidden: boolean;
    passed: boolean;
    verdict: Verdict;
    stdout: string | null;
    expectedOutput: string;
    stderr: string | null;
    compileOutput: string | null;
    executionTimeMs: number | null;
    memoryKb: number | null;
  }>;
}

export interface AdminTestCaseDTO {
  id: string;
  problemId: string;
  orderIndex: number;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
  createdAt: string;
}

export interface AdminProblemListItemDTO extends ProblemSummaryDTO {
  publicTestCases: number;
  hiddenTestCases: number;
  matchCount: number;
  updatedAt: string;
}

export interface AdminProblemDetailDTO extends ProblemSummaryDTO {
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  starterCode: Record<Language, string>;
  examples: ProblemExampleDTO[];
  testCases: AdminTestCaseDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminMatchItemDTO {
  id: string;
  roomCode: string;
  status: MatchStatus;
  endReason: string | null;
  winnerId: string | null;
  problemTitle: string | null;
  players: Array<{ userId: string; username: string }>;
  submissionCount: number;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface AdminAuditLogDTO {
  id: string;
  adminId: string;
  adminUsername: string;
  action: string;
  targetType: string;
  targetId: string;
  details: unknown;
  createdAt: string;
}

export interface AdminPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminSubmissionDetailDTO {
  id: string;
  userId: string;
  username: string;
  language: Language;
  code: string;
  verdict: Verdict;
  passed: number;
  total: number;
  sequenceNumber: number;
  executionTime: number | null;
  memoryUsed: number | null;
  errorMessage: string | null;
  receivedAt: string;
  judgedAt: string | null;
}

export interface AdminMatchDetailDTO extends AdminMatchItemDTO {
  submissions: AdminSubmissionDetailDTO[];
}
