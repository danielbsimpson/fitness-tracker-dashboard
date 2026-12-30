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
import { formatMmSs } from '../hooks/useTimers';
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
    cls: 'bg-lime-500/15 text-lime-200 border-lime-400/65',
    Icon: CheckCircle2,
    iconCls: 'w-4 h-4 text-lime-300 shrink-0',
  },
  syncing: {
    text: 'Syncing',
    cls: 'bg-cyan-500/15 text-cyan-100 border-cyan-400/65',
    Icon: Loader2,
    iconCls: 'w-4 h-4 animate-spin text-cyan-200 shrink-0',
  },
  connecting: {
    text: 'Connecting',
    cls: 'bg-cyan-500/15 text-cyan-100 border-cyan-400/65',
    Icon: Loader2,
    iconCls: 'w-4 h-4 animate-spin text-cyan-200 shrink-0',
  },
  offline: {
    text: 'Offline',
    cls: 'bg-amber-500/15 text-amber-200 border-amber-400/65',
    Icon: CloudOff,
    iconCls: 'w-4 h-4 text-amber-300 shrink-0',
  },
  error: {
    text: 'Sync err',
    cls: 'bg-rose-500/15 text-rose-200 border-rose-400/75',
    Icon: AlertTriangle,
    iconCls: 'w-4 h-4 text-rose-300 shrink-0',
  },
  'signed-out': {
    text: 'Sign in',
    cls: 'bg-[#0F1420] text-slate-200 border-slate-500 hover:bg-[#161D2E]',
    Icon: CloudOff,
    iconCls: 'w-4 h-4 text-slate-300 shrink-0',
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
  const mobileTimerText = timerBadgeText ?? formatMmSs(90);

  const timerFlash = timerRemainingSec !== null && (
    <CountdownFlash running remainingSec={timerRemainingSec} className="rounded-xl" />
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-slate-500/35 bg-[#080B13] sticky top-0 h-screen">
        <div className="px-5 pt-6 pb-5 border-b border-slate-500/35">
          <div className="flex items-center gap-3">
            <img
              src="./icon.svg"
              alt="Dan's Fitness"
              className="w-10 h-10 rounded-xl ring-1 ring-cyan-400/40 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight text-white leading-none truncate">
                Dan&apos;s Fitness
              </h1>
              <p className="text-xs font-medium text-cyan-200 mt-1 tracking-wide truncate">
                P{activeMacroPhase} · {activeWeekLabel} · {activePhase}
              </p>
            </div>
          </div>
        </div>

        {showBlockSwitcher && (
          <div className="px-4 py-3 border-b border-slate-500/35">
            <label
              htmlFor="desktop-block-select"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
            >
              Training Block
            </label>
            {renderBlockSelect(
              'Switch viewed training block',
              'w-full min-h-[44px] px-2.5 rounded-xl bg-[#090D16] border border-slate-500 text-base font-medium text-slate-100 cursor-pointer',
              'desktop-block-select'
            )}
          </div>
        )}

        <nav aria-label="Sidebar navigation" className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onTabChange(id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold completion-transition cursor-pointer ${
                  active
                    ? 'bg-cyan-400/15 text-white border border-cyan-400/65'
                    : 'text-slate-300 hover:text-white hover:bg-[#161D2E] border border-transparent'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-200' : 'text-slate-400'}`}
                  aria-hidden="true"
                />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-500/35 space-y-2.5">
          <button
            type="button"
            onClick={onOpenAuth}
            className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold border completion-transition cursor-pointer ${syncMeta.cls}`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <SyncIcon className={syncMeta.iconCls} aria-hidden="true" />
              <span className="truncate">
                {userEmail ? userEmail.split('@')[0] : 'Sign in to Sync'}
              </span>
            </span>
            {syncStatus !== 'signed-out' && (
              <span className="text-xs uppercase tracking-wider shrink-0 ml-1">
                {syncMeta.text}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenTimer}
            aria-label="Open gym timers"
            className={`relative w-full min-h-[44px] flex items-center justify-between px-3.5 py-2 rounded-xl text-sm font-semibold border completion-transition cursor-pointer ${
              timerActive
                ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/65'
                : 'bg-[#0F1420] text-slate-200 border-slate-500 hover:bg-[#161D2E]'
            }`}
          >
            {timerFlash}
            <span className="flex items-center gap-2.5">
              <Timer
                className={`w-4 h-4 shrink-0 ${timerActive ? 'text-cyan-200' : 'text-slate-300'}`}
                aria-hidden="true"
              />
              Timers
            </span>
            {timerBadgeText && (
              <span className="font-tabular text-xs px-2 py-0.5 rounded-md bg-cyan-400/20 text-cyan-100 border border-cyan-400/65">
                {timerBadgeText}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#0F1420] hover:bg-[#161D2E] text-slate-200 border border-slate-500 completion-transition cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            Export Excel (.xlsx)
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {isDemoMode && (
          <div className="bg-amber-500/15 border-b border-amber-400/65 px-4 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-amber-100 font-medium min-w-0">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-300" aria-hidden="true" />
              <span>
                <strong>Sample Data Preview</strong> — your real logs are safely stashed.
              </span>
            </div>
            <button
              type="button"
              onClick={onExitDemo}
              className="shrink-0 min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold border border-amber-400/65 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Exit Preview
            </button>
          </div>
        )}

        {showSignInHint && syncStatus === 'signed-out' && !isDemoMode && (
          <div className="bg-cyan-500/12 border-b border-cyan-400/40 px-4 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-cyan-100 min-w-0">
              <Cloud className="w-4 h-4 shrink-0 text-cyan-200" aria-hidden="true" />
              <span className="truncate sm:whitespace-normal">
                Sign in to auto-save &amp; sync workouts across phone &amp; desktop.
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-cyan-400 text-slate-950 font-bold text-xs hover:bg-cyan-300 cursor-pointer"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={onDismissSignInHint}
                aria-label="Dismiss sign-in hint"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-cyan-100 hover:bg-[#161D2E] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* Mobile Sticky Top Header */}
        <header className="lg:hidden sticky top-0 z-30 glass-nav border-b border-slate-500/35 px-3 safe-pt pb-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="./icon.svg"
              alt="Dan's Fitness"
              className="w-8 h-8 rounded-lg ring-1 ring-cyan-400/40 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-white truncate leading-tight">
                Dan&apos;s Fitness
              </div>
              <div className="text-xs font-medium text-cyan-200 tracking-wide truncate">
                P{activeMacroPhase} · {activeWeekLabel} · {activePhase}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              aria-label={`Sync status: ${syncMeta.text}`}
              className={`min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold border completion-transition cursor-pointer ${syncMeta.cls}`}
            >
              <SyncIcon className={syncMeta.iconCls} aria-hidden="true" />
              <span>{syncMeta.text}</span>
            </button>

            <button
              type="button"
              onClick={onOpenTimer}
              aria-label={`Open gym timers (${mobileTimerText})`}
              className={`relative min-h-[44px] inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-semibold border completion-transition cursor-pointer shrink-0 ${
                timerActive
                  ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/65'
                  : 'bg-[#0F1420] text-slate-200 border-slate-500'
              }`}
            >
              {timerFlash}
              <Timer
                className={`w-4 h-4 shrink-0 ${timerActive ? 'text-cyan-200' : 'text-slate-300'}`}
                aria-hidden="true"
              />
              <span className="font-tabular">{mobileTimerText}</span>
            </button>
          </div>
        </header>

        {showBlockSwitcher && (
          <div className="lg:hidden px-3 py-2 border-b border-slate-500/35 bg-[#080B13] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-300 shrink-0">
              Block
            </span>
            {renderBlockSelect(
              'Switch viewed training block (mobile)',
              'flex-1 min-w-0 min-h-[44px] px-2.5 rounded-xl bg-[#090D16] border border-slate-500 text-base font-medium text-slate-100 cursor-pointer'
            )}
          </div>
        )}

        {isViewingHistory && (
          <div className="bg-violet-500/15 border-b border-violet-400/75 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-violet-100">
              Viewing history: <strong>{viewedBlockName}</strong> · Active:{' '}
              <strong>{activeBlockName}</strong>
            </span>
            <button
              type="button"
              onClick={() => onSelectViewedBlock!(activeBlockId!)}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-violet-400/25 hover:bg-violet-400/35 text-violet-50 border border-violet-300/75 font-semibold cursor-pointer"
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
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 glass-nav border-t border-slate-500/40 safe-pb pt-1.5 px-2"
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
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-0.5 rounded-xl min-h-[48px] border completion-transition cursor-pointer ${
                  active
                    ? 'text-cyan-100 bg-cyan-400/15 border-cyan-400/65'
                    : 'text-slate-300 border-transparent hover:text-white'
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
