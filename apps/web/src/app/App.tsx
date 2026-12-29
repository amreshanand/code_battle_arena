import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AiTutorWidget } from '../components/ai/AiTutorWidget';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AuthProvider } from '../features/auth/AuthContext';
import { PreferencesProvider } from '../features/preferences/PreferencesContext';
import {
  AdminRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '../features/auth/RouteGuards';
import { CreateRoomPage } from '../pages/CreateRoomPage';
import { DashboardPage } from '../pages/DashboardPage';
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage';
import { HistoryPage } from '../pages/HistoryPage';
import { JoinRoomPage } from '../pages/JoinRoomPage';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { ProfilePage } from '../pages/ProfilePage';
import { ResetPasswordPage } from '../pages/ResetPasswordPage';
import { SignupPage } from '../pages/SignupPage';
import { VerifyEmailPage } from '../pages/VerifyEmailPage';
import { WaitingRoomPage } from '../pages/WaitingRoomPage';

const LazyBattlePage = lazy(() =>
  import('../pages/BattlePage').then((mod) => ({ default: mod.BattlePage })),
);

const LazyMatchResultPage = lazy(() =>
  import('../pages/MatchResultPage').then((mod) => ({
    default: mod.MatchResultPage,
  })),
);

const LazyAdminPage = lazy(() =>
  import('../pages/AdminPage').then((mod) => ({ default: mod.AdminPage })),
);

const LazyProblemsPage = lazy(() =>
  import('../pages/ProblemsPage').then((mod) => ({
    default: mod.ProblemsPage,
  })),
);

const LazySettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((mod) => ({
    default: mod.SettingsPage,
  })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />

      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route
          path="/problems"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
                  Loading problem explorer...
                </div>
              }
            >
              <LazyProblemsPage />
            </Suspense>
          }
        />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/settings"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
                  Loading settings...
                </div>
              }
            >
              <LazySettingsPage />
            </Suspense>
          }
        />
        <Route path="/rooms/create" element={<CreateRoomPage />} />
        <Route path="/rooms/join" element={<JoinRoomPage />} />
        <Route path="/join/:roomCode" element={<JoinRoomPage />} />
        <Route path="/rooms/:matchId" element={<WaitingRoomPage />} />
        <Route
          path="/battle/:matchId"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
                  Loading battle workspace...
                </div>
              }
            >
              <LazyBattlePage />
            </Suspense>
          }
        />
        <Route
          path="/matches/:matchId/results"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
                  Loading match results...
                </div>
              }
            >
              <LazyMatchResultPage />
            </Suspense>
          }
        />
      </Route>

      <Route element={<AdminRoute />}>
        <Route
          path="/admin"
          element={
            <Suspense
              fallback={
                <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-slate-400">
                  Loading admin console...
                </div>
              }
            >
              <LazyAdminPage />
            </Suspense>
          }
        />
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <PreferencesProvider>
              <AppRoutes />
              <AiTutorWidget />
            </PreferencesProvider>
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
