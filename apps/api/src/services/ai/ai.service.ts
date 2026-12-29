import type {
  AiAdminCopilotResponse,
  AiAdminProposedAction,
  AiCodeReviewResponse,
  AiGeneratedProblemDraft,
  AiGenerateProblemInput,
  AiTutorResponse,
} from '@code-battle-arena/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type {
  AdminCopilotContext,
  AiProvider,
  CodeReviewContext,
  TutorPromptContext,
} from './ai.interface.js';

const GEMINI_TIMEOUT_MS = 15_000;

export function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const base = fenced?.[1]?.trim() ?? trimmed;
  const firstBrace = base.indexOf('{');
  const lastBrace = base.lastIndexOf('}');
  const candidate =
    firstBrace !== -1 && lastBrace > firstBrace
      ? base.slice(firstBrace, lastBrace + 1)
      : base;

  try {
    return JSON.parse(candidate);
  } catch {
    // Gemini occasionally emits unescaped backslashes (e.g. LaTeX \le, \ge, \$)
    // inside JSON strings. Repair only invalid escapes while leaving valid
    // escape pairs (like \\ or \n) untouched.
    const repaired = candidate.replace(
      /\\(\\|["/bfnrt]|u[0-9a-fA-F]{4})|\\/g,
      (match, valid: string | undefined) => (valid ? match : '\\\\'),
    );
    try {
      return JSON.parse(repaired);
    } catch {
      logger.warn(
        { length: candidate.length },
        'Failed to parse JSON response from AI provider',
      );
      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        'AI returned a malformed response. Please try again.',
      );
    }
  }
}

class GeminiAiProvider implements AiProvider {
  readonly name = 'gemini' as const;

  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model: string) {
    this.apiKey = apiKey;
    this.model = model;
  }

  private async generateText(
    systemInstruction: string,
    prompt: string,
    jsonMode = false,
  ): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        this.model,
      )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: jsonMode ? 0.3 : 0.6,
            ...(jsonMode ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      });

      if (!response.ok) {
        logger.warn(
          { status: response.status, model: this.model },
          'Gemini API request failed',
        );
        throw new AppError(
          502,
          'AI_PROVIDER_ERROR',
          'AI service is temporarily unavailable. Please try again shortly.',
        );
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text || text.trim().length === 0) {
        throw new AppError(
          502,
          'AI_PROVIDER_ERROR',
          'AI service returned an empty response.',
        );
      }
      return text.trim();
    } catch (err) {
      if (err instanceof AppError) throw err;
      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        'AI service timed out or could not be reached.',
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async askTutor(ctx: TutorPromptContext): Promise<AiTutorResponse> {
    const modeInstructions: Record<TutorPromptContext['mode'], string> = {
      hint: 'Mode: HINT. Give 1-3 progressive hints without spoiling the full solution.',
      coach:
        'Mode: COACH. Give a practical, motivating study plan and practice recommendation tailored to the student stats.',
      debug:
        'Mode: DEBUG. Focus on common edge cases, overflow, I/O formatting, and logical bugs for Python 3 / C++17.',
      explain:
        'Mode: EXPLAIN. Clearly teach the core algorithm/data structure and analyze time & space complexity with a short example.',
    };
    const system = `You are Code Battle Arena AI Tutor, a sharp competitive programming mentor. ${modeInstructions[ctx.mode]} Use clean markdown with short bullet points and fenced code blocks when helpful. Never invent fake user statistics.`;
    const historyBlock = ctx.history
      .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`)
      .join('\n');
    const userBlock = [
      ctx.username ? `Student: ${ctx.username}` : '',
      ctx.language ? `Preferred Language: ${ctx.language}` : '',
      ctx.statsSummary ? `Real Platform Stats: ${ctx.statsSummary}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const problemBlock = ctx.problemTitle
      ? `Current Problem: ${ctx.problemTitle} (${ctx.problemDifficulty ?? 'UNKNOWN'})\nStatement: ${(ctx.problemStatement ?? '').slice(0, 1500)}\n`
      : '';
    const prompt = `${userBlock ? `${userBlock}\n` : ''}${problemBlock}${historyBlock ? `\nConversation:\n${historyBlock}\n` : ''}\nStudent: ${ctx.message}`;

    const reply = await this.generateText(system, prompt, false);
    return { reply, provider: 'gemini' };
  }

  async reviewCode(ctx: CodeReviewContext): Promise<AiCodeReviewResponse> {
    const system =
      'You are a senior competitive programming code reviewer. Return ONLY a JSON object with keys: summary (string), timeComplexity (string), spaceComplexity (string), strengths (string[], max 4), improvements (string[], max 4). Use plain ASCII math instead of raw LaTeX backslashes inside JSON strings.';
    const prompt = `Problem: ${ctx.problemTitle} (${ctx.problemDifficulty})
Language: ${ctx.language}
Verdict: ${ctx.verdict} (${ctx.passed}/${ctx.total} tests passed)
Runtime: ${ctx.executionTimeMs !== null ? `${ctx.executionTimeMs} ms` : 'N/A'}

Code:
${ctx.code.slice(0, 12_000)}`;

    const raw = await this.generateText(system, prompt, true);
    const parsed = extractJsonObject(raw) as Partial<AiCodeReviewResponse>;
    return {
      summary:
        typeof parsed.summary === 'string'
          ? parsed.summary
          : 'Code review completed.',
      timeComplexity:
        typeof parsed.timeComplexity === 'string'
          ? parsed.timeComplexity
          : 'Unknown',
      spaceComplexity:
        typeof parsed.spaceComplexity === 'string'
          ? parsed.spaceComplexity
          : 'Unknown',
      strengths: Array.isArray(parsed.strengths)
        ? parsed.strengths.filter((s): s is string => typeof s === 'string').slice(0, 4)
        : [],
      improvements: Array.isArray(parsed.improvements)
        ? parsed.improvements.filter((s): s is string => typeof s === 'string').slice(0, 4)
        : [],
      provider: 'gemini',
    };
  }

  async generateProblem(
    input: AiGenerateProblemInput,
  ): Promise<AiGeneratedProblemDraft> {
    const system =
      'You are an algorithmic problem author for a 1v1 competitive coding platform. Return ONLY a valid JSON object matching keys: title, slug (kebab-case), difficulty (EASY|MEDIUM|HARD), statement, inputFormat, outputFormat, constraints, starterCode ({ PYTHON3, CPP17 }), examples ([{ input, output, explanation }]), testCases ([{ orderIndex, input, expectedOutput, isHidden, points }]). Provide 2 public examples and 5 testCases (2 public isHidden=false, 3 hidden isHidden=true) reading from stdin and printing to stdout. Use plain ASCII math (<=, >=, *, 10^5) instead of LaTeX backslashes inside JSON strings.';
    const prompt = `Generate a crisp, unambiguous ${input.difficulty} competitive programming problem on the topic: "${input.topic}".`;

    const raw = await this.generateText(system, prompt, true);
    const parsed = extractJsonObject(raw) as Partial<AiGeneratedProblemDraft>;
    const fallbackSlug = input.topic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);

    return {
      title:
        typeof parsed.title === 'string' && parsed.title.length >= 3
          ? parsed.title.slice(0, 120)
          : `${input.topic} Challenge`.slice(0, 120),
      slug:
        typeof parsed.slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(parsed.slug)
          ? parsed.slug.slice(0, 120)
          : `${fallbackSlug || 'challenge'}-${Date.now().toString(36).slice(-4)}`,
      difficulty: input.difficulty,
      statement:
        typeof parsed.statement === 'string' ? parsed.statement : '',
      inputFormat:
        typeof parsed.inputFormat === 'string'
          ? parsed.inputFormat
          : 'Standard input',
      outputFormat:
        typeof parsed.outputFormat === 'string'
          ? parsed.outputFormat
          : 'Standard output',
      constraints:
        typeof parsed.constraints === 'string'
          ? parsed.constraints
          : '1 <= n <= 10^5',
      starterCode: {
        PYTHON3:
          typeof parsed.starterCode?.PYTHON3 === 'string'
            ? parsed.starterCode.PYTHON3
            : 'import sys\n\ndef solve() -> None:\n    data = sys.stdin.read().split()\n    if not data:\n        return\n\nif __name__ == "__main__":\n    solve()\n',
        CPP17:
          typeof parsed.starterCode?.CPP17 === 'string'
            ? parsed.starterCode.CPP17
            : '#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    return 0;\n}\n',
      },
      examples: Array.isArray(parsed.examples) ? parsed.examples.slice(0, 5) : [],
      testCases: Array.isArray(parsed.testCases)
        ? parsed.testCases.slice(0, 20)
        : [],
      provider: 'gemini',
    };
  }

  async runAdminCopilot(
    ctx: AdminCopilotContext,
  ): Promise<AiAdminCopilotResponse> {
    const system = `You are the Code Battle Arena AI Admin Copilot — a full-site operations assistant for platform administrators.
Return ONLY a valid JSON object with keys:
- "reply": concise markdown response grounded strictly in the provided live platform snapshot.
- "proposedActions": array (0 to 4 items) of safe human-in-the-loop action objects the admin can click "Approve & Run" to execute:
  - { "type": "CLEANUP_TOKENS", "label": string, "description": string }
  - { "type": "RECONCILE_MATCHES", "label": string, "description": string }
  - { "type": "GENERATE_PROBLEM", "label": string, "description": string, "topic": string, "difficulty": "EASY"|"MEDIUM"|"HARD", "count": 1..10 }
  - { "type": "CLONE_PROBLEM", "label": string, "description": string, "problemId": string, "title": string }
  - { "type": "DELETE_PROBLEM", "label": string, "description": string, "problemId": string, "title": string }
  - { "type": "REVOKE_USER_SESSIONS", "label": string, "description": string, "targetUserId": string, "targetUsername": string }
  - { "type": "VERIFY_USER_EMAIL", "label": string, "description": string, "targetUserId": string, "targetUsername": string }
  - { "type": "SUSPEND_USER", "label": string, "description": string, "targetUserId": string, "targetUsername": string, "reason": string }
  - { "type": "UNSUSPEND_USER", "label": string, "description": string, "targetUserId": string, "targetUsername": string }
  - { "type": "UPDATE_USER_ROLE", "label": string, "description": string, "targetUserId": string, "targetUsername": string, "role": "USER"|"ADMIN" }
  - { "type": "BULK_USER_ACTION", "label": string, "description": string, "userIds": string[], "action": "SUSPEND"|"UNSUSPEND"|"REVOKE_SESSIONS", "reason": string }
  - { "type": "SEND_PASSWORD_RESET", "label": string, "description": string, "targetUserId": string, "targetUsername": string }
  - { "type": "CANCEL_MATCH", "label": string, "description": string, "matchId": string, "roomCode": string }
  - { "type": "FORCE_DRAW_MATCH", "label": string, "description": string, "matchId": string, "roomCode": string, "reason": string }
  - { "type": "REJUDGE_SUBMISSION", "label": string, "description": string, "submissionId": string }
Rules:
1. Never invent numbers, user IDs, problem IDs, match IDs, or submission IDs not present in the snapshot or explicitly given by the admin.
2. Only propose actions when the admin asks to perform/automate/fix something. For pure questions/audits, return "proposedActions": [].
3. For GENERATE_PROBLEM, clamp "count" between 1 and 10 (if admin asks for 20, set count=10 and note the batch cap of 10 per run). Avoid topics already covered in recentProblems.
4. Use plain ASCII instead of raw LaTeX backslashes inside JSON strings.`;

    const historyBlock = ctx.history
      .map((m) => `${m.role === 'user' ? 'Admin' : 'Copilot'}: ${m.content}`)
      .join('\n');
    const prompt = `Live Platform Snapshot:
${JSON.stringify(ctx.snapshot, null, 2)}

${historyBlock ? `Recent Conversation:\n${historyBlock}\n\n` : ''}Admin Request: ${ctx.message}`;

    const raw = await this.generateText(system, prompt, true);
    const parsed = extractJsonObject(raw) as {
      reply?: unknown;
      proposedAction?: unknown;
      proposedActions?: unknown;
    };

    const rawActions: unknown[] = Array.isArray(parsed.proposedActions)
      ? parsed.proposedActions
      : parsed.proposedAction
        ? [parsed.proposedAction]
        : [];

    const proposedActions = rawActions
      .map((item) => parseAdminProposedAction(item))
      .filter((item): item is AiAdminProposedAction => item !== null)
      .slice(0, 4);

    return {
      reply:
        typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
          ? parsed.reply.trim()
          : 'Platform snapshot reviewed.',
      provider: 'gemini',
      proposedAction: proposedActions[0] ?? null,
      proposedActions,
    };
  }
}

function parseAdminProposedAction(raw: unknown): AiAdminProposedAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const a = raw as Record<string, unknown>;
  const str = (v: unknown, fallback: string) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim().slice(0, 200) : fallback;

  switch (a.type) {
    case 'CLEANUP_TOKENS':
      return {
        type: 'CLEANUP_TOKENS',
        label: str(a.label, 'Clean expired tokens'),
        description: str(
          a.description,
          'Remove expired/revoked refresh, reset, and verification tokens.',
        ),
      };
    case 'RECONCILE_MATCHES':
      return {
        type: 'RECONCILE_MATCHES',
        label: str(a.label, 'Reconcile overdue matches'),
        description: str(
          a.description,
          'Finalize overdue waiting rooms, countdowns, and live matches.',
        ),
      };
    case 'GENERATE_PROBLEM': {
      if (
        typeof a.topic !== 'string' ||
        a.topic.trim().length < 2 ||
        (a.difficulty !== 'EASY' &&
          a.difficulty !== 'MEDIUM' &&
          a.difficulty !== 'HARD')
      ) {
        return null;
      }
      const rawCount =
        typeof a.count === 'number' && Number.isFinite(a.count)
          ? Math.round(a.count)
          : 1;
      const count = Math.min(10, Math.max(1, rawCount));
      return {
        type: 'GENERATE_PROBLEM',
        label: str(
          a.label,
          count > 1
            ? `Generate ${count} ${a.difficulty} problems`
            : `Generate ${a.difficulty} problem`,
        ),
        description: str(
          a.description,
          `Generate ${count} ${a.difficulty} problem draft(s) on ${a.topic.trim()} with test cases.`,
        ),
        topic: a.topic.trim().slice(0, 80),
        difficulty: a.difficulty,
        count,
      };
    }
    case 'REVOKE_USER_SESSIONS':
      if (typeof a.targetUserId !== 'string' || typeof a.targetUsername !== 'string') {
        return null;
      }
      return {
        type: 'REVOKE_USER_SESSIONS',
        label: str(a.label, `Revoke sessions for ${a.targetUsername}`),
        description: str(
          a.description,
          `Force sign-out for ${a.targetUsername} across all devices.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
      };
    case 'VERIFY_USER_EMAIL':
      if (typeof a.targetUserId !== 'string' || typeof a.targetUsername !== 'string') {
        return null;
      }
      return {
        type: 'VERIFY_USER_EMAIL',
        label: str(a.label, `Verify email for ${a.targetUsername}`),
        description: str(
          a.description,
          `Manually mark ${a.targetUsername}'s email as verified.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
      };
    case 'SUSPEND_USER':
      if (typeof a.targetUserId !== 'string' || typeof a.targetUsername !== 'string') {
        return null;
      }
      return {
        type: 'SUSPEND_USER',
        label: str(a.label, `Suspend ${a.targetUsername}`),
        description: str(
          a.description,
          `Suspend account ${a.targetUsername} and revoke active sessions.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
        reason: typeof a.reason === 'string' ? a.reason.trim().slice(0, 200) : undefined,
      };
    case 'UNSUSPEND_USER':
      if (typeof a.targetUserId !== 'string' || typeof a.targetUsername !== 'string') {
        return null;
      }
      return {
        type: 'UNSUSPEND_USER',
        label: str(a.label, `Unsuspend ${a.targetUsername}`),
        description: str(
          a.description,
          `Restore access for ${a.targetUsername}.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
      };
    case 'SEND_PASSWORD_RESET':
      if (typeof a.targetUserId !== 'string' || typeof a.targetUsername !== 'string') {
        return null;
      }
      return {
        type: 'SEND_PASSWORD_RESET',
        label: str(a.label, `Send password reset to ${a.targetUsername}`),
        description: str(
          a.description,
          `Email a password reset link to ${a.targetUsername}.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
      };
    case 'CANCEL_MATCH':
      if (typeof a.matchId !== 'string' || typeof a.roomCode !== 'string') {
        return null;
      }
      return {
        type: 'CANCEL_MATCH',
        label: str(a.label, `Cancel match ${a.roomCode}`),
        description: str(
          a.description,
          `Force-cancel active match room ${a.roomCode}.`,
        ),
        matchId: a.matchId.trim().slice(0, 64),
        roomCode: a.roomCode.trim().slice(0, 32),
      };
    case 'FORCE_DRAW_MATCH':
      if (typeof a.matchId !== 'string' || typeof a.roomCode !== 'string') {
        return null;
      }
      return {
        type: 'FORCE_DRAW_MATCH',
        label: str(a.label, `Force draw match ${a.roomCode}`),
        description: str(
          a.description,
          `End match room ${a.roomCode} as a draw.`,
        ),
        matchId: a.matchId.trim().slice(0, 64),
        roomCode: a.roomCode.trim().slice(0, 32),
        reason: typeof a.reason === 'string' ? a.reason.trim().slice(0, 200) : undefined,
      };
    case 'REJUDGE_SUBMISSION':
      if (typeof a.submissionId !== 'string' || a.submissionId.trim().length < 4) {
        return null;
      }
      return {
        type: 'REJUDGE_SUBMISSION',
        label: str(a.label, `Re-judge submission`),
        description: str(
          a.description,
          `Queue submission ${a.submissionId.trim().slice(0, 12)}... for re-judging.`,
        ),
        submissionId: a.submissionId.trim().slice(0, 64),
      };
    case 'DELETE_PROBLEM':
      if (typeof a.problemId !== 'string' || typeof a.title !== 'string') {
        return null;
      }
      return {
        type: 'DELETE_PROBLEM',
        label: str(a.label, `Delete problem "${a.title}"`),
        description: str(
          a.description,
          `Permanently remove problem "${a.title}" from the catalog.`,
        ),
        problemId: a.problemId.trim().slice(0, 64),
        title: a.title.trim().slice(0, 120),
      };
    case 'CLONE_PROBLEM':
      if (typeof a.problemId !== 'string' || typeof a.title !== 'string') {
        return null;
      }
      return {
        type: 'CLONE_PROBLEM',
        label: str(a.label, `Clone problem "${a.title}"`),
        description: str(
          a.description,
          `Duplicate problem "${a.title}" and its test cases.`,
        ),
        problemId: a.problemId.trim().slice(0, 64),
        title: a.title.trim().slice(0, 120),
      };
    case 'UPDATE_USER_ROLE':
      if (
        typeof a.targetUserId !== 'string' ||
        typeof a.targetUsername !== 'string' ||
        (a.role !== 'USER' && a.role !== 'ADMIN')
      ) {
        return null;
      }
      return {
        type: 'UPDATE_USER_ROLE',
        label: str(a.label, `Set ${a.targetUsername} role to ${a.role}`),
        description: str(
          a.description,
          `Change role for ${a.targetUsername} to ${a.role}.`,
        ),
        targetUserId: a.targetUserId.trim().slice(0, 64),
        targetUsername: a.targetUsername.trim().slice(0, 64),
        role: a.role,
      };
    case 'BULK_USER_ACTION': {
      const validActions = ['SUSPEND', 'UNSUSPEND', 'REVOKE_SESSIONS'] as const;
      if (
        !Array.isArray(a.userIds) ||
        a.userIds.length === 0 ||
        typeof a.action !== 'string' ||
        !validActions.includes(a.action as (typeof validActions)[number])
      ) {
        return null;
      }
      const userIds = a.userIds
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
        .map((id) => id.trim().slice(0, 64))
        .slice(0, 50);
      if (userIds.length === 0) return null;
      return {
        type: 'BULK_USER_ACTION',
        label: str(a.label, `Bulk ${a.action} (${userIds.length} users)`),
        description: str(
          a.description,
          `Run ${a.action} across ${userIds.length} user account(s).`,
        ),
        userIds,
        action: a.action as 'SUSPEND' | 'UNSUSPEND' | 'REVOKE_SESSIONS',
        reason: typeof a.reason === 'string' ? a.reason.trim().slice(0, 200) : undefined,
      };
    }
    default:
      return null;
  }
}

class MockAiProvider implements AiProvider {
  readonly name = 'mock' as const;

  async askTutor(ctx: TutorPromptContext): Promise<AiTutorResponse> {
    const topicHint = ctx.problemTitle
      ? `For **${ctx.problemTitle}** (${ctx.problemDifficulty ?? 'Practice'}):`
      : 'Practice hint:';
    const q = ctx.message.toLowerCase();
    let guidance: string;
    if (q.includes('complexity') || q.includes('big o')) {
      guidance =
        'Aim to avoid nested O(n^2) loops if n can reach 10^5. A hash map, sorting + two pointers, or a single sliding window usually brings it down to O(n) or O(n log n).';
    } else if (q.includes('debug') || q.includes('wrong') || q.includes('wa')) {
      guidance =
        'Double-check edge cases first: empty input, n = 1, all negative or duplicate numbers, integer overflow (in C++17 use `long long`), and trailing spaces/newlines in stdout.';
    } else {
      guidance =
        'Break the problem down: (1) write down the input/output contract, (2) trace a brute-force solution on the sample, (3) identify repeated work you can eliminate with a dict/map, stack, or prefix sum.';
    }
    return {
      reply: `${topicHint} [${ctx.mode.toUpperCase()}] ${guidance}\n\n*(Running in local mock AI mode. Set \`GEMINI_API_KEY\` in \`.env\` for live Gemini responses.)*`,
      provider: 'mock',
    };
  }

  async reviewCode(ctx: CodeReviewContext): Promise<AiCodeReviewResponse> {
    const hasLoop = /\b(for|while)\b/.test(ctx.code);
    const usesMap = /\b(dict|set|unordered_map|unordered_set|map|Counter)\b/.test(
      ctx.code,
    );
    return {
      summary: `Review for ${ctx.problemTitle} (${ctx.language}) — verdict ${ctx.verdict} (${ctx.passed}/${ctx.total} tests passed).`,
      timeComplexity: hasLoop ? 'Estimated O(n) to O(n log n)' : 'Estimated O(1)',
      spaceComplexity: usesMap ? 'Estimated O(n) auxiliary space' : 'Estimated O(1) auxiliary space',
      strengths: [
        'Uses clean stdin/stdout structure compatible with automated judging.',
        ctx.verdict === 'ACCEPTED'
          ? 'Passed all public and hidden evaluation test cases.'
          : 'Compiles/runs against the judge pipeline; focus on failing edge cases.',
      ],
      improvements: [
        ctx.language === 'CPP17'
          ? 'Use `long long` for cumulative sums and `ios::sync_with_stdio(false); cin.tie(nullptr);` for fast I/O.'
          : 'Use `sys.stdin.read().split()` for fast parsing on large inputs.',
        'Double-check boundary inputs (n = 0/1, duplicates, maximum constraints). *(Mock review — add `GEMINI_API_KEY` for live Gemini analysis.)*',
      ],
      provider: 'mock',
    };
  }

  async generateProblem(
    input: AiGenerateProblemInput,
  ): Promise<AiGeneratedProblemDraft> {
    const cleanTopic = input.topic.trim();
    const baseSlug = cleanTopic
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const suffix = Date.now().toString(36).slice(-4);
    const title = `${cleanTopic} Sum Challenge`.slice(0, 120);

    return {
      title,
      slug: `${baseSlug || 'ai-problem'}-${suffix}`,
      difficulty: input.difficulty,
      statement: `Given n integers, compute the sum of all positive values related to ${cleanTopic}. If no positive integers exist, output 0.\n\n*(Draft generated in local mock AI mode — customize or add GEMINI_API_KEY for live Gemini problem authoring.)*`,
      inputFormat:
        'First line contains an integer n (1 <= n <= 10^5). Second line contains n space-separated integers.',
      outputFormat: 'Output a single integer representing the sum.',
      constraints: '1 <= n <= 10^5\n-10^4 <= a_i <= 10^4',
      starterCode: {
        PYTHON3:
          'import sys\n\ndef solve() -> None:\n    data = list(map(int, sys.stdin.read().split()))\n    if not data:\n        return\n    n = data[0]\n    nums = data[1:1 + n]\n    print(sum(x for x in nums if x > 0))\n\nif __name__ == "__main__":\n    solve()\n',
        CPP17:
          '#include <iostream>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n    int n;\n    if (!(cin >> n)) return 0;\n    long long ans = 0;\n    for (int i = 0; i < n; ++i) {\n        long long x;\n        cin >> x;\n        if (x > 0) ans += x;\n    }\n    cout << ans << "\\n";\n    return 0;\n}\n',
      },
      examples: [
        {
          input: '5\n-2 3 0 4 -1',
          output: '7',
          explanation: 'Positive numbers are 3 and 4, sum is 7.',
        },
        {
          input: '3\n-5 -2 0',
          output: '0',
          explanation: 'No positive numbers exist.',
        },
      ],
      testCases: [
        { orderIndex: 0, input: '5\n-2 3 0 4 -1', expectedOutput: '7', isHidden: false, points: 1 },
        { orderIndex: 1, input: '3\n-5 -2 0', expectedOutput: '0', isHidden: false, points: 1 },
        { orderIndex: 2, input: '1\n10', expectedOutput: '10', isHidden: true, points: 1 },
        { orderIndex: 3, input: '4\n10000 10000 10000 10000', expectedOutput: '40000', isHidden: true, points: 1 },
      ],
      provider: 'mock',
    };
  }

  async runAdminCopilot(
    ctx: AdminCopilotContext,
  ): Promise<AiAdminCopilotResponse> {
    const q = ctx.message.toLowerCase();
    const s = ctx.snapshot;
    const proposedActions: AiAdminProposedAction[] = [];
    let reply = `### Platform Snapshot
- **Users:** ${s.totalUsers} total (${s.admins} admin, ${s.suspended} suspended, ${s.unverified} unverified)
- **Active sessions:** ${s.activeSessions}
- **Problems:** ${s.totalProblems} total (${s.problemsByDifficulty.easy} Easy / ${s.problemsByDifficulty.medium} Medium / ${s.problemsByDifficulty.hard} Hard)
- **Matches:** ${s.activeMatches} active / ${s.totalMatches} total
- **Submissions:** ${s.acceptedSubmissions}/${s.totalSubmissions} accepted (${s.acceptanceRatePct}%)
- **Runtime:** judge=\`${s.judgeProvider}\`, email=\`${s.emailProvider}\``;

    if (q.includes('clean') || q.includes('token')) {
      proposedActions.push({
        type: 'CLEANUP_TOKENS',
        label: 'Clean expired tokens',
        description:
          'Purge expired/revoked refresh sessions and expired/used reset & verification tokens.',
      });
    }
    if (q.includes('reconcile') || q.includes('stuck')) {
      proposedActions.push({
        type: 'RECONCILE_MATCHES',
        label: 'Reconcile overdue matches',
        description:
          'Expire overdue waiting rooms, start elapsed countdowns, and finalize timed-out matches.',
      });
    }
    if (q.includes('audit') && q.includes('fix')) {
      if (!proposedActions.some((a) => a.type === 'CLEANUP_TOKENS')) {
        proposedActions.push({
          type: 'CLEANUP_TOKENS',
          label: 'Clean expired tokens',
          description:
            'Purge expired/revoked refresh sessions and expired/used reset & verification tokens.',
        });
      }
      if (!proposedActions.some((a) => a.type === 'RECONCILE_MATCHES')) {
        proposedActions.push({
          type: 'RECONCILE_MATCHES',
          label: 'Reconcile overdue matches',
          description:
            'Expire overdue waiting rooms, start elapsed countdowns, and finalize timed-out matches.',
        });
      }
    }
    if (q.includes('generate') || q.includes('problem')) {
      const difficulty = q.includes('hard')
        ? 'HARD'
        : q.includes('easy')
          ? 'EASY'
          : 'MEDIUM';
      const countMatch = q.match(/\b(\d{1,2})\b/);
      const count = countMatch
        ? Math.min(10, Math.max(1, Number(countMatch[1])))
        : 1;
      proposedActions.push({
        type: 'GENERATE_PROBLEM',
        label:
          count > 1
            ? `Generate ${count} ${difficulty} problem drafts`
            : `Generate ${difficulty} problem draft`,
        description: `Generate ${count} new ${difficulty} problem draft(s) with public and hidden tests.`,
        topic: difficulty === 'EASY' ? 'Arrays' : difficulty === 'HARD' ? 'Graphs' : 'Sliding Window',
        difficulty,
        count,
      });
    }

    if (proposedActions.length > 0) {
      reply += `\n\nI prepared **${proposedActions.length}** action card(s) below. Review and click **Approve & Run** to execute.`;
    }

    return {
      reply,
      provider: 'mock',
      proposedAction: proposedActions[0] ?? null,
      proposedActions,
    };
  }
}

let activeAiProvider: AiProvider | null = null;

export function getAiProvider(): AiProvider {
  if (activeAiProvider) return activeAiProvider;
  if (env.effectiveAiProvider === 'gemini' && env.GEMINI_API_KEY) {
    activeAiProvider = new GeminiAiProvider(
      env.GEMINI_API_KEY.trim(),
      env.GEMINI_MODEL,
    );
  } else {
    activeAiProvider = new MockAiProvider();
  }
  return activeAiProvider;
}

export function resetAiProvider(): void {
  activeAiProvider = null;
}
