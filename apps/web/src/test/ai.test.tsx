import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AiTutorWidget } from '../components/ai/AiTutorWidget';
import { aiApi } from '../services/ai';

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    user: { id: 'u1', username: 'alice', email: 'a@example.com' },
  }),
}));

vi.mock('../features/preferences/usePreferences', () => ({
  usePreferences: () => ({
    preferences: { preferredLanguage: 'PYTHON3' },
  }),
}));

vi.mock('../services/ai', () => ({
  aiApi: {
    askTutor: vi.fn(),
  },
}));

describe('AiTutorWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('hides itself completely on /battle/:matchId routes for fairness', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/battle/match123']}>
        <AiTutorWidget />
      </MemoryRouter>,
    );
    expect(container.firstChild).toBeNull();
  });

  it('opens on practice pages and sends a question to the AI tutor API', async () => {
    vi.mocked(aiApi.askTutor).mockResolvedValue({
      reply: 'Try using a hash map for O(n) lookups.',
      provider: 'mock',
    });

    render(
      <MemoryRouter initialEntries={['/problems?slug=sum-of-even-squares']}>
        <AiTutorWidget />
      </MemoryRouter>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /open ai tutor/i }));
    await user.click(screen.getByRole('button', { name: /give me a hint/i }));

    await waitFor(() => {
      expect(aiApi.askTutor).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Give me a hint',
          problemSlug: 'sum-of-even-squares',
          language: 'PYTHON3',
        }),
      );
    });

    expect(
      await screen.findByText(/try using a hash map/i),
    ).toBeInTheDocument();
  });
});
