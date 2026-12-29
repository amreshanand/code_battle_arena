import type {
  AiAdminCopilotResponse,
  AiCodeReviewResponse,
  AiGeneratedProblemDraft,
  AiGenerateProblemInput,
  AiTutorMode,
  AiTutorResponse,
  Difficulty,
  Language,
  Verdict,
} from '@code-battle-arena/shared';

export interface TutorPromptContext {
  message: string;
  mode: AiTutorMode;
  username?: string;
  statsSummary?: string;
  problemTitle?: string;
  problemDifficulty?: Difficulty;
  problemStatement?: string;
  language?: Language;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface CodeReviewContext {
  problemTitle: string;
  problemDifficulty: Difficulty;
  language: Language;
  verdict: Verdict;
  code: string;
  passed: number;
  total: number;
  executionTimeMs: number | null;
}

export interface AdminCopilotContext {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  snapshot: {
    totalUsers: number;
    admins: number;
    suspended: number;
    unverified: number;
    activeSessions: number;
    totalProblems: number;
    problemsByDifficulty: {
      easy: number;
      medium: number;
      hard: number;
    };
    recentProblems: Array<{
      id: string;
      slug: string;
      title: string;
      difficulty: Difficulty;
      testCaseCount: number;
    }>;
    totalMatches: number;
    activeMatches: number;
    activeMatchList: Array<{
      id: string;
      roomCode: string;
      status: string;
      problemTitle: string | null;
    }>;
    totalSubmissions: number;
    acceptedSubmissions: number;
    acceptanceRatePct: number;
    sampleUsers: Array<{
      id: string;
      username: string;
      role: string;
      isSuspended: boolean;
      emailVerified: boolean;
    }>;
    judgeProvider: string;
    emailProvider: string;
    recentAuditActions: string[];
  };
}

export interface AiProvider {
  readonly name: 'gemini' | 'mock';
  askTutor(ctx: TutorPromptContext): Promise<AiTutorResponse>;
  reviewCode(ctx: CodeReviewContext): Promise<AiCodeReviewResponse>;
  generateProblem(
    input: AiGenerateProblemInput,
  ): Promise<AiGeneratedProblemDraft>;
  runAdminCopilot(ctx: AdminCopilotContext): Promise<AiAdminCopilotResponse>;
}
