import { z } from 'zod';
import { DIFFICULTIES, LANGUAGES } from '../enums.js';

export const aiChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(2000),
});

export const aiTutorSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a question').max(2000),
  problemSlug: z.string().trim().max(120).optional(),
  language: z.enum(LANGUAGES).optional(),
  history: z.array(aiChatMessageSchema).max(10).optional(),
});

export const aiCodeReviewSchema = z.object({
  submissionId: z.string().trim().min(1).max(64),
});

export const aiGenerateProblemSchema = z.object({
  topic: z.string().trim().min(2, 'Topic is required').max(80),
  difficulty: z.enum(DIFFICULTIES),
});

export type AiTutorInput = z.infer<typeof aiTutorSchema>;
export type AiCodeReviewInput = z.infer<typeof aiCodeReviewSchema>;
export type AiGenerateProblemInput = z.infer<typeof aiGenerateProblemSchema>;

export interface AiTutorResponse {
  reply: string;
  provider: 'gemini' | 'mock';
}

export interface AiCodeReviewResponse {
  summary: string;
  timeComplexity: string;
  spaceComplexity: string;
  strengths: string[];
  improvements: string[];
  provider: 'gemini' | 'mock';
}

export interface AiGeneratedProblemDraft {
  title: string;
  slug: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  starterCode: {
    PYTHON3: string;
    CPP17: string;
  };
  examples: Array<{
    input: string;
    output: string;
    explanation?: string;
  }>;
  testCases: Array<{
    orderIndex: number;
    input: string;
    expectedOutput: string;
    isHidden: boolean;
    points: number;
  }>;
  provider: 'gemini' | 'mock';
}
