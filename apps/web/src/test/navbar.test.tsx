import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Navbar } from '../components/Navbar';

const mockLogout = vi.fn();
let mockRole: 'USER' | 'ADMIN' = 'USER';

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    user: {
      id: 'u1',
      username: 'mobile_coder',
      email: 'mobile@example.com',
      role: mockRole,
    },
    logout: mockLogout,
  }),
}));

function renderNavbar(initialPath = '/problems') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Navbar />
    </MemoryRouter>,
  );
}

describe('Navbar Mobile Navigation Drawer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRole = 'USER';
    document.body.style.overflow = '';
  });

  it('opens drawer, locks scroll, highlights active route, hides Admin for USER, and closes on Escape', () => {
    renderNavbar('/problems');

    const trigger = screen.getByRole('button', {
      name: 'Open navigation menu',
    });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(trigger);

    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    const nav = within(drawer);
    expect(nav.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Problems' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(nav.getByRole('link', { name: 'History' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Profile' })).toBeInTheDocument();
    expect(nav.getByRole('link', { name: 'Settings' })).toBeInTheDocument();
    expect(
      nav.queryByRole('link', { name: 'Admin' }),
    ).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(
      screen.queryByRole('dialog', { name: 'Navigation menu' }),
    ).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('shows Admin link for ADMIN users and calls logout on Sign out', () => {
    mockRole = 'ADMIN';
    renderNavbar('/admin');

    fireEvent.click(
      screen.getByRole('button', { name: 'Open navigation menu' }),
    );
    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    const nav = within(drawer);

    expect(nav.getByRole('link', { name: 'Admin' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    fireEvent.click(nav.getByRole('button', { name: 'Sign out' }));
    expect(mockLogout).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('dialog', { name: 'Navigation menu' }),
    ).not.toBeInTheDocument();
  });
});
