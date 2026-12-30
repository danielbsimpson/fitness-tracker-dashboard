import { Check } from 'lucide-react';
import { fmtLb } from '../engine/format';
import type { Phase, ProgressionAction } from '../engine/types';

export function PhaseBadge({ phase }: { phase: Phase }) {
  const styles: Record<Phase, string> = {
    Vacation: 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45',
    'Warm-up':
      'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/50',
    Introduce:
      'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/50',
    Build: 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45',
    Deload: 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45',
    Reassess: 'bg-violet-500/15 text-violet-200 border-violet-400/70',
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border tracking-wide whitespace-nowrap ${styles[phase]}`}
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
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--alpine-tint)]/60 text-[var(--alpine-muted)] border border-[var(--alpine-line)] whitespace-nowrap">
        Pending
      </span>
    );
  }
  const map: Record<Exclude<ProgressionAction, ''>, { cls: string; text: string; check?: boolean }> =
    {
      'Warm-up': {
        cls: 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/50',
        text: 'Warm-up',
      },
      Increase: {
        cls: 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45',
        text: incrementLb ? `+${fmtLb(incrementLb)} lb` : 'Increase',
      },
      Maintain: {
        cls: 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45',
        text: 'Maintain',
        check: true,
      },
      'Build reps': {
        cls: 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45',
        text: 'Build reps',
      },
      Repeat: {
        cls: 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/50',
        text: 'Repeat',
      },
      Reduce: {
        cls: 'bg-rose-500/15 text-rose-200 border-rose-400/75',
        text: 'Reduce',
      },
      'Reduce reps': {
        cls: 'bg-rose-500/15 text-rose-200 border-rose-400/75',
        text: 'Reduce reps',
      },
      Deload: {
        cls: 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45',
        text: 'Deload',
      },
      'Log all sets': {
        cls: 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45',
        text: 'Log all sets',
      },
      'Session swap': {
        cls: 'bg-violet-500/15 text-violet-200 border-violet-400/70',
        text: 'Session swap',
      },
    };
  const info = map[action];
  return (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold border whitespace-nowrap ${info.cls}`}
    >
      {info.text}
      {info.check && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
    </span>
  );
}

export const CHART_TOOLTIP_STYLE = {
  backgroundColor: '#142234',
  border: '1px solid #30475e',
  borderRadius: '13px',
  color: '#e2edfb',
  fontSize: '12px',
};

export { fmtInt, fmtLb, fmtNum, parseNullableNumber } from '../engine/format';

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
    <div className="inline-flex flex-wrap max-w-full w-full sm:w-auto p-1.5 gap-1 rounded-2xl bg-[var(--alpine-card)] border border-[var(--alpine-line)] overflow-x-auto no-scrollbar">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            aria-pressed={active}
            className={`flex-auto min-h-[44px] px-2.5 sm:px-3.5 py-2 rounded-[var(--alpine-control-radius)] text-xs sm:text-sm font-semibold whitespace-nowrap completion-transition cursor-pointer ${
              active
                ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/55'
                : 'text-[var(--alpine-muted)] hover:text-[var(--alpine-text)] border border-transparent'
            }`}
          >
            {opt.label}
            {opt.marker && (
              <span
                role="img"
                aria-label={opt.marker}
                title={opt.marker}
                className="inline-block w-1.5 h-1.5 ml-1.5 mb-0.5 rounded-full bg-[#b3dca2]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
