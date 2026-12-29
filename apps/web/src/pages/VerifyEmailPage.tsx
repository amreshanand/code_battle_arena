import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Logo } from '../components/ui/Logo';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

type VerifyStatus = 'verifying' | 'verified' | 'error';

export function VerifyEmailPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get('token')?.trim() ?? '');
  const startedRef = useRef(false);

  const [status, setStatus] = useState<VerifyStatus>(
    token ? 'verifying' : 'error',
  );
  const [message, setMessage] = useState<string>(
    token ? '' : 'This verification link is missing a token or is invalid.',
  );

  // Strip the raw verification token from the browser URL immediately after capture.
  useEffect(() => {
    if (!searchParams.has('token')) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    if (!token || startedRef.current) {
      return;
    }
    startedRef.current = true;

    authApi
      .verifyEmail({ token })
      .then((res) => {
        setStatus('verified');
        setMessage(res.message);
      })
      .catch((err) => {
        setStatus('error');
        if (err instanceof ApiClientError) {
          setMessage(err.message);
        } else {
          setMessage(
            'Unable to verify your email address right now. Please try again.',
          );
        }
      });
  }, [token]);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <div className="px-4 py-6 sm:px-6">
        <Logo to="/" />
      </div>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="w-full max-w-md rounded-lg border border-border-strong bg-surface p-8">
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Email verification
          </h1>

          {status === 'verifying' && (
            <div
              role="status"
              className="mt-6 flex items-center gap-3 rounded-md border border-slate-700 bg-slate-900/60 p-4 text-sm text-slate-200"
            >
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-accent"
                aria-hidden="true"
              />
              <p>Verifying your email address...</p>
            </div>
          )}

          {status === 'verified' && (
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
                  <p>{message}</p>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to="/settings"
                      className="inline-flex rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white transition hover:bg-blue-500"
                    >
                      Go to Settings
                    </Link>
                    <Link
                      to="/login"
                      className="inline-flex items-center text-xs font-medium text-accent hover:text-blue-400"
                    >
                      Sign in
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          )}

          {status === 'error' && (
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
                  <p>{message}</p>
                  <Link
                    to="/settings"
                    className="inline-block text-xs font-medium text-accent hover:text-blue-400"
                  >
                    Manage verification in Settings
                  </Link>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
