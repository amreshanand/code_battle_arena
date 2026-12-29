import type {
  AiCodeReviewResponse,
  AiGeneratedProblemDraft,
  AiGenerateProblemInput,
  AiTutorResponse,
  Difficulty,
  Language,
  Verdict,
} from '@code-battle-arena/shared';

export interface TutorPromptContext {
  message: string;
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

export interface AiProvider {
  readonly name: 'gemini' | 'mock';
  askTutor(ctx: TutorPromptContext): Promise<AiTutorResponse>;
  reviewCode(ctx: CodeReviewContext): Promise<AiCodeReviewResponse>;
  generateProblem(
    input: AiGenerateProblemInput,
  ): Promise<AiGeneratedProblemDraft>;
}
