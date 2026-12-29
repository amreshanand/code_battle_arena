import type {
  CustomRunResponse,
  MatchResultsResponse,
  MatchSubmissionsResponse,
  ProblemDetailResponse,
  ProblemsListResponse,
  PublicProblemDTO,
  RunCodeInput,
  RunCodeResponse,
  RunCustomInput,
  SubmissionCodeResponse,
  SubmitCodeInput,
  SubmitCodeResponse,
} from '@code-battle-arena/shared';
import { apiRequest } from './api';

export const battleApi = {
  listProblems: () =>
    apiRequest<ProblemsListResponse>('/problems', { method: 'GET' }),

  getProblemBySlug: (slug: string) =>
    apiRequest<ProblemDetailResponse>(
      `/problems/${encodeURIComponent(slug)}`,
      { method: 'GET' },
    ),

  async getProblemById(problemId: string): Promise<PublicProblemDTO> {
    const { problems } = await battleApi.listProblems();
    const found = problems.find((p) => p.id === problemId);
    if (!found) {
      throw new Error('Assigned problem could not be found.');
    }
    const { problem } = await battleApi.getProblemBySlug(found.slug);
    return problem;
  },

  runCode: (matchId: string, input: RunCodeInput) =>
    apiRequest<RunCodeResponse>(
      `/matches/${encodeURIComponent(matchId)}/run`,
      {
        method: 'POST',
        body: input,
      },
    ),

  runCustomInput: (matchId: string, input: RunCustomInput) =>
    apiRequest<CustomRunResponse>(
      `/matches/${encodeURIComponent(matchId)}/run-custom`,
      {
        method: 'POST',
        body: input,
      },
    ),

  submitCode: (matchId: string, input: SubmitCodeInput) =>
    apiRequest<SubmitCodeResponse>(
      `/matches/${encodeURIComponent(matchId)}/submit`,
      {
        method: 'POST',
        body: input,
      },
    ),

  listSubmissions: (matchId: string) =>
    apiRequest<MatchSubmissionsResponse>(
      `/matches/${encodeURIComponent(matchId)}/submissions`,
      { method: 'GET' },
    ),

  getMatchResults: (matchId: string) =>
    apiRequest<MatchResultsResponse>(
      `/matches/${encodeURIComponent(matchId)}/results`,
      { method: 'GET' },
    ),

  getMySubmissionCode: (matchId: string, submissionId: string) =>
    apiRequest<SubmissionCodeResponse>(
      `/matches/${encodeURIComponent(matchId)}/submissions/${encodeURIComponent(submissionId)}/code`,
      { method: 'GET' },
    ),
};
