import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Flame,
  HeartPulse,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Trophy,
} from 'lucide-react';
import { useState } from 'react';
import { ProgressRing } from '../components/ProgressRing';
import { RoadmapPanel } from '../components/RoadmapPanel';
import { SegmentedTabs, fmtNum } from '../components/ui';
import { MACRO_PHASES } from '../data/longTermRoadmap';
import { weekLabel } from '../engine/schedule';
import type { ComputedWorkbook, GlobalAssumptions } from '../engine/types';

type DashboardSubTab = 'telemetry' | 'roadmap';

interface DashboardViewProps {
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  onUpdateAssumptions: (patch: Partial<GlobalAssumptions>) => void;
  isDemoMode: boolean;
  onEnableDemo: () => void;
}

const TOOLTIP_STYLE = {
  backgroundColor: '#0C1220',
  border: '1px solid rgba(255,255,255,0.12)',
  borderRadius: '12px',
  color: '#F1F5F9',
  fontSize: '12px',
};

function EmptyChartNote({ text }: { text: string }) {
  return (
    <div className="h-[220px] flex flex-col items-center justify-center text-center px-6 border border-dashed border-white/10 rounded-xl bg-white/[0.015]">
      <Activity className="w-6 h-6 text-slate-600 mb-2" />
      <p className="text-xs text-slate-400 max-w-xs">{text}</p>
    </div>
  );
}

export function DashboardView({
  computed,
  assumptions,
  onUpdateAssumptions,
  isDemoMode,
  onEnableDemo,
}: DashboardViewProps) {
  const [subTab, setSubTab] = useState<DashboardSubTab>('telemetry');
  const { dashboard, weeklyMetrics } = computed;
  const { adherence, strengthMilestones, recoveryMilestones } = dashboard;

  const hasAnyE1rm = weeklyMetrics.some(
    (w) => w.benchE1rm !== null || w.squatE1rm !== null || w.deadliftE1rm !== null
  );
  const hasAnyRhr = weeklyMetrics.some((w) => w.rhr7dEnd !== null);
  const hasAnyVo2 = weeklyMetrics.some((w) => w.vo2Mean !== null);
  const hasAnyTreadmill = weeklyMetrics.some((w) => w.testHr !== null);
  const hasAnyData =
    adherence.sessionsDone > 0 ||
    adherence.setsDone > 0 ||
    adherence.cardioMinDone > 0 ||
    hasAnyRhr;

  const e1rmData = weeklyMetrics.map((w) => ({
    name: weekLabel(w.week),
    Bench: w.benchE1rm !== null ? Number(w.benchE1rm.toFixed(1)) : null,
    Squat: w.squatE1rm !== null ? Number(w.squatE1rm.toFixed(1)) : null,
    Deadlift: w.deadliftE1rm !== null ? Number(w.deadliftE1rm.toFixed(1)) : null,
  }));

  const cardioData = weeklyMetrics.map((w) => ({
    name: weekLabel(w.week),
    Planned: w.planMin,
    Actual: w.actualMin ?? 0,
  }));

  const rhrData = weeklyMetrics.map((w) => ({
    name: weekLabel(w.week),
    '7d Avg': w.rhr7dEnd !== null ? Number(w.rhr7dEnd.toFixed(1)) : null,
    '28d Avg': w.rhr28dEnd !== null ? Number(w.rhr28dEnd.toFixed(1)) : null,
  }));

  const vo2Data = weeklyMetrics.map((w) => ({
    name: weekLabel(w.week),
    'VO2 Max': w.vo2Mean !== null ? Number(w.vo2Mean.toFixed(1)) : null,
  }));

  const treadmillData = computed.treadmillTests.map((t) => ({
    name: weekLabel(t.week),
    'Final 5m HR': t.matchedSettings === 'Yes' ? t.final5mHr : null,
  }));

  const rhrGoal = recoveryMilestones.find((m) => m.id === 'rhr')?.target ?? 60;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-widest text-cyan-300/80">
            {subTab === 'telemetry'
              ? `Phase ${assumptions.activeMacroPhase} · W0–W12 Hybrid Telemetry`
              : '48-Week Cardiovascular & Strength Journey'}
          </p>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-0.5">
            {subTab === 'telemetry' ? 'Performance Dashboard' : '4-Phase Long-Term Roadmap'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <SegmentedTabs
            value={subTab}
            onChange={setSubTab}
            options={[
              { id: 'telemetry', label: 'Phase 1 Telemetry' },
              { id: 'roadmap', label: '4-Phase Roadmap' },
            ]}
          />
          {subTab === 'telemetry' && !hasAnyData && !isDemoMode && (
            <button
              type="button"
              onClick={onEnableDemo}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/35 text-xs font-semibold cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Sample Data
            </button>
          )}
        </div>
      </div>

      {subTab === 'roadmap' ? (
        <RoadmapPanel
          computed={computed}
          assumptions={assumptions}
          onUpdateAssumptions={onUpdateAssumptions}
        />
      ) : (
        <>
          {/* Compact 4-Phase Long-Term Journey Strip */}
          <section className="glass-card rounded-2xl p-4 sm:p-5 border border-cyan-400/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                  4-Phase Long-Term Journey
                </span>
                <span className="text-[11px] font-tabular text-slate-400">
                  RHR Goal: {assumptions.baselineRhr} → {assumptions.longTermRhrTarget} bpm
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {MACRO_PHASES.map((p) => {
                  const active = assumptions.activeMacroPhase === p.phaseNumber;
                  return (
                    <div
                      key={p.phaseNumber}
                      className={`px-3 py-2 rounded-xl border text-left ${
                        active
                          ? 'bg-cyan-500/15 border-cyan-400/40 text-white'
                          : 'bg-white/[0.025] border-white/8 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider">
                        <span>P{p.phaseNumber}</span>
                        <span className="font-tabular opacity-80">{p.weeksRange.replace('Weeks ', 'W')}</span>
                      </div>
                      <div className="font-tabular text-[11px] mt-0.5 truncate">
                        RHR {p.phaseNumber === 4 ? `≤${p.rhrTargetBpm}` : `→${p.rhrTargetBpm}`} · {p.vo2DeltaLabel.split(' ')[0]}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('roadmap')}
              className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-200 border border-cyan-400/35 text-xs font-bold cursor-pointer"
            >
              Open Roadmap
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>

      {/* Plan Adherence Hero Strip */}
      <section className="glass-card rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2 mb-5">
          <Trophy className="w-4 h-4 text-lime-300" />
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
            Plan Adherence
          </h3>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:gap-6">
          <ProgressRing
            value={adherence.sessionsPct}
            color="#22D3EE"
            label="Sessions"
            centerText={`${Math.round(adherence.sessionsPct * 100)}%`}
            sublabel={`${adherence.sessionsDone} / ${adherence.sessionsPlanned}`}
          />
          <ProgressRing
            value={adherence.cardioPct}
            color="#38BDF8"
            label="Cardio Min"
            centerText={`${Math.round(adherence.cardioPct * 100)}%`}
            sublabel={`${Math.round(adherence.cardioMinDone).toLocaleString()} / ${adherence.cardioMinPlanned.toLocaleString()}`}
          />
          <ProgressRing
            value={adherence.setsPct}
            color="#A3E635"
            label="Working Sets"
            centerText={`${Math.round(adherence.setsPct * 100)}%`}
            sublabel={`${adherence.setsDone.toLocaleString()} / ${adherence.setsPlanned.toLocaleString()}`}
          />
        </div>
        {adherence.sessionsDropped > 0 && (
          <p className="mt-4 text-center text-xs text-rose-200">
            {adherence.sessionsDropped} {adherence.sessionsDropped === 1 ? 'workout' : 'workouts'}{' '}
            dropped by break days, counted as missed.
          </p>
        )}
      </section>

      {/* Strength Milestones */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-cyan-300" />
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
            Strength Milestones
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {strengthMilestones.map((m) => {
            const accent =
              m.id === 'bench'
                ? { bar: 'from-cyan-400 to-sky-400', text: 'text-cyan-300', ring: 'border-cyan-400/20' }
                : m.id === 'squat'
                  ? { bar: 'from-lime-400 to-emerald-400', text: 'text-lime-300', ring: 'border-lime-400/20' }
                  : { bar: 'from-indigo-400 to-violet-400', text: 'text-indigo-300', ring: 'border-indigo-400/20' };
            const pct = m.pctOfGoal !== null ? Math.min(1.15, m.pctOfGoal) : 0;
            return (
              <div
                key={m.id}
                className={`glass-card rounded-2xl p-4 sm:p-5 border ${
                  m.isMaintaining ? 'border-emerald-400/40' : accent.ring
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        {m.label}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/6 text-slate-300">
                        {m.plateLabel}
                      </span>
                    </div>
                    <div className="font-tabular text-2xl font-bold text-white mt-1">
                      {m.bestLoggedE1rm !== null
                        ? `${fmtNum(m.bestLoggedE1rm, 1)} lb`
                        : `${fmtNum(m.reportedE1rm, 1)} lb`}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {m.bestLoggedE1rm !== null
                        ? 'Best logged e1RM'
                        : `Reported e1RM (${m.baselineWeight}×${m.baselineReps})`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-tabular text-lg font-bold ${accent.text}`}>
                      {m.pctOfGoal !== null ? `${Math.round(m.pctOfGoal * 100)}%` : '—'}
                    </div>
                    <div className="font-tabular text-[11px] text-slate-400">
                      Goal {m.goalLb} lb
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {m.isMaintaining ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                      <ShieldCheck className="w-3 h-3" />
                      Maintaining ✓ ({m.maintenanceRepRange})
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 text-slate-300 border border-white/10">
                      Maintain at {m.goalLb} lb × {m.maintenanceRepRange}
                    </span>
                  )}
                </div>
                <div className="mt-3 h-2 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${
                      m.isMaintaining ? 'from-emerald-400 to-lime-400' : accent.bar
                    } transition-all duration-700`}
                    style={{ width: `${Math.min(100, pct * 100)}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 mt-2">
                  <span>
                    {m.bestWorkingSetOverall
                      ? `Best set: ${m.bestWorkingSetOverall.weightLb}×${m.bestWorkingSetOverall.reps}`
                      : `Baseline: ${fmtNum(m.reportedE1rm, 1)} lb`}
                  </span>
                  <span>
                    {m.isMaintaining
                      ? 'Goal standard locked'
                      : m.bestLoggedE1rm !== null
                        ? m.bestLoggedE1rm >= m.goalLb
                          ? 'Hit goal × 5–8 to maintain'
                          : `${fmtNum(m.goalLb - m.bestLoggedE1rm, 1)} lb to go`
                        : 'Log final set to track'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Cardio & Recovery */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <HeartPulse className="w-4 h-4 text-rose-300" />
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
            Cardio & Recovery
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {recoveryMilestones.map((m) => {
            const lowerIsBetter = m.id === 'rhr' || m.id === 'treadmill';
            const deltaGood =
              m.change !== null && (lowerIsBetter ? m.change <= 0 : m.change >= 0);
            return (
              <div key={m.id} className="glass-card rounded-2xl p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {m.label}
                  </span>
                  {m.id === 'vo2' ? (
                    <Flame className="w-4 h-4 text-amber-300" />
                  ) : (
                    <HeartPulse className="w-4 h-4 text-rose-300" />
                  )}
                </div>
                <div className="flex items-baseline gap-2 mt-1.5">
                  <span className="font-tabular text-2xl font-bold text-white">
                    {m.latest !== null ? fmtNum(m.latest, 1) : '—'}
                  </span>
                  <span className="text-xs text-slate-400">{m.unit}</span>
                  {m.change !== null && (
                    <span
                      className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                        deltaGood
                          ? 'bg-lime-500/15 text-lime-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {m.change > 0 ? '+' : ''}
                      {fmtNum(m.change, 1)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 mt-3 pt-2.5 border-t border-white/6">
                  <span>Baseline: {m.baseline !== null ? fmtNum(m.baseline, 1) : '—'}</span>
                  <span>Target: {m.target !== null ? fmtNum(m.target, 1) : '—'}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* All 5 Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Estimated 1RM by Week */}
        <div className="glass-card rounded-2xl p-4 sm:p-5 lg:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h4 className="font-display font-bold text-white text-sm sm:text-base">
                Estimated 1RM by week (lb)
              </h4>
              <p className="text-[11px] text-slate-400">
                Final scheduled working set on main barbell lifts
              </p>
            </div>
          </div>
          {hasAnyE1rm ? (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={e1rmData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="Bench" stroke="#22D3EE" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                  <Line type="monotone" dataKey="Squat" stroke="#A3E635" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                  <Line type="monotone" dataKey="Deadlift" stroke="#818CF8" strokeWidth={2.5} dot={{ r: 3.5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Log your final set on Bench Press, Deadlift, or Back Squat to populate weekly e1RM curves." />
          )}
        </div>

        {/* 2. Cardio Minutes by Week */}
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Cardio minutes by week
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Planned vs actual logged minutes, week by week
          </p>
          <div className="h-[230px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cardioData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Planned" fill="#334155" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual" fill="#22D3EE" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Resting HR Rolling Averages */}
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Resting HR rolling averages (bpm)
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Trailing 7-day & 28-day week-end averages vs {rhrGoal} bpm target
          </p>
          {hasAnyRhr ? (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rhrData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine y={rhrGoal} stroke="#A3E635" strokeDasharray="4 4" strokeOpacity={0.65} />
                  <Line type="monotone" dataKey="7d Avg" stroke="#22D3EE" strokeWidth={2.5} dot={{ r: 3 }} connectNulls />
                  <Line type="monotone" dataKey="28d Avg" stroke="#FBBF24" strokeWidth={2} dot={{ r: 2.5 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Enter daily resting HR in Track → Garmin Daily to chart 7-day and 28-day rolling averages." />
          )}
        </div>

        {/* 4. Weekly VO2 Max */}
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Weekly VO2 max (ml/kg/min)
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Mean Garmin VO2 max readings recorded each week
          </p>
          {hasAnyVo2 ? (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={vo2Data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="VO2 Max" stroke="#A3E635" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Record Garmin VO2 max estimates whenever they update to plot your aerobic trend." />
          )}
        </div>

        {/* 5. Fixed-Workload Treadmill HR */}
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Fixed-workload treadmill HR (bpm)
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Final 5-min mean HR for matched tests (W1, 2, 4, 6, 8, 10, 12)
          </p>
          {hasAnyTreadmill ? (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={treadmillData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Line type="monotone" dataKey="Final 5m HR" stroke="#FB7185" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Complete a matched treadmill test in Track → Treadmill Tests to chart cardiac drift over time." />
          )}
        </div>
      </section>

      <p className="text-[11px] text-slate-500 text-center pt-1">
        Actual charts populate as training is logged. e1RM is an estimate, not a tested maximum.
      </p>
        </>
      )}
    </div>
  );
}
