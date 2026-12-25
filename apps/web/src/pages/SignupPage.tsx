import { signupSchema } from '@code-battle-arena/shared';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { Logo } from '../components/ui/Logo';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError } from '../services/api';

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = signupSchema.safeParse({ username, email, password });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? '');
        if (key && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      await signup(parsed.data);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (Array.isArray(err.details)) {
          const serverErrors: Record<string, string> = {};
          for (const item of err.details) {
            if (
              typeof item === 'object' &&
              item !== null &&
              'path' in item &&
              'message' in item
            ) {
              const path = String((item as { path: unknown }).path);
              const message = String((item as { message: unknown }).message);
              if (path && !serverErrors[path]) {
                serverErrors[path] = message;
              }
            }
          }
          setFieldErrors(serverErrors);
        }
        setFormError(err.message);
      } else {
        setFormError('Unable to create account right now. Please try again.');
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
            Create your account
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Register to access private 1v1 coding battles.
          </p>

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
              label="Username"
              name="username"
              type="text"
              autoComplete="username"
              placeholder="alex_codes"
              helperText="3–24 characters: letters, numbers, underscores."
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={fieldErrors.username}
              required
            />

            <Input
              label="Email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="alex@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={fieldErrors.email}
              required
            />

            <Input
              label="Password"
              name="password"
              type="password"
              autoComplete="new-password"
              placeholder="Create a strong password"
              helperText="Minimum 8 characters with uppercase, lowercase, and a number."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              required
            />

            <Button
              type="submit"
              className="mt-2 w-full"
              size="lg"
              isLoading={isSubmitting}
            >
              Create account
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium text-accent hover:text-blue-400"
            >
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
