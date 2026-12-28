import {
  Activity,
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Download,
  Dumbbell,
  SlidersHorizontal,
  Timer,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { formatMmSs } from '../hooks/useTimers';

export type NavTab = 'today' | 'dashboard' | 'plan' | 'track' | 'more';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Dumbbell }> = [
  { id: 'today', label: 'Today', icon: Dumbbell },
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'plan', label: 'Plan', icon: CalendarRange },
  { id: 'track', label: 'Track', icon: Activity },
  { id: 'more', label: 'More', icon: SlidersHorizontal },
];

interface NavShellProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  activeWeek: number;
  activePhase: string;
  isDemoMode: boolean;
  onExitDemo: () => void;
  onOpenTimer: () => void;
  onExportXlsx: () => void;
  timerBadgeText: string | null;
  timerActive: boolean;
  children: ReactNode;
}

export function NavShell({
  activeTab,
  onTabChange,
  activeWeek,
  activePhase,
  isDemoMode,
  onExitDemo,
  onOpenTimer,
  onExportXlsx,
  timerBadgeText,
  timerActive,
  children,
}: NavShellProps) {
  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-white/8 bg-[#080B13]/90 backdrop-blur-xl sticky top-0 h-screen">
        <div className="px-5 pt-6 pb-5 border-b border-white/8">
          <div className="flex items-center gap-3">
            <img
              src="./icon.svg"
              alt="Hybrid 12"
              className="w-10 h-10 rounded-xl ring-1 ring-cyan-400/25 shadow-[0_0_20px_rgba(34,211,238,0.18)]"
            />
            <div>
              <h1 className="font-display text-lg font-bold tracking-tight text-white leading-none">
                HYBRID 12
              </h1>
              <p className="text-[11px] font-medium text-cyan-300/80 mt-1 tracking-wider uppercase">
                W{activeWeek} · {activePhase}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/20 to-lime-500/10 text-white border border-cyan-400/35 shadow-[0_0_18px_rgba(34,211,238,0.14)]'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-white/5 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 ${active ? 'text-cyan-300' : 'text-slate-500'}`} />
                {label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/8 space-y-2.5">
          <button
            type="button"
            onClick={onOpenTimer}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold border transition-all cursor-pointer ${
              timerActive
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/45 shadow-[0_0_20px_rgba(34,211,238,0.2)]'
                : 'bg-white/5 text-slate-200 border-white/10 hover:bg-white/10'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Timer className={`w-4 h-4 ${timerActive ? 'text-cyan-300 animate-pulse' : 'text-slate-400'}`} />
              Timers
            </span>
            {timerBadgeText && (
              <span className="font-tabular text-xs px-2 py-0.5 rounded-md bg-cyan-400/20 text-cyan-200">
                {timerBadgeText}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onExportXlsx}
            className="w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-all cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel (.xlsx)
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {isDemoMode && (
          <div className="bg-amber-500/15 border-b border-amber-400/35 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-amber-200 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-300" />
              <span>
                <strong>Sample Data Preview</strong> — your real logs are safely stashed.
              </span>
            </div>
            <button
              type="button"
              onClick={onExitDemo}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold border border-amber-400/40 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Exit Preview
            </button>
          </div>
        )}

        {/* Mobile Sticky Top Header */}
        <header className="lg:hidden sticky top-0 z-30 glass-nav border-b border-white/8 px-4 safe-pt pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./icon.svg"
              alt="Hybrid 12"
              className="w-8 h-8 rounded-lg ring-1 ring-cyan-400/25 shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold tracking-tight text-white truncate leading-tight">
                HYBRID 12
              </div>
              <div className="text-[10px] font-semibold text-cyan-300/85 tracking-wider uppercase truncate">
                W{activeWeek} · {activePhase}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenTimer}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer shrink-0 ${
              timerActive
                ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/45 shadow-[0_0_16px_rgba(34,211,238,0.22)]'
                : 'bg-white/5 text-slate-200 border-white/10'
            }`}
          >
            <Timer className={`w-3.5 h-3.5 ${timerActive ? 'text-cyan-300 animate-pulse' : ''}`} />
            <span className="font-tabular">
              {timerBadgeText ?? formatMmSs(90)}
            </span>
          </button>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-28 lg:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 glass-nav border-t border-white/10 safe-pb pt-1.5 px-2"
      >
        <div className="grid grid-cols-5 gap-1 max-w-md mx-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`flex flex-col items-center justify-center gap-1 py-1.5 rounded-xl min-h-[48px] transition-all cursor-pointer ${
                  active ? 'text-cyan-300 bg-cyan-400/10' : 'text-slate-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-semibold tracking-wide">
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
