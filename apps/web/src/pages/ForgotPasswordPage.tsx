import { forgotPasswordSchema } from '@code-battle-arena/shared';
import { CheckCircle2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Logo } from '../components/ui/Logo';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldError(undefined);
    setFormError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError(parsed.error.issues[0]?.message ?? 'Invalid email address');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await authApi.forgotPassword(parsed.data);
      setSuccessMessage(res.message);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setFormError(err.message);
      } else {
        setFormError('Unable to process your request right now. Please try again.');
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
            Reset your password
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Enter the email address associated with your account and we&apos;ll
            send you a link to reset your password.
          </p>

          {successMessage ? (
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
                  <p className="text-xs text-slate-400">
                    The link expires shortly and can only be used once.
                  </p>
                  <Link
                    to="/login"
                    className="inline-block text-xs font-medium text-accent hover:text-blue-400"
                  >
                    Back to sign in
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
                  {formError}
                </div>
              )}

              <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
                <Input
                  label="Email address"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="developer@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  error={fieldError}
                  required
                />

                <Button
                  type="submit"
                  className="mt-2 w-full"
                  size="lg"
                  isLoading={isSubmitting}
                >
                  Send reset link
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-slate-400">
                Remember your password?{' '}
                <Link
                  to="/login"
                  className="font-medium text-accent hover:text-blue-400"
                >
                  Sign in
                </Link>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
