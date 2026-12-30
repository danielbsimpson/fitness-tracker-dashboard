import { Circle, Dumbbell, Target } from 'lucide-react';
import { getPhaseRhrRange, getPhaseVo2Target } from '../data/longTermRoadmap';
import type { GlobalAssumptions, MacroPhaseBlueprint } from '../engine/types';

/** Building blocks of a macro phase, shared by its own dashboard tab and the Roadmap cards. */

export function rhrTargetLabel(
  phase: MacroPhaseBlueprint,
  assumptions: GlobalAssumptions
): string {
  const { startBpm, targetBpm } = getPhaseRhrRange(phase, assumptions);
  return phase.phaseNumber === 4 ? `≤${targetBpm}` : `${startBpm}→${targetBpm}`;
}

export function vo2TargetLabel(
  phase: MacroPhaseBlueprint,
  assumptions: GlobalAssumptions,
  effectiveBaselineVo2?: number | null
): string {
  const fmtVo2 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  const baseline = effectiveBaselineVo2 ?? assumptions.baselineVo2Max;
  const target = getPhaseVo2Target(phase, assumptions, baseline);
  if (baseline !== null && phase.phaseNumber === 1) {
    return `${fmtVo2(baseline)}→${fmtVo2(target)}`;
  }
  return phase.phaseNumber === 4 ? `≥${fmtVo2(target)}` : `→ ${fmtVo2(target)}`;
}

export function CardioSplitBar({ phase }: { phase: MacroPhaseBlueprint }) {
  return (
    <div className="space-y-1.5">
      <div className="h-2.5 rounded-full overflow-hidden flex bg-[var(--alpine-tint)]/75">
        {phase.cardioSplit.map((seg) => (
          <div
            key={seg.label}
            style={{ width: `${seg.pct}%`, backgroundColor: seg.color }}
            title={`${seg.label}: ${seg.pct}%`}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-3 text-[11px] text-[var(--alpine-muted)]">
        {phase.cardioSplit.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: seg.color }} />
            {seg.label}{' '}
            <strong className="font-tabular text-[var(--alpine-text)]">{seg.pct}%</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

export function CardioProtocol({ phase }: { phase: MacroPhaseBlueprint }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
        <Target className="w-3.5 h-3.5 text-[var(--alpine-accent)]" aria-hidden="true" />
        <span>Cardio Protocol</span>
      </div>
      <ul className="space-y-1 text-xs text-[var(--alpine-text)] leading-relaxed">
        {phase.cardioProtocol.map((item) => (
          <li key={item} className="flex items-start gap-2">
            <span className="text-[var(--alpine-accent)] mt-1 text-[8px]" aria-hidden="true">
              ●
            </span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StrengthStrategy({ phase }: { phase: MacroPhaseBlueprint }) {
  return (
    <div className="p-3.5 rounded-[var(--alpine-control-radius)] bg-lime-500/[0.08] border border-[#b3dca2]/35 space-y-1">
      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#b3dca2]">
        <Dumbbell className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Strength & Maintenance</span>
      </div>
      <p className="text-xs text-[var(--alpine-text)] leading-relaxed">{phase.strengthStrategy}</p>
      <p className="text-[11px] text-[#bddcac] leading-relaxed pt-0.5">
        {phase.maintenanceRule}
      </p>
    </div>
  );
}

export function GraduationChecklist({ phase }: { phase: MacroPhaseBlueprint }) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
        Graduation Criteria
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
        {phase.graduationCriteria.map((c) => (
          <li key={c} className="flex items-start gap-1.5 text-[11px] text-[var(--alpine-text)]">
            {/* Hollow, because the app does not judge whether a criterion is met */}
            <Circle className="w-3.5 h-3.5 text-[#b3dca2] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{c}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
