/**
 * Opt-in live Judge0 CE smoke test for Python 3 and C++17.
 *
 * Usage (requires an isolated Judge0 instance):
 *   JUDGE0_BASE_URL="http://127.0.0.1:2358" \
 *   JUDGE0_API_KEY="your-token" \
 *   JUDGE0_PYTHON_LANG_ID=71 \
 *   JUDGE0_CPP_LANG_ID=54 \
 *   npx tsx scripts/judge0-smoke.ts
 */

import { Judge0Provider } from '../apps/api/src/services/judge/judge0.provider.js';
import type { Language, Verdict } from '@code-battle-arena/shared';

interface SmokeCase {
  name: string;
  language: Language;
  code: string;
  stdin: string;
  expectedOutput: string;
  expectedVerdict: Verdict;
}

const SMOKE_CASES: SmokeCase[] = [
  {
    name: 'Python 3 AC',
    language: 'PYTHON3',
    code: 'a, b = map(int, input().split())\nprint(a + b)\n',
    stdin: '2 3\n',
    expectedOutput: '5',
    expectedVerdict: 'ACCEPTED',
  },
  {
    name: 'Python 3 WA',
    language: 'PYTHON3',
    code: 'print(999)\n',
    stdin: '2 3\n',
    expectedOutput: '5',
    expectedVerdict: 'WRONG_ANSWER',
  },
  {
    name: 'Python 3 RE',
    language: 'PYTHON3',
    code: 'raise RuntimeError("boom")\n',
    stdin: '',
    expectedOutput: '',
    expectedVerdict: 'RUNTIME_ERROR',
  },
  {
    name: 'Python 3 TLE',
    language: 'PYTHON3',
    code: 'while True:\n    pass\n',
    stdin: '',
    expectedOutput: '',
    expectedVerdict: 'TIME_LIMIT_EXCEEDED',
  },
  {
    name: 'Python 3 outbound network blocked',
    language: 'PYTHON3',
    code: [
      'import socket',
      'try:',
      '    socket.create_connection(("1.1.1.1", 443), timeout=1)',
      '    print("NETWORK_OPEN")',
      'except OSError:',
      '    print("BLOCKED")',
    ].join('\n'),
    stdin: '',
    expectedOutput: 'BLOCKED',
    expectedVerdict: 'ACCEPTED',
  },
  {
    name: 'C++17 AC',
    language: 'CPP17',
    code: '#include <iostream>\nint main(){int a,b;if(std::cin>>a>>b)std::cout<<(a+b);return 0;}\n',
    stdin: '4 6\n',
    expectedOutput: '10',
    expectedVerdict: 'ACCEPTED',
  },
  {
    name: 'C++17 CE',
    language: 'CPP17',
    code: 'int main() { this_is_not_valid_cpp }\n',
    stdin: '',
    expectedOutput: '',
    expectedVerdict: 'COMPILATION_ERROR',
  },
];

async function main() {
  const baseUrl = process.env['JUDGE0_BASE_URL'];
  if (!baseUrl) {
    console.error('Missing JUDGE0_BASE_URL. This smoke test is opt-in and requires a live isolated Judge0 instance.');
    process.exit(1);
  }

  const apiKey = process.env['JUDGE0_API_KEY'];
  const authHeader = process.env['JUDGE0_AUTH_HEADER'] ?? 'X-Auth-Token';
  const pythonLangId = Number(process.env['JUDGE0_PYTHON_LANG_ID'] ?? '71');
  const cppLangId = Number(process.env['JUDGE0_CPP_LANG_ID'] ?? '54');

  // Verify language IDs exist on target Judge0 instance
  const headers: Record<string, string> = {};
  if (apiKey) headers[authHeader] = apiKey;

  const langRes = await fetch(`${baseUrl.replace(/\/+$/, '')}/languages`, {
    headers,
    signal: AbortSignal.timeout(10_000),
  });
  if (!langRes.ok) {
    throw new Error(`GET /languages failed with HTTP ${langRes.status}`);
  }
  const langs = (await langRes.json()) as Array<{ id: number; name: string }>;
  const pyInfo = langs.find((l) => l.id === pythonLangId);
  const cppInfo = langs.find((l) => l.id === cppLangId);
  console.log('Target Judge0 languages:', {
    python: pyInfo ?? `MISSING id=${pythonLangId}`,
    cpp: cppInfo ?? `MISSING id=${cppLangId}`,
  });
  if (!pyInfo || !cppInfo) {
    throw new Error('Configured Python 3 or C++17 language ID not found on Judge0 instance.');
  }

  const provider = new Judge0Provider({
    baseUrl,
    apiKey,
    authHeader,
    pythonLangId,
    cppLangId,
  });

  let failed = 0;
  for (const tc of SMOKE_CASES) {
    const res = await provider.executeBatch({
      language: tc.language,
      code: tc.code,
      testCases: [
        {
          orderIndex: 0,
          input: tc.stdin,
          expectedOutput: tc.expectedOutput,
          isHidden: false,
        },
      ],
      timeLimitMs: 1000,
      memoryLimitMb: 256,
      timeoutMs: 15_000,
    });
    const ok = res.verdict === tc.expectedVerdict;
    if (!ok) failed++;
    console.log(
      `${ok ? 'PASS' : 'FAIL'} | ${tc.name} | expected=${tc.expectedVerdict} actual=${res.verdict}`,
    );
  }

  if (failed > 0) {
    console.error(`${failed}/${SMOKE_CASES.length} smoke checks failed.`);
    process.exit(1);
  }
  console.log(`All ${SMOKE_CASES.length} Judge0 smoke checks passed.`);
}

main().catch((err) => {
  console.error('Judge0 smoke test failed:', err);
  process.exit(1);
});
