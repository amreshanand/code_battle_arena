import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProblemsPage } from '../pages/ProblemsPage';
import { battleApi } from '../services/battle';

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      username: 'coder_one',
      email: 'coder@example.com',
      role: 'USER',
    },
    logout: vi.fn(),
  }),
}));

vi.mock('../services/battle', () => ({
  battleApi: {
    listProblems: vi.fn(),
    getProblemBySlug: vi.fn(),
  },
}));

const mockedList = vi.mocked(battleApi.listProblems);
const mockedDetail = vi.mocked(battleApi.getProblemBySlug);

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProblemsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('ProblemsPage (Practice Explorer)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedList.mockResolvedValue({
      problems: [
        {
          id: 'p1',
          slug: 'sum-even-squares',
          title: 'Sum of Even Squares',
          difficulty: 'EASY',
          timeLimitMs: 1000,
          memoryLimitMb: 256,
          supportedLanguages: ['PYTHON3', 'CPP17'],
        },
        {
          id: 'p2',
          slug: 'balanced-brackets',
          title: 'Balanced Brackets',
          difficulty: 'MEDIUM',
          timeLimitMs: 2000,
          memoryLimitMb: 256,
          supportedLanguages: ['PYTHON3', 'CPP17'],
        },
      ],
    });
    mockedDetail.mockImplementation(async (slug: string) => ({
      problem: {
        id: slug === 'sum-even-squares' ? 'p1' : 'p2',
        slug,
        title:
          slug === 'sum-even-squares'
            ? 'Sum of Even Squares'
            : 'Balanced Brackets',
        difficulty: slug === 'sum-even-squares' ? 'EASY' : 'MEDIUM',
        statement: `Statement for ${slug}`,
        inputFormat: 'Single line input',
        outputFormat: 'Single line output',
        constraints: '1 <= n <= 10^5',
        timeLimitMs: 1000,
        memoryLimitMb: 256,
        supportedLanguages: ['PYTHON3', 'CPP17'],
        starterCode: {
          PYTHON3: 'print("hello")',
          CPP17: 'int main() { return 0; }',
        },
        examples: [{ input: '3', output: '9', explanation: 'Sample note' }],
        sampleTestCases: [{ orderIndex: 0, input: '3', expectedOutput: '9' }],
      },
    }));
  });

  it('renders problems from API, filters by difficulty and search, and displays detail preview', async () => {
    renderPage();

    expect(
      await screen.findByText('Statement for sum-even-squares'),
    ).toBeInTheDocument();
    expect(screen.getByText('Balanced Brackets')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Medium' }));
    await waitFor(() => {
      expect(
        screen.getByText('Statement for balanced-brackets'),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText('Sum of Even Squares')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search problems'), {
      target: { value: 'does-not-exist' },
    });
    expect(
      screen.getByText('No problems match your current filters.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(
      await screen.findByText('Statement for sum-even-squares'),
    ).toBeInTheDocument();
  });

  it('renders an error state with retry button when problem loading fails', async () => {
    mockedList.mockRejectedValueOnce(new Error('Network down'));
    renderPage();

    expect(
      await screen.findByText('Unable to load problems right now.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Network down')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(
      await screen.findByText('Statement for sum-even-squares'),
    ).toBeInTheDocument();
  });
});
