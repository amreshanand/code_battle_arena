import { afterEach, describe, expect, it, vi } from 'vitest';
import { JudgeProviderError } from '../services/judge/judge.interface.js';
import { JudgeQueue } from '../services/judge/judge.queue.js';
import { Judge0Provider } from '../services/judge/judge0.provider.js';
import { MockJudgeProvider } from '../services/judge/mock.provider.js';
import { normalizeOutput, outputsMatch } from '../services/judge/outputCompare.js';

const sampleCases = [
  { orderIndex: 0, input: '5\n1 2 3 4 5', expectedOutput: '20', isHidden: false },
  { orderIndex: 1, input: '3\n1 3 5', expectedOutput: '0', isHidden: false },
  { orderIndex: 2, input: '1\n0', expectedOutput: '0', isHidden: true },
];

describe('outputCompare', () => {
  it('normalizes CRLF, trailing spaces, and trailing blank lines', () => {
    expect(normalizeOutput('20  \r\n30\t\r\n\r\n')).toBe('20\n30');
    expect(outputsMatch('20   \r\n', '20')).toBe(true);
    expect(outputsMatch('21', '20')).toBe(false);
  });
});

describe('MockJudgeProvider', () => {
  const provider = new MockJudgeProvider();

  it('returns AC, WA, CE, RE, TLE, MLE, PARTIAL, and OUTAGE deterministically', async () => {
    const base = {
      language: 'PYTHON3' as const,
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      testCases: sampleCases,
      timeoutMs: 5000,
    };

    const ac = await provider.executeBatch({ ...base, code: '# __MOCK:AC__' });
    expect(ac.verdict).toBe('ACCEPTED');
    expect(ac.passed).toBe(3);

    const wa = await provider.executeBatch({ ...base, code: '# __MOCK:WA__' });
    expect(wa.verdict).toBe('WRONG_ANSWER');
    expect(wa.passed).toBe(0);

    const ce = await provider.executeBatch({ ...base, code: '# __MOCK:CE__' });
    expect(ce.verdict).toBe('COMPILATION_ERROR');
    expect(ce.errorMessage).toContain('compilation');

    const re = await provider.executeBatch({ ...base, code: '# __MOCK:RE__' });
    expect(re.verdict).toBe('RUNTIME_ERROR');

    const tle = await provider.executeBatch({ ...base, code: '# __MOCK:TLE__' });
    expect(tle.verdict).toBe('TIME_LIMIT_EXCEEDED');

    const mle = await provider.executeBatch({ ...base, code: '# __MOCK:MLE__' });
    expect(mle.verdict).toBe('MEMORY_LIMIT_EXCEEDED');

    const partial = await provider.executeBatch({
      ...base,
      code: '# __MOCK:PARTIAL:2__',
    });
    expect(partial.verdict).toBe('WRONG_ANSWER');
    expect(partial.passed).toBe(2);

    await expect(
      provider.executeBatch({ ...base, code: '# __MOCK:OUTAGE__' }),
    ).rejects.toBeInstanceOf(JudgeProviderError);
  });
});

describe('Judge0Provider', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends base64 batch payload with network disabled and decodes verdicts', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            stdout: Buffer.from('20\n', 'utf8').toString('base64'),
            stderr: null,
            compile_output: null,
            time: '0.02',
            memory: 4096,
            status: { id: 3, description: 'Accepted' },
          },
          {
            stdout: Buffer.from('99\n', 'utf8').toString('base64'),
            stderr: null,
            compile_output: null,
            time: '0.03',
            memory: 4200,
            status: { id: 4, description: 'Wrong Answer' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = new Judge0Provider({
      baseUrl: 'https://judge0.example.test',
      apiKey: 'secret-token',
      authHeader: 'X-Auth-Token',
      pythonLangId: 71,
      cppLangId: 54,
    });

    const res = await provider.executeBatch({
      language: 'PYTHON3',
      code: 'print(20)',
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      testCases: sampleCases.slice(0, 2),
      timeoutMs: 5000,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(String(url)).toContain('/submissions/batch?base64_encoded=true&wait=true');
    const body = JSON.parse(String(init?.body)) as {
      submissions: Array<{ enable_network: boolean; language_id: number }>;
    };
    expect(body.submissions[0]?.enable_network).toBe(false);
    expect(body.submissions[0]?.language_id).toBe(71);
    expect((body.submissions[0] as Record<string, unknown>).expected_output).toBe(
      Buffer.from('20', 'utf8').toString('base64'),
    );

    expect(res.verdict).toBe('WRONG_ANSWER');
    expect(res.passed).toBe(1);
    expect(res.total).toBe(2);
    expect(res.executionTimeMs).toBe(30);
    expect(res.memoryKb).toBe(4200);
  });

  it('omits expected_output from Judge0 payload when expectedOutput is empty (custom stdin)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            stdout: Buffer.from('42\n', 'utf8').toString('base64'),
            stderr: null,
            compile_output: null,
            time: '0.01',
            memory: 3500,
            status: { id: 3, description: 'Accepted' },
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = new Judge0Provider({
      baseUrl: 'https://judge0.example.test',
      authHeader: 'X-Auth-Token',
      pythonLangId: 71,
      cppLangId: 54,
    });

    const res = await provider.executeBatch({
      language: 'PYTHON3',
      code: 'print(input())',
      timeLimitMs: 2000,
      memoryLimitMb: 256,
      testCases: [
        { orderIndex: 0, input: '42', expectedOutput: '', isHidden: false },
      ],
      timeoutMs: 5000,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    const body = JSON.parse(String(init?.body)) as {
      submissions: Array<Record<string, unknown>>;
    };
    expect('expected_output' in body.submissions[0]!).toBe(false);
    expect(body.submissions[0]?.enable_network).toBe(false);
    expect(res.cases[0]?.stdout).toBe('42\n');
    expect(res.executionTimeMs).toBe(10);
    expect(res.memoryKb).toBe(3500);
  });

  it('throws retryable error on HTTP 503 and non-retryable on malformed JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('unavailable', { status: 503 }),
    );
    const provider = new Judge0Provider({
      baseUrl: 'https://judge0.example.test',
      authHeader: 'X-Auth-Token',
      pythonLangId: 71,
      cppLangId: 54,
    });

    await expect(
      provider.executeBatch({
        language: 'CPP17',
        code: 'int main(){}',
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        testCases: sampleCases.slice(0, 1),
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({ retryable: true });

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
    );
    await expect(
      provider.executeBatch({
        language: 'CPP17',
        code: 'int main(){}',
        timeLimitMs: 2000,
        memoryLimitMb: 256,
        testCases: sampleCases.slice(0, 1),
        timeoutMs: 5000,
      }),
    ).rejects.toMatchObject({ retryable: false });
  });
});

describe('JudgeQueue', () => {
  it('enforces concurrency, deduplicates keys, and rejects when queue is full', async () => {
    const queue = new JudgeQueue({ concurrency: 1, maxQueueSize: 1 });
    let releaseFirst!: () => void;
    const firstDone = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    expect(queue.enqueue('sub_1', () => firstDone)).toBe(true);
    expect(queue.enqueue('sub_1', async () => {})).toBe(false); // duplicate ignored
    expect(queue.enqueue('sub_2', async () => {})).toBe(true); // fills pending=1
    expect(() => queue.enqueue('sub_3', async () => {})).toThrow(/queue/i);

    releaseFirst();
    await queue.waitForIdle();
    expect(queue.active).toBe(0);
    expect(queue.size).toBe(0);
  });
});
