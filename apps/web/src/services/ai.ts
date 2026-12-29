import type {
  AiAdminCopilotInput,
  AiAdminCopilotResponse,
  AiCodeReviewInput,
  AiCodeReviewResponse,
  AiGeneratedProblemDraft,
  AiGenerateProblemInput,
  AiTutorInput,
  AiTutorResponse,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const aiApi = {
  askTutor: (input: AiTutorInput) =>
    apiRequest<AiTutorResponse>('/ai/tutor', {
      method: 'POST',
      body: input,
    }),

  reviewSubmission: (input: AiCodeReviewInput) =>
    apiRequest<{ review: AiCodeReviewResponse }>('/ai/review-submission', {
      method: 'POST',
      body: input,
    }),

  generateProblem: (input: AiGenerateProblemInput) =>
    apiRequest<{ draft: AiGeneratedProblemDraft }>(
      '/ai/admin/generate-problem',
      {
        method: 'POST',
        body: input,
      },
    ),

  runAdminCopilot: (input: AiAdminCopilotInput) =>
    apiRequest<AiAdminCopilotResponse>('/ai/admin/copilot', {
      method: 'POST',
      body: input,
    }),
};
