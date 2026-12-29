import type {
  AiCodeReviewResponse,
  AiGeneratedProblemDraft,
  AiGenerateProblemInput,
  AiTutorResponse,
} from '@code-battle-arena/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../utils/errors.js';
import type {
  AiProvider,
  CodeReviewContext,
  TutorPromptContext,
} from './ai.interface.js';

const GEMINI_TIMEOUT_MS = 15_000;

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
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
    const system =
      'You are Code Battle Arena AI Tutor, a concise competitive programming mentor. Give clear hints, complexity insights, and debugging strategies for Python 3 and C++17. Do not dump full final solutions unless the user explicitly asks to see a general template. Keep replies short and practical.';
    const historyBlock = ctx.history
      .map((m) => `${m.role === 'user' ? 'Student' : 'Tutor'}: ${m.content}`)
      .join('\n');
    const problemBlock = ctx.problemTitle
      ? `Current Problem: ${ctx.problemTitle} (${ctx.problemDifficulty ?? 'UNKNOWN'})\nStatement: ${(ctx.problemStatement ?? '').slice(0, 1200)}\n`
      : '';
    const prompt = `${problemBlock}${ctx.language ? `Preferred Language: ${ctx.language}\n` : ''}${historyBlock ? `${historyBlock}\n` : ''}Student: ${ctx.message}`;

    const reply = await this.generateText(system, prompt, false);
    return { reply, provider: 'gemini' };
  }

  async reviewCode(ctx: CodeReviewContext): Promise<AiCodeReviewResponse> {
    const system =
      'You are a senior competitive programming code reviewer. Return ONLY a JSON object with keys: summary (string), timeComplexity (string), spaceComplexity (string), strengths (string[], max 4), improvements (string[], max 4).';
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
      'You are an algorithmic problem author for a 1v1 competitive coding platform. Return ONLY a valid JSON object matching keys: title, slug (kebab-case), difficulty (EASY|MEDIUM|HARD), statement, inputFormat, outputFormat, constraints, starterCode ({ PYTHON3, CPP17 }), examples ([{ input, output, explanation }]), testCases ([{ orderIndex, input, expectedOutput, isHidden, points }]). Provide 2 public examples and 5 testCases (2 public isHidden=false, 3 hidden isHidden=true) reading from stdin and printing to stdout.';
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
      reply: `${topicHint} ${guidance}\n\n*(Running in local mock AI mode. Set \`GEMINI_API_KEY\` in \`.env\` for live Gemini responses.)*`,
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
