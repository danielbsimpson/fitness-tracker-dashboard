import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  Flame,
  HeartPulse,
  ShieldCheck,
} from 'lucide-react';
import { MACRO_PHASES, buildMacroTrajectoryData } from '../data/longTermRoadmap';
import type { ComputedWorkbook, GlobalAssumptions } from '../engine/types';
import {
  CardioProtocol,
  CardioSplitBar,
  GraduationChecklist,
  StrengthStrategy,
  rhrTargetLabel,
  vo2TargetLabel,
} from './PhaseSections';
import { CHART_TOOLTIP_STYLE, fmtNum } from './ui';

interface RoadmapPanelProps {
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  onUpdateAssumptions: (patch: Partial<GlobalAssumptions>) => void;
}

export function RoadmapPanel({
  computed,
  assumptions,
  onUpdateAssumptions,
}: RoadmapPanelProps) {
  const rhrMilestone = computed.dashboard.recoveryMilestones.find((m) => m.id === 'rhr');
  const vo2Milestone = computed.dashboard.recoveryMilestones.find((m) => m.id === 'vo2');
  const latestRhr = rhrMilestone?.latest ?? null;
  const latestVo2 = vo2Milestone?.latest ?? null;
  const effectiveBaselineVo2 = vo2Milestone?.baseline ?? assumptions.baselineVo2Max;

  const trajectory = buildMacroTrajectoryData(
    assumptions,
    latestRhr,
    latestVo2,
    effectiveBaselineVo2
  );
  const repRange = `${assumptions.strengthMaintenanceMinReps}–${assumptions.strengthMaintenanceMaxReps}`;

  return (
    <div className="space-y-6">
      {/* Hero Long-Term Goals Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        <div className="glass-card rounded-2xl p-4 sm:p-5 border border-lime-400/35">
          <div className="flex items-center gap-2 text-lime-300 text-[11px] font-bold uppercase tracking-wider">
            <Flame className="w-4 h-4" />
            <span>VO2 Max Trajectory</span>
          </div>
          <div className="font-tabular text-xl sm:text-2xl font-bold text-white mt-2">
            {effectiveBaselineVo2 !== null ? fmtNum(effectiveBaselineVo2, 1) : 'Garmin base'} → {assumptions.longTermVo2Target}
            <span className="text-xs font-normal text-slate-400 ml-1">ml/kg/min</span>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            4-phase progression: {effectiveBaselineVo2 === null ? '~' : ''}{trajectory[0].targetVo2} → {trajectory[1].targetVo2} → {trajectory[2].targetVo2} → {trajectory[3].targetVo2} → {trajectory[4].targetVo2} ml/kg/min
          </p>
          <div className="text-[11px] font-tabular text-lime-200 mt-2.5 pt-2 border-t border-white/6">
            {latestVo2 !== null ? (
              <>
                Latest: <strong>{fmtNum(latestVo2, 1)} ml/kg/min</strong>
                {' · '}
                {latestVo2 >= assumptions.longTermVo2Target
                  ? '4-phase goal reached ✓'
                  : `${fmtNum(assumptions.longTermVo2Target - latestVo2, 1)} to goal`}
              </>
            ) : (
              <strong>Log Garmin VO2 to anchor baseline</strong>
            )}
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 sm:p-5 border border-cyan-400/25">
          <div className="flex items-center gap-2 text-cyan-300 text-[11px] font-bold uppercase tracking-wider">
            <HeartPulse className="w-4 h-4" />
            <span>Resting HR Trajectory</span>
          </div>
          <div className="font-tabular text-xl sm:text-2xl font-bold text-white mt-2">
            {assumptions.baselineRhr} → {assumptions.longTermRhrTarget} bpm
          </div>
          <p className="text-xs text-slate-400 mt-1">
            4-phase progression: {trajectory[0].targetRhr} → {trajectory[1].targetRhr} → {trajectory[2].targetRhr} → {trajectory[3].targetRhr} → ≤{trajectory[4].targetRhr} bpm
          </p>
          <div className="text-[11px] font-tabular text-cyan-200 mt-2.5 pt-2 border-t border-white/6">
            Current 7d avg: <strong>{latestRhr !== null ? `${fmtNum(latestRhr, 1)} bpm` : 'Log Garmin daily'}</strong>
          </div>
        </div>

        <div className="glass-card rounded-2xl p-4 sm:p-5 border border-emerald-400/25">
          <div className="flex items-center gap-2 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
            <ShieldCheck className="w-4 h-4" />
            <span>Strength Maintenance Standard</span>
          </div>
          <div className="font-tabular text-sm sm:text-base font-bold text-white mt-2 space-y-0.5">
            <div>Bench {assumptions.benchGoalLb} lb (2 plates)</div>
            <div>Squat {assumptions.squatGoalLb} · Deadlift {assumptions.deadliftGoalLb} (3 plates)</div>
          </div>
          <p className="text-xs text-emerald-200/90 mt-1.5 font-semibold">
            Maintain once hitting {repRange} clean reps
          </p>
          <div className="text-[11px] text-slate-400 mt-2 pt-2 border-t border-white/6">
            Preserves strength on 2–3 crisp sets while shifting recovery budget to aerobic conditioning.
          </div>
        </div>
      </section>

      {/* Dual-Axis Trajectory Chart */}
      <section className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-display font-bold text-white text-base">
              48-Week Cardiovascular Roadmap
            </h3>
            <p className="text-xs text-slate-400">
              Expected Resting HR decline (left axis) vs VO2 max climb (right axis) across Phases 1–4
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-200 border border-cyan-400/30 text-[11px] font-bold w-fit">
            <Activity className="w-3.5 h-3.5" />
            Active: Phase {assumptions.activeMacroPhase}
          </span>
        </div>
        <div className="h-[270px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trajectory} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
              <XAxis dataKey="label" stroke="#94A3B8" fontSize={11} />
              <YAxis
                yAxisId="rhr"
                stroke="#22D3EE"
                fontSize={11}
                domain={['auto', 'auto']}
                unit=" bpm"
              />
              <YAxis
                yAxisId="vo2"
                orientation="right"
                stroke="#A3E635"
                fontSize={11}
                domain={['auto', 'auto']}
              />
              <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Line
                yAxisId="rhr"
                type="monotone"
                dataKey="targetRhr"
                name="Target RHR (bpm)"
                stroke="#22D3EE"
                strokeWidth={2.5}
                strokeDasharray="5 4"
                dot={{ r: 4, fill: '#22D3EE' }}
              />
              <Line
                yAxisId="rhr"
                type="monotone"
                dataKey="actualRhr"
                name="Your RHR"
                stroke="#38BDF8"
                strokeWidth={0}
                dot={{ r: 6, fill: '#38BDF8', stroke: '#fff', strokeWidth: 2 }}
                connectNulls
              />
              <Line
                yAxisId="vo2"
                type="monotone"
                dataKey="targetVo2"
                name="Target VO2 Max"
                stroke="#A3E635"
                strokeWidth={2.5}
                strokeDasharray="5 4"
                dot={{ r: 4, fill: '#A3E635' }}
              />
              <Line
                yAxisId="vo2"
                type="monotone"
                dataKey="actualVo2"
                name="Your VO2"
                stroke="#BEF264"
                strokeWidth={0}
                dot={{ r: 6, fill: '#BEF264', stroke: '#0F172A', strokeWidth: 2 }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* 4 Phase Blueprint Cards */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {MACRO_PHASES.map((phase) => {
          const isActive = assumptions.activeMacroPhase === phase.phaseNumber;
          return (
            <div
              key={phase.phaseNumber}
              className={`glass-card rounded-2xl p-5 border flex flex-col gap-4 transition-all ${
                isActive
                  ? 'border-cyan-400/45 shadow-[0_0_28px_-8px_rgba(34,211,238,0.28)]'
                  : 'border-white/10'
              }`}
            >
              {/* Card Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        isActive
                          ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                          : 'bg-white/8 text-slate-300 border-white/10'
                      }`}
                    >
                      Phase {phase.phaseNumber}
                    </span>
                    <span className="font-tabular text-xs font-semibold text-slate-400">
                      {phase.weeksRange}
                    </span>
                    {isActive && (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-lime-300">
                        ● Active
                      </span>
                    )}
                  </div>
                  <h4 className="font-display font-bold text-white text-lg mt-1.5">
                    {phase.name}
                  </h4>
                  <p className="text-xs text-slate-400 mt-0.5">{phase.subtitle}</p>
                </div>

                {!isActive && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAssumptions({ activeMacroPhase: phase.phaseNumber })
                    }
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-white/6 hover:bg-cyan-500/20 text-slate-200 hover:text-cyan-200 border border-white/10 hover:border-cyan-400/35 text-[11px] font-semibold cursor-pointer"
                  >
                    Set Active
                  </button>
                )}
              </div>

              {/* Targets Row */}
              <div className="grid grid-cols-3 gap-2 text-center font-tabular">
                <div className="p-2.5 rounded-xl bg-[#090D16] border border-lime-400/20">
                  <div className="text-[10px] text-slate-400 uppercase font-sans font-semibold">VO2 Max</div>
                  <div className="text-xs sm:text-sm font-bold text-lime-300 mt-0.5">
                    {vo2TargetLabel(phase, assumptions, effectiveBaselineVo2)}
                  </div>
                  <div className="text-[9px] text-slate-500 mt-0.5">{phase.vo2DeltaLabel}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#090D16] border border-white/8">
                  <div className="text-[10px] text-slate-400 uppercase font-sans font-semibold">RHR</div>
                  <div className="text-xs sm:text-sm font-bold text-cyan-300 mt-0.5">
                    {rhrTargetLabel(phase, assumptions)}
                  </div>
                  <div className="text-[9px] text-slate-500 mt-0.5">bpm</div>
                </div>
                <div className="p-2.5 rounded-xl bg-[#090D16] border border-white/8">
                  <div className="text-[10px] text-slate-400 uppercase font-sans font-semibold">Cardio / Wk</div>
                  <div className="text-[11px] sm:text-xs font-bold text-white mt-0.5">
                    {phase.weeklyCardioRange.replace(' min/wk', 'm')}
                  </div>
                  <div className="text-[9px] text-slate-500 mt-0.5">planned</div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  <span>Cardio Zone Split</span>
                  <span className="font-tabular text-rose-300">{phase.treadmillTargetDelta}</span>
                </div>
                <CardioSplitBar phase={phase} />
              </div>
              <CardioProtocol phase={phase} />
              <StrengthStrategy phase={phase} />
              <div className="pt-1 border-t border-white/6 mt-auto">
                <GraduationChecklist phase={phase} />
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
