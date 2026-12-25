import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { Logo } from '../components/ui/Logo';

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <div className="px-4 py-6 sm:px-6">
        <Logo to="/" />
      </div>
      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-16 text-center">
        <p className="font-mono text-sm font-medium text-accent">404</p>
        <h1 className="mt-2 text-2xl font-semibold text-white">
          Page not found
        </h1>
        <p className="mt-2 max-w-md text-sm text-slate-400">
          The page you are looking for does not exist or has been moved.
        </p>
        <Link to="/" className="mt-6">
          <Button variant="secondary">Return home</Button>
        </Link>
      </main>
    </div>
  );
}
