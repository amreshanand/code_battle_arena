import type {
  Language,
  ProblemExampleDTO,
  ProblemSummaryDTO,
  PublicProblemDTO,
  PublicTestCaseDTO,
} from '@code-battle-arena/shared';
import { prisma } from '../../config/prisma.js';
import { AppError } from '../../utils/errors.js';

function parseExamples(raw: unknown): ProblemExampleDTO[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((item) => ({
      input: typeof item.input === 'string' ? item.input : '',
      output: typeof item.output === 'string' ? item.output : '',
      ...(typeof item.explanation === 'string'
        ? { explanation: item.explanation }
        : {}),
    }));
}

function parseStarterCode(raw: unknown): Record<Language, string> {
  const obj =
    typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  return {
    PYTHON3: typeof obj.PYTHON3 === 'string' ? obj.PYTHON3 : '',
    CPP17: typeof obj.CPP17 === 'string' ? obj.CPP17 : '',
  };
}

export async function listProblems(): Promise<ProblemSummaryDTO[]> {
  const problems = await prisma.problem.findMany({
    select: {
      id: true,
      slug: true,
      title: true,
      difficulty: true,
      timeLimitMs: true,
      memoryLimitMb: true,
      supportedLanguages: true,
    },
    orderBy: [{ difficulty: 'asc' }, { title: 'asc' }],
  });

  return problems;
}

export async function getPublicProblemBySlug(
  slug: string,
): Promise<PublicProblemDTO> {
  const problem = await prisma.problem.findUnique({
    where: { slug },
    select: {
      id: true,
      slug: true,
      title: true,
      difficulty: true,
      statement: true,
      inputFormat: true,
      outputFormat: true,
      constraints: true,
      timeLimitMs: true,
      memoryLimitMb: true,
      supportedLanguages: true,
      starterCode: true,
      examples: true,
      testCases: {
        where: { isHidden: false },
        orderBy: { orderIndex: 'asc' },
        select: {
          orderIndex: true,
          input: true,
          expectedOutput: true,
        },
      },
    },
  });

  if (!problem) {
    throw new AppError(404, 'PROBLEM_NOT_FOUND', 'Problem not found');
  }

  const sampleTestCases: PublicTestCaseDTO[] = problem.testCases.map((tc) => ({
    orderIndex: tc.orderIndex,
    input: tc.input,
    expectedOutput: tc.expectedOutput,
  }));

  return {
    id: problem.id,
    slug: problem.slug,
    title: problem.title,
    difficulty: problem.difficulty,
    statement: problem.statement,
    inputFormat: problem.inputFormat,
    outputFormat: problem.outputFormat,
    constraints: problem.constraints,
    timeLimitMs: problem.timeLimitMs,
    memoryLimitMb: problem.memoryLimitMb,
    supportedLanguages: problem.supportedLanguages,
    starterCode: parseStarterCode(problem.starterCode),
    examples: parseExamples(problem.examples),
    sampleTestCases,
  };
}
