import { LogOut } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/AuthContext';
import { Button } from './ui/Button';
import { Logo } from './ui/Logo';

export function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    navigate('/', { replace: true });
    await logout();
  };

  return (
    <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Logo to={user ? '/dashboard' : '/'} />
        <nav
          className="flex shrink-0 items-center gap-1 sm:gap-2"
          aria-label="Primary navigation"
        >
          {user ? (
            <>
              <Link to="/dashboard" className="hidden sm:inline-flex">
                <Button variant="ghost" size="sm">
                  Dashboard
                </Button>
              </Link>
              <Link to="/problems">
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-[11px] sm:px-3 sm:text-xs"
                >
                  Problems
                </Button>
              </Link>
              <Link to="/history">
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-[11px] sm:px-3 sm:text-xs"
                >
                  History
                </Button>
              </Link>
              <Link to="/profile">
                <Button
                  variant="ghost"
                  size="sm"
                  className="px-2 text-[11px] sm:px-3 sm:text-xs"
                >
                  Profile
                </Button>
              </Link>
              <Link to="/settings" className="hidden sm:inline-flex">
                <Button variant="ghost" size="sm">
                  Settings
                </Button>
              </Link>
              {user.role === 'ADMIN' && (
                <Link to="/admin">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="px-2 text-[11px] text-accent sm:px-3 sm:text-xs"
                  >
                    Admin
                  </Button>
                </Link>
              )}
              <Button
                variant="secondary"
                size="sm"
                onClick={handleLogout}
                type="button"
                aria-label="Sign out"
                className="px-2 sm:px-3"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Sign out</span>
              </Button>
            </>
          ) : (
            <>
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
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
