import { Difficulty, Language, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface SeedTestCase {
  orderIndex: number;
  input: string;
  expectedOutput: string;
  isHidden: boolean;
  points: number;
}

interface SeedProblem {
  title: string;
  slug: string;
  difficulty: Difficulty;
  statement: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  supportedLanguages: Language[];
  starterCode: Record<Language, string>;
  examples: Array<{ input: string; output: string; explanation?: string }>;
  testCases: SeedTestCase[];
}

export const SEED_PROBLEMS: SeedProblem[] = [
  {
    title: 'Sum of Even Squares',
    slug: 'sum-of-even-squares',
    difficulty: Difficulty.EASY,
    statement:
      'Given a list of integers, compute the sum of the squares of all even numbers in the list. If there are no even numbers, output 0.',
    inputFormat:
      'The first line contains an integer n (1 <= n <= 10^5).\nThe second line contains n space-separated integers a_i (-10^4 <= a_i <= 10^4).',
    outputFormat:
      'Output a single integer representing the sum of squares of all even integers.',
    constraints:
      '1 <= n <= 100000\n-10000 <= a_i <= 10000\nThe result fits within a signed 64-bit integer.',
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    supportedLanguages: [Language.PYTHON3, Language.CPP17],
    starterCode: {
      PYTHON3: `import sys

def solve() -> None:
    data = sys.stdin.read().split()
    if not data:
        return
    n = int(data[0])
    nums = [int(x) for x in data[1:1 + n]]
    # Write your solution here
    print(0)

if __name__ == "__main__":
    solve()
`,
      CPP17: `#include <iostream>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    if (!(cin >> n)) return 0;
    long long ans = 0;
    for (int i = 0; i < n; ++i) {
        long long x;
        cin >> x;
        // Write your solution here
        (void)x;
    }
    cout << ans << "\\n";
    return 0;
}
`,
    },
    examples: [
      {
        input: '5\n1 2 3 4 5',
        output: '20',
        explanation: 'Even numbers are 2 and 4. 2^2 + 4^2 = 4 + 16 = 20.',
      },
      {
        input: '3\n1 3 5',
        output: '0',
        explanation: 'No even numbers are present, so the sum is 0.',
      },
    ],
    testCases: [
      { orderIndex: 0, input: '5\n1 2 3 4 5', expectedOutput: '20', isHidden: false, points: 1 },
      { orderIndex: 1, input: '3\n1 3 5', expectedOutput: '0', isHidden: false, points: 1 },
      { orderIndex: 2, input: '1\n0', expectedOutput: '0', isHidden: true, points: 1 },
      { orderIndex: 3, input: '4\n-2 -4 3 6', expectedOutput: '56', isHidden: true, points: 1 },
      { orderIndex: 4, input: '2\n10000 -10000', expectedOutput: '200000000', isHidden: true, points: 1 },
      { orderIndex: 5, input: '6\n2 2 2 2 2 2', expectedOutput: '24', isHidden: true, points: 1 },
      { orderIndex: 6, input: '5\n-1 -3 -5 -7 -9', expectedOutput: '0', isHidden: true, points: 1 },
    ],
  },
  {
    title: 'Balanced Brackets Check',
    slug: 'balanced-brackets-check',
    difficulty: Difficulty.EASY,
    statement:
      'Determine whether a given string containing only the characters "(", ")", "[", "]", "{", and "}" is properly balanced. A string is balanced if every opening bracket is closed by the same type of bracket in the correct nesting order.',
    inputFormat: 'A single line containing a non-empty string s of bracket characters.',
    outputFormat: 'Output YES if the bracket sequence is balanced, or NO otherwise.',
    constraints: '1 <= |s| <= 100000\nCharacters are strictly in ()[]{}.',
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    supportedLanguages: [Language.PYTHON3, Language.CPP17],
    starterCode: {
      PYTHON3: `import sys

def solve() -> None:
    s = sys.stdin.read().strip()
    if not s:
        print("YES")
        return
    # Write your solution here
    print("NO")

if __name__ == "__main__":
    solve()
`,
      CPP17: `#include <iostream>
#include <string>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    string s;
    if (!(cin >> s)) return 0;
    // Write your solution here
    cout << "NO\\n";
    return 0;
}
`,
    },
    examples: [
      {
        input: '({[]})',
        output: 'YES',
        explanation: 'Every bracket opens and closes in proper LIFO order.',
      },
      {
        input: '([)]',
        output: 'NO',
        explanation: 'The parentheses and square brackets overlap incorrectly.',
      },
      {
        input: '((()))[]{}',
        output: 'YES',
      },
    ],
    testCases: [
      { orderIndex: 0, input: '({[]})', expectedOutput: 'YES', isHidden: false, points: 1 },
      { orderIndex: 1, input: '([)]', expectedOutput: 'NO', isHidden: false, points: 1 },
      { orderIndex: 2, input: '((()))[]{}', expectedOutput: 'YES', isHidden: false, points: 1 },
      { orderIndex: 3, input: '(', expectedOutput: 'NO', isHidden: true, points: 1 },
      { orderIndex: 4, input: ')', expectedOutput: 'NO', isHidden: true, points: 1 },
      { orderIndex: 5, input: '{[()()]()}', expectedOutput: 'YES', isHidden: true, points: 1 },
      { orderIndex: 6, input: '{{{{[[[[]]]]}}}}', expectedOutput: 'YES', isHidden: true, points: 1 },
      { orderIndex: 7, input: '{[}]', expectedOutput: 'NO', isHidden: true, points: 1 },
    ],
  },
  {
    title: 'Longest Unique Window',
    slug: 'longest-unique-window',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Given a string s of lowercase English letters, find the length of the longest contiguous substring that contains no duplicate characters.',
    inputFormat: 'A single line containing a string s.',
    outputFormat: 'Output a single integer: the maximum length of a substring with all distinct characters.',
    constraints: '1 <= |s| <= 200000\ns consists of lowercase English letters (a-z).',
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    supportedLanguages: [Language.PYTHON3, Language.CPP17],
    starterCode: {
      PYTHON3: `import sys

def solve() -> None:
    s = sys.stdin.read().strip()
    if not s:
        print(0)
        return
    # Write your solution here
    print(0)

if __name__ == "__main__":
    solve()
`,
      CPP17: `#include <iostream>
#include <string>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    string s;
    if (!(cin >> s)) return 0;
    // Write your solution here
    cout << 0 << "\\n";
    return 0;
}
`,
    },
    examples: [
      {
        input: 'abcabcbb',
        output: '3',
        explanation: 'The longest unique substring is "abc", which has length 3.',
      },
      {
        input: 'bbbbb',
        output: '1',
        explanation: 'Every character repeats, so the longest unique substring has length 1.',
      },
    ],
    testCases: [
      { orderIndex: 0, input: 'abcabcbb', expectedOutput: '3', isHidden: false, points: 1 },
      { orderIndex: 1, input: 'bbbbb', expectedOutput: '1', isHidden: false, points: 1 },
      { orderIndex: 2, input: 'pwwkew', expectedOutput: '3', isHidden: true, points: 1 },
      { orderIndex: 3, input: 'abcdefghijklmnopqrstuvwxyz', expectedOutput: '26', isHidden: true, points: 1 },
      { orderIndex: 4, input: 'a', expectedOutput: '1', isHidden: true, points: 1 },
      { orderIndex: 5, input: 'abba', expectedOutput: '2', isHidden: true, points: 1 },
      { orderIndex: 6, input: 'dvdf', expectedOutput: '3', isHidden: true, points: 1 },
      { orderIndex: 7, input: 'anviaj', expectedOutput: '5', isHidden: true, points: 1 },
    ],
  },
  {
    title: 'Minimum Meeting Rooms',
    slug: 'minimum-meeting-rooms',
    difficulty: Difficulty.MEDIUM,
    statement:
      'Given n meeting intervals [start, end) where a meeting occupies the room strictly before its end time, compute the minimum number of conference rooms required so that no two overlapping meetings share a room. A meeting ending at time t and another starting at time t may reuse the same room.',
    inputFormat:
      'The first line contains an integer n (1 <= n <= 10^5).\nEach of the next n lines contains two space-separated integers start and end (0 <= start < end <= 10^9).',
    outputFormat: 'Output a single integer: the minimum number of rooms required.',
    constraints: '1 <= n <= 100000\n0 <= start < end <= 1000000000',
    timeLimitMs: 2000,
    memoryLimitMb: 256,
    supportedLanguages: [Language.PYTHON3, Language.CPP17],
    starterCode: {
      PYTHON3: `import sys

def solve() -> None:
    data = sys.stdin.read().split()
    if not data:
        return
    n = int(data[0])
    intervals = [
        (int(data[1 + 2 * i]), int(data[2 + 2 * i]))
        for i in range(n)
    ]
    # Write your solution here
    print(0)

if __name__ == "__main__":
    solve()
`,
      CPP17: `#include <iostream>
#include <utility>
#include <vector>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    int n;
    if (!(cin >> n)) return 0;
    vector<pair<int, int>> intervals(n);
    for (int i = 0; i < n; ++i) {
        cin >> intervals[i].first >> intervals[i].second;
    }
    // Write your solution here
    cout << 0 << "\\n";
    return 0;
}
`,
    },
    examples: [
      {
        input: '3\n0 30\n5 10\n15 20',
        output: '2',
        explanation: 'At time 5, [0, 30) and [5, 10) overlap, requiring 2 rooms.',
      },
      {
        input: '2\n0 10\n10 20',
        output: '1',
        explanation: 'The second meeting starts right as the first ends, so 1 room suffices.',
      },
    ],
    testCases: [
      { orderIndex: 0, input: '3\n0 30\n5 10\n15 20', expectedOutput: '2', isHidden: false, points: 1 },
      { orderIndex: 1, input: '2\n0 10\n10 20', expectedOutput: '1', isHidden: false, points: 1 },
      { orderIndex: 2, input: '1\n100 200', expectedOutput: '1', isHidden: true, points: 1 },
      { orderIndex: 3, input: '4\n1 10\n2 10\n3 10\n4 10', expectedOutput: '4', isHidden: true, points: 1 },
      { orderIndex: 4, input: '5\n0 5\n5 10\n10 15\n15 20\n20 25', expectedOutput: '1', isHidden: true, points: 1 },
      { orderIndex: 5, input: '4\n0 10\n5 15\n10 20\n15 25', expectedOutput: '2', isHidden: true, points: 1 },
      { orderIndex: 6, input: '5\n2 15\n36 45\n9 29\n16 23\n4 9', expectedOutput: '2', isHidden: true, points: 1 },
      { orderIndex: 7, input: '3\n0 1000000000\n500000000 1000000000\n999999999 1000000000', expectedOutput: '3', isHidden: true, points: 1 },
    ],
  },
];

async function seed() {
  for (const item of SEED_PROBLEMS) {
    const problem = await prisma.problem.upsert({
      where: { slug: item.slug },
      update: {
        title: item.title,
        difficulty: item.difficulty,
        statement: item.statement,
        inputFormat: item.inputFormat,
        outputFormat: item.outputFormat,
        constraints: item.constraints,
        timeLimitMs: item.timeLimitMs,
        memoryLimitMb: item.memoryLimitMb,
        supportedLanguages: item.supportedLanguages,
        starterCode: item.starterCode,
        examples: item.examples,
      },
      create: {
        title: item.title,
        slug: item.slug,
        difficulty: item.difficulty,
        statement: item.statement,
        inputFormat: item.inputFormat,
        outputFormat: item.outputFormat,
        constraints: item.constraints,
        timeLimitMs: item.timeLimitMs,
        memoryLimitMb: item.memoryLimitMb,
        supportedLanguages: item.supportedLanguages,
        starterCode: item.starterCode,
        examples: item.examples,
      },
    });

    for (const tc of item.testCases) {
      await prisma.testCase.upsert({
        where: {
          problemId_orderIndex: {
            problemId: problem.id,
            orderIndex: tc.orderIndex,
          },
        },
        update: {
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden,
          points: tc.points,
        },
        create: {
          problemId: problem.id,
          orderIndex: tc.orderIndex,
          input: tc.input,
          expectedOutput: tc.expectedOutput,
          isHidden: tc.isHidden,
          points: tc.points,
        },
      });
    }
  }

  console.log(`Seeded ${SEED_PROBLEMS.length} problems idempotently.`);
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
