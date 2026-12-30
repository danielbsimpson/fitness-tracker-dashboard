import {
  AlertTriangle,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  Mail,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import type { SyncConflict, SyncStatus } from '../hooks/useCloudSync';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  isConfigured: boolean;
  user: User | null;
  authError: string | null;
  onClearError: () => void;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  syncError: string | null;
  pendingConflict: SyncConflict | null;
  isDemoMode: boolean;
  onSignInGoogle: () => Promise<boolean>;
  onSignInEmail: (email: string, password: string) => Promise<boolean>;
  onSignUpEmail: (email: string, password: string) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onUseCloud: () => void;
  onUseLocal: () => Promise<void>;
}

function formatTime(ts: number | null): string {
  if (!ts) return 'Not yet';
  return new Date(ts).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function AuthModal({
  open,
  onClose,
  isConfigured,
  user,
  authError,
  onClearError,
  syncStatus,
  lastSyncedAt,
  syncError,
  pendingConflict,
  isDemoMode,
  onSignInGoogle,
  onSignInEmail,
  onSignUpEmail,
  onSignOut,
  onSyncNow,
  onUseCloud,
  onUseLocal,
}: AuthModalProps) {
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingConflict) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, pendingConflict]);

  if (!open) return null;

  const handleGoogle = async () => {
    setBusy(true);
    const ok = await onSignInGoogle();
    setBusy(false);
    if (ok && !pendingConflict) {
      // Keep modal open only if conflict appears; otherwise close smoothly
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    if (isSignUp) {
      await onSignUpEmail(email, password);
    } else {
      await onSignInEmail(email, password);
    }
    setBusy(false);
  };

  const statusMeta: Record<SyncStatus, { label: string; cls: string }> = {
    'signed-out': {
      label: 'Local only',
      cls: 'bg-slate-700/60 text-slate-300 border-white/10',
    },
    connecting: {
      label: 'Connecting…',
      cls: 'bg-cyan-500/15 text-[var(--alpine-accent)] border-cyan-400/30',
    },
    syncing: {
      label: 'Syncing…',
      cls: 'bg-cyan-500/15 text-[var(--alpine-accent)] border-cyan-400/35',
    },
    synced: {
      label: 'Synced',
      cls: 'bg-lime-500/15 text-[#b3dca2] border-lime-400/35',
    },
    offline: {
      label: 'Offline (saved locally)',
      cls: 'bg-amber-500/15 text-[#eaca9f] border-amber-400/35',
    },
    error: {
      label: 'Sync error',
      cls: 'bg-rose-500/15 text-rose-200 border-rose-400/35',
    },
  };

  const st = statusMeta[syncStatus];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md glass-card rounded-t-[var(--alpine-panel-radius)] sm:rounded-[var(--alpine-panel-radius)] border border-[var(--alpine-line)] overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--alpine-line)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[var(--alpine-accent)]" />
            <h2 className="font-display font-bold text-white text-base">
              Cloud Sync & Account
            </h2>
          </div>
          {!pendingConflict && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close account modal"
              title="Close"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 overflow-y-auto space-y-4 safe-pb">
          {!isConfigured ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-100 leading-relaxed">
                <CloudOff className="w-5 h-5 text-[#eaca9f] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#eaca9f]">
                    Cloud sync is not configured in this build
                  </div>
                  <p className="mt-1 opacity-90">
                    To enable Firebase Auth &amp; Cloud Firestore sync, set the{' '}
                    <code className="text-amber-100">VITE_FIREBASE_*</code>{' '}
                    environment variables (see <code className="text-amber-100">.env.example</code>) and rebuild.
                  </p>
                </div>
              </div>
              <p className="text-xs text-[var(--alpine-muted)] leading-relaxed">
                Your workouts are still saved locally in this browser and can be exported anytime as Excel or JSON.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-bold cursor-pointer"
              >
                Continue Using Local Storage
              </button>
            </div>
          ) : pendingConflict ? (
            /* CONFLICT RESOLUTION */
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-100">
                <AlertTriangle className="w-4 h-4 text-[#eaca9f] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-[#eaca9f]">
                    Both this device and the cloud have workout data
                  </div>
                  <p className="mt-1 opacity-90">
                    Choose which copy to keep so nothing is accidentally overwritten.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
                    This Device
                  </div>
                  <div className="font-tabular text-sm text-white">
                    <strong>{pendingConflict.localSummary.sets}</strong> sets ·{' '}
                    <strong>{pendingConflict.localSummary.sessions}</strong> sessions
                  </div>
                  <div className="font-tabular text-[11px] text-[var(--alpine-muted)]">
                    {pendingConflict.localSummary.blocks && pendingConflict.localSummary.blocks > 1
                      ? `${pendingConflict.localSummary.blocks} blocks · `
                      : ''}
                    {pendingConflict.localSummary.garminDays} Garmin ·{' '}
                    {pendingConflict.localSummary.treadmillTests} tests
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--alpine-accent)]">
                    Cloud Backup
                  </div>
                  <div className="font-tabular text-sm text-white">
                    <strong>{pendingConflict.cloudSummary.sets}</strong> sets ·{' '}
                    <strong>{pendingConflict.cloudSummary.sessions}</strong> sessions
                  </div>
                  <div className="font-tabular text-[11px] text-slate-300">
                    {pendingConflict.cloudSummary.blocks && pendingConflict.cloudSummary.blocks > 1
                      ? `${pendingConflict.cloudSummary.blocks} blocks · `
                      : ''}
                    {pendingConflict.cloudSummary.garminDays} Garmin ·{' '}
                    {pendingConflict.cloudSummary.treadmillTests} tests
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                <button
                  type="button"
                  onClick={onUseCloud}
                  className="w-full py-3 rounded-xl bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold text-sm hover:brightness-105 cursor-pointer"
                >
                  Use Cloud Data (Recommended)
                </button>
                <button
                  type="button"
                  onClick={onUseLocal}
                  className="w-full py-2.5 rounded-xl bg-white/8 hover:bg-white/12 text-slate-100 border border-white/15 font-semibold text-xs cursor-pointer"
                >
                  Upload This Device&apos;s Data to Cloud
                </button>
              </div>
            </div>
          ) : user ? (
            /* SIGNED IN STATE */
            <div className="space-y-4">
              <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-white/[0.04] border border-white/8">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName ?? user.email ?? 'User'}
                    className="w-11 h-11 rounded-full ring-2 ring-cyan-400/40"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-cyan-500/20 border border-cyan-400/35 flex items-center justify-center font-display font-bold text-[var(--alpine-accent)]">
                    {(user.displayName ?? user.email ?? 'U').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-display font-bold text-white text-sm truncate">
                    {user.displayName ?? "Dan's Fitness Athlete"}
                  </div>
                  <div className="text-xs text-[var(--alpine-muted)] truncate">{user.email}</div>
                </div>
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border shrink-0 ${st.cls}`}>
                  {st.label}
                </span>
              </div>

              {isDemoMode && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-[#eaca9f]">
                  Cloud sync is paused while viewing <strong>Sample Data Preview</strong> so your saved cloud logs stay untouched.
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] space-y-1.5 text-xs">
                <div className="flex items-center justify-between text-[var(--alpine-muted)]">
                  <span>Last synced</span>
                  <span className="font-tabular text-slate-200">{formatTime(lastSyncedAt)}</span>
                </div>
                <div className="flex items-center justify-between text-[var(--alpine-muted)]">
                  <span>Storage</span>
                  <span className="text-slate-200">Cloud Firestore (auto-save)</span>
                </div>
              </div>

              {syncError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-200">
                  {syncError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={syncStatus === 'syncing' || isDemoMode}
                  onClick={onSyncNow}
                  className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-50 text-[var(--alpine-accent)] border border-cyan-400/35 text-xs font-semibold cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-slate-200 border border-white/10 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign Out
                </button>
              </div>
            </div>
          ) : (
            /* SIGNED OUT STATE */
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs text-slate-300 bg-white/[0.03] border border-white/8 p-3.5 rounded-xl">
                <ShieldCheck className="w-5 h-5 text-[#b3dca2] shrink-0" />
                <p className="leading-relaxed">
                  Sign in once to <strong>auto-save every workout to Cloud Firestore</strong> and keep your phone & computer in sync automatically—even with spotty gym signal.
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-400/30 text-xs text-rose-200 leading-relaxed">
                  {authError}
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full inline-flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl bg-[var(--alpine-accent)] hover:brightness-105 disabled:opacity-60 text-[var(--alpine-on-accent)] font-bold text-sm cursor-pointer transition-all"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Cloud className="w-4 h-4" />
                )}
                Continue with Google
              </button>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClearError();
                    setShowEmailForm((v) => !v);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs font-semibold cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  {showEmailForm ? 'Hide Email Sign-In' : 'Use Email & Password Instead'}
                </button>
              </div>

              {showEmailForm && (
                <form onSubmit={handleEmailSubmit} className="space-y-2.5 pt-1">
                  <input
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-white placeholder:text-slate-500"
                  />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="Password (min 6 chars)"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-white placeholder:text-slate-500"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white border border-white/15 text-xs font-bold cursor-pointer"
                  >
                    {isSignUp ? 'Create Account' : 'Sign In with Email'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsSignUp((v) => !v)}
                    className="w-full text-[11px] text-[var(--alpine-accent)] hover:text-[var(--alpine-accent)] cursor-pointer"
                  >
                    {isSignUp
                      ? 'Already have an account? Sign in'
                      : 'Need an account? Create one'}
                  </button>
                </form>
              )}

              <div className="flex items-center gap-2 text-[11px] text-slate-500 pt-1">
                <CloudOff className="w-3.5 h-3.5 shrink-0" />
                <span>Private per-account storage secured by Firestore Security Rules.</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
