import { z } from 'zod';
import { DIFFICULTIES, LANGUAGES } from '../enums.js';

export const aiChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(2000),
});

export const AI_TUTOR_MODES = ['hint', 'coach', 'debug', 'explain'] as const;
export type AiTutorMode = (typeof AI_TUTOR_MODES)[number];

export const aiTutorSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a question').max(2000),
  mode: z.enum(AI_TUTOR_MODES).default('hint'),
  problemSlug: z.string().trim().max(120).optional(),
  language: z.enum(LANGUAGES).optional(),
  history: z.array(aiChatMessageSchema).max(12).optional(),
});

export const aiCodeReviewSchema = z.object({
  submissionId: z.string().trim().min(1).max(64),
});

export const aiGenerateProblemSchema = z.object({
  topic: z.string().trim().min(2, 'Topic is required').max(80),
  difficulty: z.enum(DIFFICULTIES),
});

export const aiAdminCopilotSchema = z.object({
  message: z.string().trim().min(1, 'Please enter a command').max(2000),
  history: z.array(aiChatMessageSchema).max(12).optional(),
});

export type AiTutorInput = z.infer<typeof aiTutorSchema>;
export type AiCodeReviewInput = z.infer<typeof aiCodeReviewSchema>;
export type AiGenerateProblemInput = z.infer<typeof aiGenerateProblemSchema>;
export type AiAdminCopilotInput = z.infer<typeof aiAdminCopilotSchema>;

export type AiAdminProposedAction =
  | {
      type: 'CLEANUP_TOKENS';
      label: string;
      description: string;
    }
  | {
      type: 'RECONCILE_MATCHES';
      label: string;
      description: string;
    }
  | {
      type: 'GENERATE_PROBLEM';
      label: string;
      description: string;
      topic: string;
      difficulty: 'EASY' | 'MEDIUM' | 'HARD';
      count?: number;
    }
  | {
      type: 'REVOKE_USER_SESSIONS';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
    }
  | {
      type: 'VERIFY_USER_EMAIL';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
    }
  | {
      type: 'SUSPEND_USER';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
      reason?: string;
    }
  | {
      type: 'UNSUSPEND_USER';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
    }
  | {
      type: 'SEND_PASSWORD_RESET';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
    }
  | {
      type: 'CANCEL_MATCH';
      label: string;
      description: string;
      matchId: string;
      roomCode: string;
    }
  | {
      type: 'FORCE_DRAW_MATCH';
      label: string;
      description: string;
      matchId: string;
      roomCode: string;
      reason?: string;
    }
  | {
      type: 'REJUDGE_SUBMISSION';
      label: string;
      description: string;
      submissionId: string;
    }
  | {
      type: 'DELETE_PROBLEM';
      label: string;
      description: string;
      problemId: string;
      title: string;
    }
  | {
      type: 'CLONE_PROBLEM';
      label: string;
      description: string;
      problemId: string;
      title: string;
    }
  | {
      type: 'UPDATE_USER_ROLE';
      label: string;
      description: string;
      targetUserId: string;
      targetUsername: string;
      role: 'USER' | 'ADMIN';
    }
  | {
      type: 'BULK_USER_ACTION';
      label: string;
      description: string;
      userIds: string[];
      action: 'SUSPEND' | 'UNSUSPEND' | 'REVOKE_SESSIONS';
      reason?: string;
    };

export interface AiAdminCopilotResponse {
  reply: string;
  provider: 'gemini' | 'mock';
  proposedAction: AiAdminProposedAction | null;
  proposedActions?: AiAdminProposedAction[];
}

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
