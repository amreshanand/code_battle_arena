import { resetPasswordSchema } from '@code-battle-arena/shared';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Logo } from '../components/ui/Logo';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

export function ResetPasswordPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token')?.trim() ?? '');

  // Strip the raw reset token from the browser URL immediately after reading it
  // to reduce exposure via history, screenshots, extensions, or Referer headers.
  useEffect(() => {
    if (!searchParams.has('token')) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isTokenError =
    errorCode === 'INVALID_RESET_TOKEN' ||
    errorCode === 'RESET_TOKEN_EXPIRED' ||
    errorCode === 'RESET_TOKEN_USED';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);
    setErrorCode(null);

    const parsed = resetPasswordSchema.safeParse({ token, newPassword });
    const nextErrors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
    }
    if (newPassword !== confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match';
    }
    if (Object.keys(nextErrors).length > 0 || !parsed.success) {
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authApi.resetPassword(parsed.data);
      setSuccessMessage(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorCode(err.code);
        setFormError(err.message);
      } else {
        setFormError(
          'Unable to reset your password right now. Please try again.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <div className="px-4 py-6 sm:px-6">
        <Logo to="/" />
      </div>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md rounded-lg border border-border-strong bg-surface p-8">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Set a new password
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Choose a strong password to secure your account. All existing
            sessions will be signed out.
          </p>

          {!token ? (
            <div
              role="alert"
              className="mt-6 rounded-md border border-danger/40 bg-danger/10 p-4 text-sm text-red-300"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                  aria-hidden="true"
                />
                <div className="space-y-3">
                  <p>
                    This password reset link is missing a token or is invalid.
                  </p>
                  <Link
                    to="/forgot-password"
                    className="inline-block text-xs font-medium text-accent hover:text-blue-400"
                  >
                    Request a new reset link
                  </Link>
                </div>
              </div>
            </div>
          ) : successMessage ? (
            <div
              role="status"
              className="mt-6 rounded-md border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-200"
            >
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                  aria-hidden="true"
                />
                <div className="space-y-3">
                  <p>{successMessage}</p>
                  <Link
                    to="/login"
                    className="inline-flex rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-500"
                  >
                    Sign in
                  </Link>
                </div>
              </div>
            </div>
          ) : (
            <>
              {formError && (
                <div
                  role="alert"
                  className="mt-5 rounded-md border border-danger/40 bg-danger/10 px-3.5 py-2.5 text-sm text-red-300"
                >
                  <p>{formError}</p>
                  {isTokenError && (
                    <Link
                      to="/forgot-password"
                      className="mt-2 inline-block text-xs font-medium text-accent hover:text-blue-400"
                    >
                      Request a new reset link
                    </Link>
                  )}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                <Input
                  label="New password"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Create a strong password"
                  helperText="Minimum 8 characters with uppercase, lowercase, and a number."
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  error={fieldErrors.newPassword}
                  required
                />

                <Input
                  label="Confirm new password"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter your new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  error={fieldErrors.confirmPassword}
                  required
                />

                <Button
                  type="submit"
                  className="mt-2 w-full"
                  size="lg"
                  isLoading={isSubmitting}
                >
                  Reset password
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-400">
                <Link
                  to="/login"
                  className="font-medium text-accent hover:text-blue-400"
                >
                  Back to sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
