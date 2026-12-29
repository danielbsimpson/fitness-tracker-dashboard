import { HeartPulse } from 'lucide-react';
import { getMacroPhase } from '../data/longTermRoadmap';
import { describeWeek, weekName } from '../engine/schedule';
import type { GlobalAssumptions } from '../engine/types';
import { rhrTargetLabel } from './PhaseSections';

interface ActivePhaseBannerProps {
  assumptions: GlobalAssumptions;
  week: number;
}

/** Says which macro phase the user is training in, at the top of Today. */
export function ActivePhaseBanner({ assumptions, week }: ActivePhaseBannerProps) {
  const phase = getMacroPhase(assumptions.activeMacroPhase);
  const { kind, phase: subPhase } = describeWeek(week);
  // Vacation, return and warm-up weeks already say what they are in their name
  const weekText =
    kind === 'training' && week !== 0 ? `${weekName(week)} · ${subPhase}` : weekName(week);

  return (
    <section
      aria-label="Active training phase"
      className="rounded-2xl px-4 py-3.5 bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-transparent border border-cyan-400/35"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-x-4 gap-y-0.5">
        <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
          Phase {phase.phaseNumber} · {phase.name}
        </h2>
        <p className="text-xs font-semibold text-cyan-200 shrink-0">{weekText}</p>
      </div>
      <p className="mt-1.5 flex items-start gap-1.5 text-xs text-slate-300 leading-snug">
        <HeartPulse className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-px" />
        RHR {rhrTargetLabel(phase, assumptions)} bpm. {phase.focusSummary}
      </p>
    </section>
  );
}
