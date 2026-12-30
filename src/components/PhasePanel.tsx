import { CheckCircle2, Zap } from 'lucide-react';
import type { GlobalAssumptions, MacroPhaseBlueprint, RecoveryMilestone } from '../engine/types';
import {
  CardioProtocol,
  CardioSplitBar,
  GraduationChecklist,
  StrengthStrategy,
  rhrTargetLabel,
  vo2TargetLabel,
} from './PhaseSections';

interface PhasePanelProps {
  phase: MacroPhaseBlueprint;
  assumptions: GlobalAssumptions;
  vo2Milestone?: RecoveryMilestone;
  onSetActive: () => void;
}

/** Everything that defines one macro phase, on its own dashboard tab. */
export function PhasePanel({ phase, assumptions, vo2Milestone, onSetActive }: PhasePanelProps) {
  const activePhaseNumber = assumptions.activeMacroPhase;
  const isActive = phase.phaseNumber === activePhaseNumber;
  const targets = [
    {
      label: 'VO2 max',
      value: vo2TargetLabel(phase, assumptions, vo2Milestone?.baseline),
      unit: `ml/kg/min · ${phase.vo2DeltaLabel}`,
      cls: 'text-lime-300',
    },
    { label: 'Resting HR', value: rhrTargetLabel(phase, assumptions), unit: 'bpm', cls: 'text-cyan-300' },
    {
      label: 'Treadmill HR',
      value: phase.treadmillTargetDelta,
      unit: 'fixed-workload test',
      cls: 'text-rose-300',
    },
    { label: 'Cardio', value: phase.weeklyCardioRange, unit: 'planned', cls: 'text-white' },
  ];

  return (
    <div className="space-y-4">
      <div
        className={`rounded-2xl px-4 py-3 border flex flex-wrap items-center justify-between gap-3 ${
          isActive ? 'bg-lime-500/8 border-lime-400/30' : 'bg-white/[0.03] border-white/10'
        }`}
      >
        {isActive ? (
          <p className="inline-flex items-center gap-2 text-xs font-semibold text-lime-200">
            <CheckCircle2 className="w-4 h-4 text-lime-400" />
            Active phase goals &amp; training blueprint — live progress and charts are above.
          </p>
        ) : (
          <>
            <p className="text-xs text-slate-300">
              You are training in Phase {activePhaseNumber}. Telemetry follows the active phase.
            </p>
            <button
              type="button"
              onClick={onSetActive}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] w-full sm:w-auto rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5" />
              Set Phase {phase.phaseNumber} Active
            </button>
          </>
        )}
      </div>

      <section
        aria-label={`Phase ${phase.phaseNumber} targets`}
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
      >
        {targets.map((t) => (
          <div key={t.label} className="glass-card rounded-2xl p-4">
            <div className="text-[11px] font-semibold text-slate-400">{t.label}</div>
            <div className={`font-tabular text-sm sm:text-base font-bold mt-1 ${t.cls}`}>
              {t.value}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">{t.unit}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              Cardio Zone Split
            </h3>
            <CardioSplitBar phase={phase} />
          </div>
          <CardioProtocol phase={phase} />
        </div>
        <div className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
          <StrengthStrategy phase={phase} />
          <GraduationChecklist phase={phase} />
        </div>
      </section>
    </div>
  );
}
