import {
  BookOpen,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { Button } from './ui/Button';
import { Logo } from './ui/Logo';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/problems', label: 'Problems', icon: BookOpen },
  { to: '/history', label: 'History', icon: History },
  { to: '/profile', label: 'Profile', icon: UserIcon },
  { to: '/settings', label: 'Settings', icon: Settings },
  { to: '/admin', label: 'Admin', icon: Shield, adminOnly: true },
];

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);

  const handleLogout = async () => {
    setMenuOpen(false);
    navigate('/', { replace: true });
    await logout();
  };

  // Close drawer automatically after route change.
  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  // Escape-to-close, focus management, and background scroll lock.
  useEffect(() => {
    if (!menuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => closeRef.current?.focus(), 10);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [menuOpen]);

  const visibleItems = NAV_ITEMS.filter(
    (item) => !item.adminOnly || user?.role === 'ADMIN',
  );

  const isActivePath = (to: string) =>
    location.pathname === to || location.pathname.startsWith(`${to}/`);

  const userInitial = user?.username.slice(0, 1).toUpperCase() ?? '?';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <Logo to={user ? '/dashboard' : '/'} />

          {user ? (
            <>
              {/* Desktop Navigation (preserved) */}
              <nav
                className="hidden shrink-0 items-center gap-1 sm:flex md:gap-2"
                aria-label="Primary navigation"
              >
                {visibleItems.map((item) => {
                  const active = isActivePath(item.to);
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={active ? 'page' : undefined}
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        className={`px-2.5 text-xs ${
                          active
                            ? 'bg-accent/15 text-white'
                            : item.adminOnly
                              ? 'text-accent'
                              : ''
                        }`}
                      >
                        {item.label}
                      </Button>
                    </Link>
                  );
                })}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleLogout}
                  type="button"
                  aria-label="Sign out"
                  className="ml-1 px-3"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Sign out</span>
                </Button>
              </nav>

              {/* Mobile Menu Trigger (< 640px) */}
              <button
                ref={triggerRef}
                type="button"
                aria-label="Open navigation menu"
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-drawer"
                onClick={() => setMenuOpen(true)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface text-slate-200 transition hover:border-slate-600 hover:text-white sm:hidden"
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
            </>
          ) : (
            <nav
              className="flex shrink-0 items-center gap-1.5 sm:gap-2"
              aria-label="Primary navigation"
            >
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/signup">
                <Button variant="primary" size="sm">
                  Create account
                </Button>
              </Link>
            </nav>
          )}
        </div>
      </header>

      {/* Mobile Slide-Out Navigation Drawer */}
      {user && menuOpen && (
        <div
          className="fixed inset-0 z-50 sm:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          id="mobile-nav-drawer"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            aria-hidden="true"
            onClick={() => {
              setMenuOpen(false);
              triggerRef.current?.focus();
            }}
          />

          <aside className="fixed inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col border-l border-border-subtle bg-surface shadow-2xl transition-transform">
            <div className="flex h-16 items-center justify-between border-b border-border-subtle px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <div
                  aria-hidden="true"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-accent/40 bg-accent-muted font-mono text-xs font-semibold text-accent"
                >
                  {userInitial}
                </div>
                <span className="truncate font-mono text-sm font-medium text-white">
                  {user.username}
                </span>
              </div>
              <button
                ref={closeRef}
                type="button"
                aria-label="Close navigation menu"
                onClick={() => {
                  setMenuOpen(false);
                  triggerRef.current?.focus();
                }}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border-subtle text-slate-300 transition hover:bg-surface-elevated hover:text-white"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <nav
              aria-label="Mobile navigation"
              className="flex-1 overflow-y-auto px-3 py-4"
            >
              <ul className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active = isActivePath(item.to);
                  return (
                    <li key={item.to}>
                      <Link
                        to={item.to}
                        aria-current={active ? 'page' : undefined}
                        onClick={() => setMenuOpen(false)}
                        className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition ${
                          active
                            ? 'border border-accent/30 bg-accent/15 text-white'
                            : item.adminOnly
                              ? 'text-accent hover:bg-surface-elevated'
                              : 'text-slate-300 hover:bg-surface-elevated hover:text-white'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>

            <div className="border-t border-border-subtle p-3">
              <Button
                variant="secondary"
                size="sm"
                type="button"
                onClick={handleLogout}
                className="w-full justify-center"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign out
              </Button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
