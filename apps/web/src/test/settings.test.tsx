import { DEFAULT_USER_PREFERENCES } from '@code-battle-arena/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PreferencesProvider } from '../features/preferences/PreferencesContext';
import { SettingsPage } from '../pages/SettingsPage';
import { preferencesApi } from '../services/preferences';

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      username: 'pref_user',
      email: 'pref_user@example.com',
      role: 'USER',
    },
    logout: vi.fn(),
  }),
}));

vi.mock('../services/preferences', () => ({
  preferencesApi: {
    get: vi.fn(),
    update: vi.fn(),
    reset: vi.fn(),
  },
}));

const mockedGet = vi.mocked(preferencesApi.get);
const mockedUpdate = vi.mocked(preferencesApi.update);
const mockedReset = vi.mocked(preferencesApi.reset);

function renderSettings() {
  return render(
    <MemoryRouter>
      <PreferencesProvider>
        <SettingsPage />
      </PreferencesProvider>
    </MemoryRouter>,
  );
}

describe('SettingsPage (User Preferences)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    document.documentElement.classList.remove('light', 'dark');
    document.documentElement.removeAttribute('data-reduced-motion');
    mockedGet.mockResolvedValue({
      preferences: { ...DEFAULT_USER_PREFERENCES, updatedAt: null },
    });
    mockedUpdate.mockImplementation(async (input) => ({
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        ...input,
        updatedAt: new Date().toISOString(),
      },
    }));
    mockedReset.mockResolvedValue({
      preferences: {
        ...DEFAULT_USER_PREFERENCES,
        updatedAt: new Date().toISOString(),
      },
    });
  });

  it('loads preferences, switches theme & reduced motion, and confirms reset', async () => {
    renderSettings();

    expect(
      await screen.findByRole('heading', { name: 'Appearance' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Code Editor' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Privacy' }),
    ).toBeInTheDocument();

    // Switch to LIGHT theme
    fireEvent.click(screen.getByRole('radio', { name: 'Light' }));
    await waitFor(() => {
      expect(mockedUpdate).toHaveBeenCalledWith({ theme: 'LIGHT' });
      expect(document.documentElement.classList.contains('light')).toBe(true);
    });

    // Enable reduced motion
    fireEvent.click(screen.getByRole('switch', { name: 'Reduced motion' }));
    await waitFor(() => {
      expect(mockedUpdate).toHaveBeenCalledWith({ reducedMotion: true });
      expect(
        document.documentElement.getAttribute('data-reduced-motion'),
      ).toBe('true');
    });

    // Reset with confirmation dialog
    fireEvent.click(screen.getByRole('button', { name: /Reset to defaults/i }));
    expect(
      screen.getByRole('dialog', { name: /Reset all preferences/i }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm reset' }));

    await waitFor(() => {
      expect(mockedReset).toHaveBeenCalledTimes(1);
    });
  });

  it('shows an error alert when saving fails', async () => {
    mockedUpdate.mockRejectedValueOnce(new Error('Server unavailable'));
    renderSettings();

    await screen.findByRole('heading', { name: 'Appearance' });
    fireEvent.click(screen.getByRole('radio', { name: 'C++17' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Server unavailable',
    );
  });
});
