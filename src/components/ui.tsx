import type { Phase, ProgressionAction } from '../engine/types';

export function PhaseBadge({ phase }: { phase: Phase }) {
  const styles: Record<Phase, string> = {
    Vacation: 'bg-orange-500/15 text-orange-200 border-orange-400/35',
    'Warm-up': 'bg-teal-500/15 text-teal-300 border-teal-400/35',
    Introduce: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
    Build: 'bg-lime-500/15 text-lime-300 border-lime-400/30',
    Deload: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
    Reassess: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
  };
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border tracking-wide ${styles[phase]}`}
    >
      {phase}
    </span>
  );
}

export function ActionBadge({
  action,
  incrementLb,
}: {
  action: ProgressionAction;
  incrementLb?: number | null;
}) {
  if (!action) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-800/80 text-slate-400 border border-white/5">
        Pending
      </span>
    );
  }
  const map: Record<Exclude<ProgressionAction, ''>, { cls: string; text: string }> = {
    'Warm-up': {
      cls: 'bg-teal-500/15 text-teal-300 border-teal-400/35',
      text: 'Warm-up',
    },
    Increase: {
      cls: 'bg-lime-500/15 text-lime-300 border-lime-400/35',
      text: incrementLb ? `+${incrementLb} lb` : 'Increase',
    },
    Maintain: {
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
      text: 'Maintain ✓',
    },
    'Build reps': {
      cls: 'bg-lime-500/15 text-lime-300 border-lime-400/35',
      text: 'Build reps',
    },
    Repeat: {
      cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30',
      text: 'Repeat',
    },
    Reduce: {
      cls: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
      text: 'Reduce',
    },
    'Reduce reps': {
      cls: 'bg-rose-500/15 text-rose-300 border-rose-400/35',
      text: 'Reduce reps',
    },
    Deload: {
      cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
      text: 'Deload',
    },
    'Log all sets': {
      cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30',
      text: 'Log all sets',
    },
    'Session swap': {
      cls: 'bg-violet-500/15 text-violet-200 border-violet-400/35',
      text: 'Session swap',
    },
  };
  const info = map[action];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${info.cls}`}
    >
      {info.text}
    </span>
  );
}

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#0C1220',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '12px',
  color: '#F1F5F9',
  fontSize: '12px',
};

export function fmtNum(
  val: number | null | undefined,
  digits = 1,
  fallback = '—'
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return fallback;
  return val.toFixed(digits);
}

export function fmtInt(val: number | null | undefined, fallback = '—'): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return fallback;
  return Math.round(val).toLocaleString();
}

export function fmtLb(lb: number | null): string {
  return lb === null ? '—' : fmtNum(lb, lb % 1 === 0 ? 0 : 1);
}

export function parseNullableNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function SegmentedTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  /** `marker` adds a dot whose text is read out, e.g. "Active phase". */
  options: Array<{ id: T; label: string; marker?: string }>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="inline-flex w-full sm:w-auto p-1 rounded-xl bg-[#0C111C] border border-white/8 overflow-x-auto no-scrollbar">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`flex-1 sm:flex-initial px-2 sm:px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
              active
                ? 'bg-cyan-400/15 text-cyan-200 border border-cyan-400/35 shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            {opt.label}
            {opt.marker && (
              <span
                role="img"
                aria-label={opt.marker}
                title={opt.marker}
                className="inline-block w-1.5 h-1.5 ml-1.5 mb-0.5 rounded-full bg-lime-400"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
