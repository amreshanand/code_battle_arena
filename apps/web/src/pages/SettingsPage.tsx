import type {
  EditorTheme,
  Language,
  ThemeMode,
} from '@code-battle-arena/shared';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Eye,
  Mail,
  Monitor,
  Moon,
  RotateCcw,
  Shield,
  Sun,
  User as UserIcon,
  Volume2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useAuth } from '../features/auth/AuthContext';
import { usePreferences } from '../features/preferences/usePreferences';
import { ApiClientError } from '../services/api';
import { authApi } from '../services/auth';

const THEME_OPTIONS: {
  value: ThemeMode;
  label: string;
  icon: typeof Moon;
}[] = [
  { value: 'DARK', label: 'Dark', icon: Moon },
  { value: 'LIGHT', label: 'Light', icon: Sun },
  { value: 'SYSTEM', label: 'System', icon: Monitor },
];

const EDITOR_THEME_OPTIONS: { value: EditorTheme; label: string }[] = [
  { value: 'VS_DARK', label: 'VS Dark' },
  { value: 'HC_BLACK', label: 'High Contrast' },
  { value: 'VS_LIGHT', label: 'VS Light' },
];

const LANGUAGE_OPTIONS: { value: Language; label: string }[] = [
  { value: 'PYTHON3', label: 'Python 3' },
  { value: 'CPP17', label: 'C++17' },
];

function ToggleRow({
  id,
  label,
  description,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div>
        <label htmlFor={id} className="text-sm font-medium text-slate-100">
          {label}
        </label>
        <p className="mt-0.5 text-xs text-slate-400">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition ${
          checked
            ? 'border-accent bg-accent'
            : 'border-slate-700 bg-slate-800'
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsPage() {
  const { user } = useAuth();
  const {
    preferences,
    isLoading,
    isSaving,
    error,
    lastSavedAt,
    updatePreferences,
    resetPreferences,
    playSound,
  } = usePreferences();
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendStatus, setResendStatus] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }
    const id = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  const isEmailVerified = Boolean(user?.emailVerifiedAt);

  const handleResendVerification = async () => {
    if (resendLoading || resendCooldown > 0) return;
    setResendLoading(true);
    setResendStatus(null);
    setResendError(null);
    try {
      const res = await authApi.resendVerification();
      setResendStatus(res.message);
      setResendCooldown(60);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setResendError(err.message);
      } else {
        setResendError('Unable to send verification email right now.');
      }
    } finally {
      setResendLoading(false);
    }
  };

  const handleResetConfirm = async () => {
    setConfirmResetOpen(false);
    await resetPreferences();
  };

  return (
    <div className="min-h-screen bg-canvas text-slate-100">
      <Navbar />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <div className="flex flex-col justify-between gap-4 border-b border-border-subtle pb-6 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-accent">
              Personalization
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">
              Settings
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Manage appearance, editor defaults, accessibility, and profile
              privacy. Changes save automatically to your account.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs">
            {isSaving ? (
              <span className="text-slate-400" role="status">
                Saving...
              </span>
            ) : lastSavedAt ? (
              <span
                className="inline-flex items-center gap-1 text-emerald-400"
                role="status"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Saved
              </span>
            ) : null}
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-6 rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        {isLoading ? (
          <div className="mt-6 space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-lg border border-slate-800 bg-slate-900/50"
              />
            ))}
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {/* Appearance */}
            <section
              aria-labelledby="settings-appearance"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-appearance"
                className="flex items-center gap-2 text-base font-semibold text-white"
              >
                <Eye className="h-4 w-4 text-accent" aria-hidden="true" />
                Appearance
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Choose how Code Battle Arena looks across pages.
              </p>
              <div
                className="mt-4 grid grid-cols-3 gap-2"
                role="radiogroup"
                aria-label="Theme mode"
              >
                {THEME_OPTIONS.map(({ value, label, icon: Icon }) => {
                  const active = preferences.theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isSaving}
                      onClick={() => void updatePreferences({ theme: value })}
                      className={`flex items-center justify-center gap-2 rounded-md border px-3 py-2.5 text-sm font-medium transition ${
                        active
                          ? 'border-accent bg-accent/15 text-white'
                          : 'border-slate-800 bg-canvas text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Code Editor */}
            <section
              aria-labelledby="settings-editor"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-editor"
                className="flex items-center gap-2 text-base font-semibold text-white"
              >
                <Code2 className="h-4 w-4 text-accent" aria-hidden="true" />
                Code Editor
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Applied automatically to the Monaco editor in battles.
              </p>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="pref-editor-theme"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Editor Theme
                  </label>
                  <select
                    id="pref-editor-theme"
                    value={preferences.editorTheme}
                    disabled={isSaving}
                    onChange={(e) =>
                      void updatePreferences({
                        editorTheme: e.target.value as EditorTheme,
                      })
                    }
                    className="mt-1.5 w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 focus:border-accent focus:outline-none"
                  >
                    {EDITOR_THEME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pref-font-size"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Font Size ({preferences.editorFontSize}px)
                  </label>
                  <input
                    id="pref-font-size"
                    type="range"
                    min={12}
                    max={20}
                    step={1}
                    value={preferences.editorFontSize}
                    disabled={isSaving}
                    onChange={(e) =>
                      void updatePreferences({
                        editorFontSize: Number(e.target.value),
                      })
                    }
                    className="mt-3 w-full accent-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pref-tab-size"
                    className="block text-xs font-medium text-slate-300"
                  >
                    Tab Width
                  </label>
                  <select
                    id="pref-tab-size"
                    value={String(preferences.tabSize)}
                    disabled={isSaving}
                    onChange={(e) =>
                      void updatePreferences({
                        tabSize: Number(e.target.value) === 2 ? 2 : 4,
                      })
                    }
                    className="mt-1.5 w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 focus:border-accent focus:outline-none"
                  >
                    <option value="2">2 spaces</option>
                    <option value="4">4 spaces</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Language */}
            <section
              aria-labelledby="settings-language"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-language"
                className="text-base font-semibold text-white"
              >
                Default Language
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Pre-selected when starting a new battle. Does not interrupt
                active matches.
              </p>
              <div
                className="mt-4 flex gap-2"
                role="radiogroup"
                aria-label="Preferred language"
              >
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = preferences.preferredLanguage === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isSaving}
                      onClick={() =>
                        void updatePreferences({
                          preferredLanguage: opt.value,
                        })
                      }
                      className={`rounded-md border px-4 py-2 font-mono text-xs font-medium transition ${
                        active
                          ? 'border-accent bg-accent/15 text-white'
                          : 'border-slate-800 bg-canvas text-slate-400 hover:border-slate-600 hover:text-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Experience */}
            <section
              aria-labelledby="settings-experience"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-experience"
                className="flex items-center gap-2 text-base font-semibold text-white"
              >
                <Volume2 className="h-4 w-4 text-accent" aria-hidden="true" />
                Experience & Accessibility
              </h2>
              <div className="mt-2 divide-y divide-slate-800">
                <ToggleRow
                  id="pref-reduced-motion"
                  label="Reduced motion"
                  description="Minimize UI transitions and animations across the app."
                  checked={preferences.reducedMotion}
                  disabled={isSaving}
                  onChange={(next) =>
                    void updatePreferences({ reducedMotion: next })
                  }
                />
                <ToggleRow
                  id="pref-sound"
                  label="Sound effects"
                  description="Play subtle audio cues for accepted or rejected submissions."
                  checked={preferences.soundEnabled}
                  disabled={isSaving}
                  onChange={(next) => {
                    void updatePreferences({ soundEnabled: next });
                    if (next) {
                      window.setTimeout(() => playSound('success'), 50);
                    }
                  }}
                />
              </div>
            </section>

            {/* Privacy */}
            <section
              aria-labelledby="settings-privacy"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-privacy"
                className="flex items-center gap-2 text-base font-semibold text-white"
              >
                <Shield className="h-4 w-4 text-accent" aria-hidden="true" />
                Privacy
              </h2>
              <div className="mt-2">
                <ToggleRow
                  id="pref-profile-public"
                  label="Public profile"
                  description="When disabled, other players receive 403 Forbidden if they request your public profile stats."
                  checked={preferences.profilePublic}
                  disabled={isSaving}
                  onChange={(next) =>
                    void updatePreferences({ profilePublic: next })
                  }
                />
              </div>
            </section>

            {/* Account */}
            <section
              aria-labelledby="settings-account"
              className="rounded-lg border border-slate-800 bg-slate-900/50 p-5"
            >
              <h2
                id="settings-account"
                className="flex items-center gap-2 text-base font-semibold text-white"
              >
                <UserIcon className="h-4 w-4 text-accent" aria-hidden="true" />
                Account
              </h2>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4 text-sm">
                <div>
                  <p className="font-medium text-slate-100">
                    {user?.username ?? '—'}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-400">
                      {user?.email ?? '—'}
                    </p>
                    {isEmailVerified ? (
                      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        Verified
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
                        <AlertCircle className="h-3 w-3" aria-hidden="true" />
                        Unverified
                      </span>
                    )}
                  </div>
                </div>
                <Link to="/profile">
                  <Button variant="secondary" size="sm">
                    View Profile
                  </Button>
                </Link>
              </div>

              {!isEmailVerified && (
                <div className="mt-4 rounded-md border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs text-slate-300">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <Mail
                        className="mt-0.5 h-4 w-4 shrink-0 text-amber-400"
                        aria-hidden="true"
                      />
                      <p>
                        Your email address is not verified yet. You can continue
                        using all features normally.
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      isLoading={resendLoading}
                      disabled={resendLoading || resendCooldown > 0}
                      onClick={() => void handleResendVerification()}
                    >
                      {resendCooldown > 0
                        ? `Resend in ${resendCooldown}s`
                        : 'Resend verification email'}
                    </Button>
                  </div>
                  {resendStatus && (
                    <p role="status" className="mt-2 text-emerald-400">
                      {resendStatus}
                    </p>
                  )}
                  {resendError && (
                    <p role="alert" className="mt-2 text-red-400">
                      {resendError}
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Reset defaults */}
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-900/40 p-5">
              <div>
                <h2 className="text-sm font-semibold text-white">
                  Reset Preferences
                </h2>
                <p className="mt-0.5 text-xs text-slate-400">
                  Restore all settings above to their server defaults.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isSaving}
                onClick={() => setConfirmResetOpen(true)}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset to defaults
              </Button>
            </section>
          </div>
        )}
      </main>

      <ConfirmDialog
        open={confirmResetOpen}
        title="Reset all preferences?"
        description="This will persist default values for theme, editor settings, default language, motion, sound, and privacy."
        confirmLabel="Confirm reset"
        cancelLabel="Cancel"
        isLoading={isSaving}
        onConfirm={() => void handleResetConfirm()}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
