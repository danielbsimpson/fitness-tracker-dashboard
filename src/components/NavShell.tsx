import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  Dumbbell,
  Loader2,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SyncStatus } from '../hooks/useCloudSync';

import { CountdownFlash } from './CountdownFlash';

export type NavTab = 'today' | 'dashboard' | 'plan' | 'track' | 'more';

export const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Dumbbell }> = [
  { id: 'today', label: 'Today', icon: Dumbbell },
  { id: 'dashboard', label: 'Progress', icon: BarChart3 },
  { id: 'plan', label: 'Program', icon: CalendarRange },
  { id: 'track', label: 'Recovery', icon: Activity },
  { id: 'more', label: 'More', icon: SlidersHorizontal },
];

const VALID_NAV_TABS: readonly NavTab[] = NAV_ITEMS.map((item) => item.id);

export function parseNavTabFromHash(hash: string): NavTab {
  const cleaned = hash.replace(/^#/, '') as NavTab;
  return VALID_NAV_TABS.includes(cleaned) ? cleaned : 'today';
}

interface NavShellProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  activeMacroPhase: number;
  activeWeekLabel: string;
  activePhase: string;
  isDemoMode: boolean;
  onExitDemo: () => void;
  onOpenTimer: () => void;
  onExportXlsx: () => void;
  timerBadgeText: string | null;
  timerActive: boolean;
  /** Seconds left on the running timer shown in the badge, or null when none runs. */
  timerRemainingSec: number | null;
  syncStatus: SyncStatus;
  userEmail: string | null;
  onOpenAuth: () => void;
  showSignInHint: boolean;
  onDismissSignInHint: () => void;
  blocks?: Array<{ id: string; name: string }>;
  activeBlockId?: string;
  viewedBlockId?: string;
  onSelectViewedBlock?: (blockId: string) => void;
  children: ReactNode;
}

const SYNC_STATUS_META: Record<
  SyncStatus,
  { text: string; cls: string; Icon: typeof CloudOff; iconCls: string }
> = {
  synced: {
    text: 'Synced',
    cls: 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/50',
    Icon: CheckCircle2,
    iconCls: 'w-4 h-4 text-[#b3dca2] shrink-0',
  },
  syncing: {
    text: 'Syncing',
    cls: 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/55',
    Icon: Loader2,
    iconCls: 'w-4 h-4 animate-spin text-[var(--alpine-accent)] shrink-0',
  },
  connecting: {
    text: 'Connecting',
    cls: 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/55',
    Icon: Loader2,
    iconCls: 'w-4 h-4 animate-spin text-[var(--alpine-accent)] shrink-0',
  },
  offline: {
    text: 'Offline',
    cls: 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/50',
    Icon: CloudOff,
    iconCls: 'w-4 h-4 text-[#eaca9f] shrink-0',
  },
  error: {
    text: 'Sync err',
    cls: 'bg-rose-500/15 text-rose-200 border-rose-400/75',
    Icon: AlertTriangle,
    iconCls: 'w-4 h-4 text-rose-300 shrink-0',
  },
  'signed-out': {
    text: 'Sign in',
    cls: 'bg-[var(--alpine-input)] text-[var(--alpine-text)] border-[var(--alpine-line)] hover:bg-[var(--alpine-card)]',
    Icon: CloudOff,
    iconCls: 'w-4 h-4 text-[var(--alpine-muted)] shrink-0',
  },
};

export function NavShell({
  activeTab,
  onTabChange,
  activeMacroPhase,
  activeWeekLabel,
  activePhase,
  isDemoMode,
  onExitDemo,
  onOpenTimer,
  onExportXlsx,
  timerBadgeText,
  timerActive,
  timerRemainingSec,
  syncStatus,
  userEmail,
  onOpenAuth,
  showSignInHint,
  onDismissSignInHint,
  blocks,
  activeBlockId,
  viewedBlockId,
  onSelectViewedBlock,
  children,
}: NavShellProps) {
  const showBlockSwitcher = Boolean(blocks && blocks.length > 1 && onSelectViewedBlock);
  const viewedBlockName = blocks?.find((b) => b.id === viewedBlockId)?.name ?? '';
  const activeBlockName = blocks?.find((b) => b.id === activeBlockId)?.name ?? '';
  const isViewingHistory = Boolean(
    showBlockSwitcher && viewedBlockId && activeBlockId && viewedBlockId !== activeBlockId
  );

  const renderBlockSelect = (ariaLabel: string, className: string, id?: string) => (
    <select
      id={id}
      aria-label={ariaLabel}
      value={viewedBlockId}
      onChange={(e) => onSelectViewedBlock!(e.target.value)}
      className={className}
    >
      {blocks!.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
          {b.id === activeBlockId ? ' (Active)' : ' (History)'}
        </option>
      ))}
    </select>
  );

  const syncMeta = SYNC_STATUS_META[syncStatus];
  const SyncIcon = syncMeta.Icon;
  const mobileTimerText = timerBadgeText ?? 'Timer';

  const timerFlash = timerRemainingSec !== null && (
    <CountdownFlash running remainingSec={timerRemainingSec} className="rounded-[var(--alpine-control-radius)]" />
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[220px] lg:shrink-0 border-r border-[var(--alpine-line)] bg-[var(--alpine-sidebar)] sticky top-0 h-screen overflow-y-auto">
        <div className="px-4 pt-5 pb-4 border-b border-[var(--alpine-line)]">
          <div className="flex items-center gap-3">
            <img
              src="./icon.svg"
              alt="Dan's Fitness"
              className="w-10 h-10 rounded-xl ring-1 ring-[var(--alpine-line)] shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold tracking-tight text-white leading-none truncate">
                Dan&apos;s Fitness
              </h1>
              <p className="text-xs font-medium text-[var(--alpine-accent)] mt-1 tracking-wide truncate">
                P{activeMacroPhase} · {activeWeekLabel} · {activePhase}
              </p>
            </div>
          </div>
        </div>

        {showBlockSwitcher && (
          <div className="px-3.5 py-3 border-b border-[var(--alpine-line)]">
            <label
              htmlFor="desktop-block-select"
              className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)] mb-1.5"
            >
              Training Block
            </label>
            {renderBlockSelect(
              'Switch viewed training block',
              'w-full min-h-[44px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-base font-medium text-[var(--alpine-text)] cursor-pointer',
              'desktop-block-select'
            )}
          </div>
        )}

        <nav aria-label="Sidebar navigation" className="flex-1 p-2.5 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-[var(--alpine-control-radius)] text-sm font-semibold border completion-transition cursor-pointer ${
                  active
                    ? 'alpine-nav-active'
                    : 'text-[var(--alpine-text)] hover:bg-[var(--alpine-card)] border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--alpine-accent)]' : 'text-[var(--alpine-muted)]'
                  }`}
                  aria-hidden="true"
                />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="p-3.5 border-t border-[var(--alpine-line)] space-y-2.5">
          <button
            type="button"
            onClick={onOpenAuth}
            className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2 rounded-[var(--alpine-control-radius)] text-xs font-semibold border completion-transition cursor-pointer ${syncMeta.cls}`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <SyncIcon className={syncMeta.iconCls} aria-hidden="true" />
              <span className="truncate">
                {userEmail ? userEmail.split('@')[0] : 'Sign in to Sync'}
              </span>
            </span>
            {syncStatus !== 'signed-out' && (
              <span className="text-[11px] uppercase tracking-wider shrink-0 ml-1">
                {syncMeta.text}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTimer}
            aria-label="Open gym timers"
            className={`relative w-full min-h-[44px] flex items-center justify-between px-3 py-2 rounded-[var(--alpine-control-radius)] text-sm font-semibold border completion-transition cursor-pointer ${
              timerActive
                ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/60'
                : 'bg-[var(--alpine-input)] text-[var(--alpine-text)] border-[var(--alpine-line)] hover:bg-[var(--alpine-card)]'
            }`}
          >
            {timerFlash}
            <span className="flex items-center gap-2.5">
              <Timer
                className={`w-4 h-4 shrink-0 ${
                  timerActive ? 'text-[var(--alpine-accent)]' : 'text-[var(--alpine-muted)]'
                }`}
                aria-hidden="true"
              />
              Timers
            </span>
            {timerBadgeText && (
              <span className="font-tabular text-xs px-2 py-0.5 rounded-md bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/50">
                {timerBadgeText}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3 py-2 rounded-[var(--alpine-control-radius)] text-xs font-semibold bg-[var(--alpine-input)] hover:bg-[var(--alpine-card)] text-[var(--alpine-text)] border border-[var(--alpine-line)] completion-transition cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0 text-[var(--alpine-muted)]" aria-hidden="true" />
            Export Excel (.xlsx)
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Sticky Top Header */}
        <header className="lg:hidden sticky top-0 z-30 glass-nav border-b border-[var(--alpine-line)] px-3 safe-pt pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./icon.svg"
              alt="Dan's Fitness"
              className="w-8 h-8 rounded-lg ring-1 ring-[var(--alpine-line)] shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-white truncate leading-tight">
                Dan&apos;s Fitness
              </div>
              <div className="text-xs font-medium text-[var(--alpine-accent)] tracking-wide truncate">
                P{activeMacroPhase} · {activeWeekLabel} · {activePhase}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label={`Sync status: ${syncMeta.text}`}
              className={`min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[var(--alpine-control-radius)] text-xs font-semibold border completion-transition cursor-pointer ${syncMeta.cls}`}
            >
              <SyncIcon className={syncMeta.iconCls} aria-hidden="true" />
              <span>{syncMeta.text}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTimer}
              aria-label={`Open gym timers (${mobileTimerText})`}
              className={`relative min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-[var(--alpine-control-radius)] text-xs font-semibold border completion-transition cursor-pointer shrink-0 ${
                timerActive
                  ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/60'
                  : 'bg-[var(--alpine-input)] text-[var(--alpine-text)] border-[var(--alpine-line)]'
              }`}
            >
              {timerFlash}
              <Timer
                className={`w-4 h-4 shrink-0 ${
                  timerActive ? 'text-[var(--alpine-accent)]' : 'text-[var(--alpine-muted)]'
                }`}
                aria-hidden="true"
              />
              <span className="font-tabular">{mobileTimerText}</span>
            </button>
          </div>
        </header>

        {isDemoMode && (
          <div className="bg-amber-500/15 border-b border-[#eaca9f]/50 px-4 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-[#eaca9f] font-medium min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#eaca9f]" aria-hidden="true" />
              <span>
                <strong>Sample Data Preview</strong> — your real logs are safely stashed.
              </span>
            </div>
            <button
              type="button"
              onClick={onExitDemo}
              className="shrink-0 min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-[#eaca9f]/15 hover:bg-[#eaca9f]/25 text-[#eaca9f] font-semibold border border-[#eaca9f]/50 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Exit Preview
            </button>
          </div>
        )}

        {showSignInHint && syncStatus === 'signed-out' && !isDemoMode && (
          <div className="bg-[var(--alpine-tint)]/80 border-b border-[var(--alpine-line)] px-4 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[var(--alpine-text)] min-w-0">
              <Cloud className="w-4 h-4 shrink-0 text-[var(--alpine-accent)]" aria-hidden="true" />
              <span className="truncate sm:whitespace-normal">
                Sign in to auto-save &amp; sync workouts across phone &amp; desktop.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[44px] px-3.5 py-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold text-xs hover:brightness-105 cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={onDismissSignInHint}
                aria-label="Dismiss sign-in hint"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[var(--alpine-control-radius)] text-[var(--alpine-muted)] hover:text-[var(--alpine-text)] hover:bg-[var(--alpine-card)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {showBlockSwitcher && (
          <div className="lg:hidden px-3 py-2 border-b border-[var(--alpine-line)] bg-[var(--alpine-sidebar)] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--alpine-muted)] shrink-0">
              Block
            </span>
            {renderBlockSelect(
              'Switch viewed training block (mobile)',
              'flex-1 min-w-0 min-h-[44px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-base font-medium text-[var(--alpine-text)] cursor-pointer'
            )}
          </div>
        )}

        {isViewingHistory && (
          <div className="bg-violet-500/15 border-b border-violet-400/60 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-violet-100">
              Viewing history: <strong>{viewedBlockName}</strong> · Active:{' '}
              <strong>{activeBlockName}</strong>
            </span>
            <button
              type="button"
              onClick={() => onSelectViewedBlock!(activeBlockId!)}
              className="min-h-[44px] px-3 py-2 rounded-[var(--alpine-control-radius)] bg-violet-400/20 hover:bg-violet-400/30 text-violet-50 border border-violet-300/65 font-semibold cursor-pointer"
            >
              Return to Active Block
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 safe-main-pb lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 glass-nav border-t border-[var(--alpine-line)] safe-pb pt-1.5 px-2"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-[var(--alpine-control-radius)] min-h-[48px] border completion-transition cursor-pointer ${
                  active
                    ? 'alpine-nav-active'
                    : 'text-[var(--alpine-muted)] border-transparent hover:text-[var(--alpine-text)]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold leading-tight whitespace-nowrap">
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
