import { Flame, HeartPulse } from 'lucide-react';
import { getMacroPhase } from '../data/longTermRoadmap';
import { describeWeek, weekName } from '../engine/schedule';
import type { GlobalAssumptions, RecoveryMilestone } from '../engine/types';
import { rhrTargetLabel, vo2TargetLabel } from './PhaseSections';
import { fmtNum } from './ui';

interface ActivePhaseBannerProps {
  assumptions: GlobalAssumptions;
  week: number;
  vo2Milestone?: RecoveryMilestone;
}

/** Says which macro phase the user is training in, at the top of Today. */
export function ActivePhaseBanner({ assumptions, week, vo2Milestone }: ActivePhaseBannerProps) {
  const phase = getMacroPhase(assumptions.activeMacroPhase);
  const { kind, phase: subPhase } = describeWeek(week);
  // Vacation, return and warm-up weeks already say what they are in their name
  const weekText =
    kind === 'training' && week !== 0 ? `${weekName(week)} · ${subPhase}` : weekName(week);

  const vo2Summary =
    vo2Milestone?.latest !== null &&
    vo2Milestone?.latest !== undefined &&
    vo2Milestone?.target !== null &&
    vo2Milestone?.target !== undefined
      ? `${fmtNum(vo2Milestone.latest, 1)}→${fmtNum(vo2Milestone.target, 1)}`
      : `${vo2TargetLabel(phase, assumptions, vo2Milestone?.baseline)} ml/kg/min`;

  return (
    <section
      aria-label="Active training phase"
      className="rounded-2xl px-4 py-3.5 bg-[var(--alpine-tint)]/55 border border-[var(--alpine-line)]"
    >
      <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-x-4 gap-y-0.5">
        <h2 className="font-display text-base sm:text-lg font-bold text-white leading-snug">
          Phase {phase.phaseNumber} · {phase.name}
        </h2>
        <p className="text-xs font-semibold text-[var(--alpine-accent)] shrink-0">{weekText}</p>
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--alpine-muted)] leading-snug">
        <span className="inline-flex items-center gap-1 text-[#b3dca2] font-semibold font-tabular">
          <Flame className="w-3.5 h-3.5 text-[#b3dca2] shrink-0" aria-hidden="true" />
          VO2 {vo2Summary}
        </span>
        <span className="text-[var(--alpine-line)]">·</span>
        <span className="inline-flex items-center gap-1 text-[var(--alpine-accent)] font-semibold font-tabular">
          <HeartPulse className="w-3.5 h-3.5 text-[var(--alpine-accent)] shrink-0" aria-hidden="true" />
          RHR {rhrTargetLabel(phase, assumptions)} bpm
        </span>
        <span className="text-[var(--alpine-line)]">·</span>
        <span>{phase.focusSummary}</span>
      </p>
    </section>
  );
}
