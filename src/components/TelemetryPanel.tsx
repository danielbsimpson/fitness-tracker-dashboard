import { useEffect, useState } from 'react';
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
  Calendar,
  CheckCircle2,
  Circle,
  Coffee,
  Flame,
  HeartPulse,
  RotateCcw,
  ShieldCheck,
  TrendingUp,
  Trophy,
  XCircle,
} from 'lucide-react';
import {
  computeGoalProgressBars,
  computeTimeHorizonProgress,
  type DashboardScope,
} from '../engine/dashboardProgress';
import { weekLabel } from '../engine/schedule';
import type { ComputedWorkbook, DayOfWeek, GlobalAssumptions } from '../engine/types';
import { ProgressRing } from './ProgressRing';
import { CHART_TOOLTIP_STYLE, SegmentedTabs, fmtNum } from './ui';

function EmptyChartNote({ text }: { text: string }) {
  return (
    <div className="h-[220px] flex flex-col items-center justify-center text-center px-6 border border-dashed border-white/10 rounded-xl bg-white/[0.015]">
      <Activity className="w-6 h-6 text-slate-600 mb-2" />
      <p className="text-xs text-slate-400 max-w-xs">{text}</p>
    </div>
  );
}

interface TelemetryPanelProps {
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  currentWeek?: number;
  onJumpToSession?: (week: number, day: DayOfWeek) => void;
}

/** Live results from logged training: week/month/phase progress, goal bars, and trend charts. */
export function TelemetryPanel({
  computed,
  assumptions,
  currentWeek,
  onJumpToSession,
}: TelemetryPanelProps) {
  const [scope, setScope] = useState<DashboardScope>('week');
  const [inspectedWeek, setInspectedWeek] = useState<number | null>(null);

  useEffect(() => {
    setInspectedWeek(null);
  }, [currentWeek]);

  const horizon = computeTimeHorizonProgress(
    computed,
    assumptions,
    inspectedWeek ?? currentWeek
  );
  const goals = computeGoalProgressBars(computed, assumptions);

  const isInspectingOtherWeek =
    currentWeek !== undefined &&
    inspectedWeek !== null &&
    inspectedWeek !== currentWeek;

  const activeAdherence =
    scope === 'week'
      ? horizon.week.adherence
      : scope === 'month'
        ? horizon.month.adherence
        : horizon.phase.adherence;

  const activeScopeTitle =
    scope === 'week'
      ? horizon.focusWeekInfo.label
      : scope === 'month'
        ? horizon.month.label
        : horizon.phase.label;

  const { weeklyMetrics } = computed;
  const { vo2, rhr, treadmill, strength } = goals;
  const rhrGoal = rhr.phaseTarget;
  const vo2Goal = vo2.phaseTarget;

  const hasAnyE1rm = weeklyMetrics.some(
    (w) => w.benchE1rm !== null || w.squatE1rm !== null || w.deadliftE1rm !== null,
  );
  const hasAnyRhr = weeklyMetrics.some((w) => w.rhr7dEnd !== null);
  const hasAnyVo2 = weeklyMetrics.some((w) => w.vo2Mean !== null);
  const hasAnyTreadmill = weeklyMetrics.some((w) => w.testHr !== null);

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

  const horizonCards: Array<{
    id: DashboardScope;
    title: string;
    sublabel: string;
    adherence: typeof activeAdherence;
    accentText: string;
    barClass: string;
    activeBorder: string;
  }> = [
    {
      id: 'week',
      title: `This Week (${horizon.week.label})`,
      sublabel: horizon.week.sublabel,
      adherence: horizon.week.adherence,
      accentText: 'text-cyan-300',
      barClass: 'from-cyan-400 to-sky-400',
      activeBorder: 'border-cyan-400/55 shadow-[0_0_24px_-8px_rgba(34,211,238,0.35)]',
    },
    {
      id: 'month',
      title: horizon.month.label,
      sublabel: horizon.month.sublabel,
      adherence: horizon.month.adherence,
      accentText: 'text-amber-300',
      barClass: 'from-amber-400 to-orange-400',
      activeBorder: 'border-amber-400/55 shadow-[0_0_24px_-8px_rgba(251,191,36,0.3)]',
    },
    {
      id: 'phase',
      title: horizon.phase.label,
      sublabel: `${horizon.phase.weeksCompleted}/${horizon.phase.totalTrainingWeeks} wks done`,
      adherence: horizon.phase.adherence,
      accentText: 'text-lime-300',
      barClass: 'from-lime-400 to-emerald-400',
      activeBorder: 'border-lime-400/55 shadow-[0_0_24px_-8px_rgba(163,230,53,0.3)]',
    },
  ];

  const adherenceBars = [
    {
      label: 'Sessions',
      done: activeAdherence.sessionsDone,
      planned: activeAdherence.sessionsPlanned,
      pct: Math.round(activeAdherence.sessionsPct * 100),
      unit: '',
      remaining: Math.max(0, activeAdherence.sessionsPlanned - activeAdherence.sessionsDone),
      barClass: 'from-cyan-400 to-sky-400',
      textClass: 'text-cyan-300',
    },
    {
      label: 'Cardio Min',
      done: Math.round(activeAdherence.cardioMinDone),
      planned: activeAdherence.cardioMinPlanned,
      pct: Math.round(activeAdherence.cardioPct * 100),
      unit: ' min',
      remaining: Math.max(0, Math.round(activeAdherence.cardioMinPlanned - activeAdherence.cardioMinDone)),
      barClass: 'from-sky-400 to-indigo-400',
      textClass: 'text-sky-300',
    },
    {
      label: 'Working Sets',
      done: activeAdherence.setsDone,
      planned: activeAdherence.setsPlanned,
      pct: Math.round(activeAdherence.setsPct * 100),
      unit: '',
      remaining: Math.max(0, activeAdherence.setsPlanned - activeAdherence.setsDone),
      barClass: 'from-lime-400 to-emerald-400',
      textClass: 'text-lime-300',
    },
  ];

  return (
    <div className="space-y-6">
      <Results computed={computed}/>
      {/* 4. Strength Goals (Bench · Squat · Deadlift Progress Bars) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-cyan-300" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
              Strength Goals
            </h3>
          </div>
          <span className="font-tabular text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/30">
            {strength.maintainingCount}/3 maintaining
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {strength.items.map(({ milestone: m, loggedPct, reportedPct }) => {
            const accent =
              m.id === 'bench'
                ? {
                    bar: 'from-cyan-400 to-sky-400',
                    text: 'text-cyan-300',
                    ring: 'border-cyan-400/20',
                  }
                : m.id === 'squat'
                  ? {
                      bar: 'from-lime-400 to-emerald-400',
                      text: 'text-lime-300',
                      ring: 'border-lime-400/20',
                    }
                  : {
                      bar: 'from-indigo-400 to-violet-400',
                      text: 'text-indigo-300',
                      ring: 'border-indigo-400/20',
                    };
            const hasLogged = m.bestLoggedE1rm !== null;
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
                      {hasLogged
                        ? `${fmtNum(m.bestLoggedE1rm, 1)} lb`
                        : `${fmtNum(m.reportedE1rm, 1)} lb`}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {hasLogged
                        ? 'Estimated 1RM · best logged'
                        : `Reported e1RM (${m.baselineWeight}×${m.baselineReps})`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-tabular text-lg font-bold ${hasLogged ? accent.text : 'text-slate-400'}`}>
                      {hasLogged && m.pctOfGoal !== null
                        ? `${Math.round(m.pctOfGoal * 100)}%`
                        : `${Math.round(reportedPct)}%`}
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
                  {hasLogged ? (
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${
                        m.isMaintaining ? 'from-emerald-400 to-lime-400' : accent.bar
                      } transition-all duration-700`}
                      style={{ width: `${loggedPct}%` }}
                    />
                  ) : (
                    <div
                      className="h-full rounded-full bg-slate-400/45 transition-all duration-700"
                      style={{ width: `${reportedPct}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 mt-2">
                  <span>
                    {m.bestWorkingSetOverall
                      ? `Actual best set: ${m.bestWorkingSetOverall.weightLb}×${m.bestWorkingSetOverall.reps}`
                      : `Reported baseline: ${Math.round(reportedPct)}%`}
                  </span>
                  <span>
                    {m.isMaintaining
                      ? 'Goal standard locked'
                      : hasLogged
                        ? m.bestLoggedE1rm! >= m.goalLb
                          ? 'Maintenance not yet qualified'
                          : `${fmtNum(m.goalLb - m.bestLoggedE1rm!, 1)} lb to go`
                        : 'Log sets to track'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. VO2 Max & Heart Rate Goals (Always-Visible Progress Bars) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-lime-300" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
              VO2 Max &amp; Heart Rate Goals
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-400">
            Phase {goals.phaseNumber} &amp; 4-Phase Targets
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* VO2 Max Progress Bar Card */}
          <div className="glass-card rounded-2xl p-4 sm:p-5 border border-lime-400/30 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-lime-300">
                VO2 Max
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-lime-500/15 text-lime-200 border border-lime-400/30">
                {Math.round(vo2.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {vo2.latest !== null ? fmtNum(vo2.latest, 1) : '—'}
              </span>
              <span className="text-xs text-slate-400">ml/kg/min</span>
              {vo2.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    vo2.change >= 0
                      ? 'bg-lime-500/15 text-lime-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {vo2.change > 0 ? '+' : ''}
                  {fmtNum(vo2.change, 1)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-slate-300 font-semibold">
                  Phase {goals.phaseNumber} Goal ({vo2.isEstimatedBaseline ? '~' : ''}
                  {fmtNum(vo2.startValue, 1)} → {fmtNum(vo2.phaseTarget, 1)})
                </span>
                <span className="text-lime-300 font-bold">{Math.round(vo2.phasePct)}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-lime-400 to-emerald-400 transition-all duration-700"
                  style={{ width: `${vo2.phasePct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-slate-400">
                  4-Phase Goal (→ {fmtNum(vo2.longTermTarget, 1)} ml/kg/min)
                </span>
                <span className="text-slate-200 font-semibold">
                  {Math.round(vo2.longTermPct)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-lime-300/70 transition-all duration-700"
                  style={{ width: `${vo2.longTermPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 pt-2 border-t border-white/6">
              <span>
                Baseline:{' '}
                {vo2.baseline !== null
                  ? fmtNum(vo2.baseline, 1)
                  : 'Log Garmin VO2'}
              </span>
              <span>Target: {fmtNum(vo2.phaseTarget, 1)}</span>
            </div>
          </div>

          {/* Resting HR Progress Bar Card */}
          <div className="glass-card rounded-2xl p-4 sm:p-5 border border-cyan-400/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                Resting HR (7d)
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-200 border border-cyan-400/30">
                {Math.round(rhr.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {rhr.latest !== null ? fmtNum(rhr.latest, 1) : '—'}
              </span>
              <span className="text-xs text-slate-400">bpm</span>
              {rhr.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    rhr.change <= 0
                      ? 'bg-lime-500/15 text-lime-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {rhr.change > 0 ? '+' : ''}
                  {fmtNum(rhr.change, 1)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-slate-300 font-semibold">
                  Phase {goals.phaseNumber} Goal ({rhr.startValue} → {rhr.phaseTarget} bpm)
                </span>
                <span className="text-cyan-300 font-bold">{Math.round(rhr.phasePct)}%</span>
              </div>
              <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-sky-400 transition-all duration-700"
                  style={{ width: `${rhr.phasePct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-slate-400">
                  4-Phase Goal ({rhr.startValue} → ≤{rhr.longTermTarget} bpm)
                </span>
                <span className="text-slate-200 font-semibold">
                  {Math.round(rhr.longTermPct)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-cyan-300/70 transition-all duration-700"
                  style={{ width: `${rhr.longTermPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 pt-2 border-t border-white/6">
              <span>Start: {rhr.startValue} bpm</span>
              <span>Target: ≤{rhr.phaseTarget} bpm</span>
            </div>
          </div>

          {/* Treadmill HR Progress Bar Card */}
          <div className="glass-card rounded-2xl p-4 sm:p-5 border border-rose-400/25 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                Treadmill HR
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-400/30">
                {Math.round(treadmill.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {treadmill.latest !== null ? fmtNum(treadmill.latest, 0) : '—'}
              </span>
              <span className="text-xs text-slate-400">bpm</span>
              {treadmill.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    treadmill.change <= 0
                      ? 'bg-lime-500/15 text-lime-300'
                      : 'bg-rose-500/15 text-rose-300'
                  }`}
                >
                  {treadmill.change > 0 ? '+' : ''}
                  {fmtNum(treadmill.change, 0)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-slate-300 font-semibold">
                  Phase {goals.phaseNumber} Goal (
                  {treadmill.baseline !== null && treadmill.target !== null
                    ? `${fmtNum(treadmill.baseline, 0)} → ${fmtNum(treadmill.target, 0)} bpm`
                    : `−${treadmill.targetDropBpm} bpm vs W1`}
                  )
                </span>
                <span className="text-rose-300 font-bold">
                  {Math.round(treadmill.phasePct)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-400 transition-all duration-700"
                  style={{ width: `${treadmill.phasePct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <HeartPulse className="w-3.5 h-3.5 text-rose-300/80 shrink-0" />
              <span>
                {treadmill.baseline === null
                  ? 'Complete W1 test in Track to set baseline'
                  : `Matched final 5-min HR target (−${treadmill.targetDropBpm} bpm)`}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-slate-400 pt-2 border-t border-white/6">
              <span>
                W1 Base: {treadmill.baseline !== null ? `${fmtNum(treadmill.baseline, 0)} bpm` : '—'}
              </span>
              <span>
                Target: {treadmill.target !== null ? `≤${fmtNum(treadmill.target, 0)} bpm` : `−${treadmill.targetDropBpm} bpm`}
              </span>
            </div>
          </div>
        </div>
      </section>

      <details>
        <summary>Explore workouts by week, month and phase</summary>
      {/* 1. Where You Are Now — Week / Month / Phase Overview */}
      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-300" />
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
                Where You Are Now
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5 font-tabular">
              {horizon.focusWeekInfo.name} · {horizon.month.label} · {horizon.phase.label}
              {horizon.focusWeekInfo.weekStartLabel
                ? ` · Week of ${horizon.focusWeekInfo.weekStartLabel}`
                : ''}
            </p>
          </div>
          {isInspectingOtherWeek && (
            <button
              type="button"
              onClick={() => setInspectedWeek(null)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/8 hover:bg-white/14 text-cyan-200 border border-white/10 text-[11px] font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              Back to current
            </button>
          )}
        </div>

        {/* 3 Horizon Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {horizonCards.map((card) => {
            const isSelected = scope === card.id;
            const pct = Math.round(card.adherence.overallPct * 100);
            return (
              <button
                key={card.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setScope(card.id)}
                className={`text-left rounded-2xl p-3.5 sm:p-4 border transition-all cursor-pointer bg-[#090D16]/75 ${
                  isSelected
                    ? card.activeBorder
                    : 'border-white/10 hover:border-white/20 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className={`text-[11px] font-bold uppercase tracking-wider ${card.accentText}`}>
                      {card.title}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {card.sublabel}
                    </div>
                  </div>
                  <div className="font-tabular text-xl font-bold text-white leading-none shrink-0">
                    {pct}%
                  </div>
                </div>
                <div className="mt-2.5 h-2 rounded-full bg-white/8 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${card.barClass} transition-all duration-500`}
                    style={{ width: `${Math.min(100, pct)}%` }}
                  />
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-tabular text-slate-400">
                  <span>
                    <strong className="text-slate-200">{card.adherence.sessionsDone}</strong>/
                    {card.adherence.sessionsPlanned} workouts
                  </span>
                  <span>
                    <strong className="text-slate-200">
                      {Math.round(card.adherence.cardioMinDone)}
                    </strong>
                    /{card.adherence.cardioMinPlanned}m
                  </span>
                  <span>
                    <strong className="text-slate-200">{card.adherence.setsDone}</strong>/
                    {card.adherence.setsPlanned} sets
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Phase Week Strip */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Phase {horizon.phase.phaseNumber} Timeline (tap any week to inspect)</span>
            <span className="font-tabular text-slate-300">
              Week {horizon.focusWeekInfo.weekIndexInTimeline} of{' '}
              {horizon.focusWeekInfo.totalTimelineWeeks}
            </span>
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {horizon.phase.weekStrip.map((w) => {
              const pillCls =
                w.status === 'completed'
                  ? 'bg-lime-500/15 text-lime-200 border-lime-400/40'
                  : w.status === 'in-progress'
                    ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40'
                    : w.status === 'vacation'
                      ? 'bg-orange-500/15 text-orange-200 border-orange-400/35'
                      : 'bg-white/[0.03] text-slate-400 border-white/10 hover:text-slate-200';
              const barColor =
                w.status === 'completed'
                  ? 'bg-lime-400'
                  : w.status === 'in-progress'
                    ? 'bg-cyan-400'
                    : w.status === 'vacation'
                      ? 'bg-orange-400/70'
                      : 'bg-slate-600';
              return (
                <button
                  key={w.weekId}
                  type="button"
                  onClick={() => setInspectedWeek(w.weekId)}
                  aria-pressed={w.isCurrent}
                  title={`${w.label} · ${w.phase} · ${w.sessionsDone}/${w.sessionsPlanned} workouts`}
                  className={`shrink-0 min-w-[48px] px-2 py-1.5 rounded-xl border text-center transition-all cursor-pointer ${pillCls} ${
                    w.isCurrent ? 'ring-2 ring-white/80 ring-offset-1 ring-offset-[#0D1320]' : ''
                  }`}
                >
                  <div className="font-tabular text-[11px] font-bold leading-none">
                    {w.label}
                  </div>
                  <div className="mt-1.5 h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{
                        width: `${w.status === 'vacation' ? 100 : Math.min(100, w.completionPct)}%`,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Focused Week Workouts Breakdown */}
        {horizon.focusWeekInfo.kind === 'vacation' ? (
          <div className="rounded-xl p-3 bg-orange-500/10 border border-orange-400/30 flex items-center gap-2.5 text-xs text-orange-100">
            <Coffee className="w-4 h-4 text-orange-300 shrink-0" />
            <span>
              <strong>{horizon.focusWeekInfo.name}</strong> — recovery week off with no scheduled workouts.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {horizon.week.days.map((d) => {
              const isDone = d.status === 'Done';
              const isSkipped = d.status === 'Skipped';
              const isInProgress =
                !isDone &&
                !isSkipped &&
                (d.status === 'In progress' || d.setsDone > 0 || d.cardioDoneMin > 0);
              const statusBorder = d.isDropped
                ? 'border-rose-400/30 bg-rose-500/[0.06]'
                : isDone
                  ? 'border-lime-400/35 bg-lime-500/[0.06]'
                  : isInProgress
                    ? 'border-cyan-400/35 bg-cyan-500/[0.06]'
                    : 'border-white/8 bg-[#090D16]/60';
              const isQuality = d.hrZoneType === 'interval' || d.hrZoneType === 'threshold';
              return (
                <button
                  key={d.day}
                  type="button"
                  disabled={!onJumpToSession}
                  onClick={() => onJumpToSession?.(horizon.focusWeekInfo.weekId, d.day)}
                  className={`text-left rounded-xl p-2.5 border transition-all min-w-0 ${statusBorder} ${
                    onJumpToSession ? 'hover:border-white/25 cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-tabular text-[11px] font-bold text-slate-200 truncate">
                      {d.calendarDay ? d.calendarDay.slice(0, 3) : 'Drop'}
                    </span>
                    {d.isDropped || isSkipped ? (
                      <XCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                    ) : isInProgress ? (
                      <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0" />
                    ) : (
                      <Circle className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-1" title={d.trainingFocus}>
                    {d.trainingFocus}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-tabular text-slate-300">
                    <span>
                      {d.setsDone}/{d.setsPlanned}s
                    </span>
                    <span className="text-slate-600">·</span>
                    <span>
                      {Math.round(d.cardioDoneMin)}/{d.cardioPlanMin}m
                    </span>
                    {isQuality && (
                      <span
                        className={`ml-auto px-1 py-px rounded text-[8px] font-bold uppercase ${
                          d.hrZoneType === 'interval'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-amber-500/20 text-amber-200'
                        }`}
                      >
                        {d.hrZoneType === 'interval' ? 'VO2' : 'THR'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 2. Work Completed — Sessions, Cardio Min & Working Sets */}
      <section className="glass-card rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Trophy className="w-4 h-4 text-lime-300" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-200">
              Work Completed · {activeScopeTitle}
            </h3>
          </div>
          <SegmentedTabs
            value={scope}
            onChange={setScope}
            options={[
              { id: 'week', label: 'This Week' },
              { id: 'month', label: 'This Month' },
              { id: 'phase', label: 'Full Phase' },
            ]}
          />
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-6">
          <ProgressRing
            value={activeAdherence.sessionsPct}
            color="#22D3EE"
            label="Sessions"
            centerText={`${Math.round(activeAdherence.sessionsPct * 100)}%`}
            sublabel={`${activeAdherence.sessionsDone} / ${activeAdherence.sessionsPlanned}`}
          />
          <ProgressRing
            value={activeAdherence.cardioPct}
            color="#38BDF8"
            label="Cardio Min"
            centerText={`${Math.round(activeAdherence.cardioPct * 100)}%`}
            sublabel={`${Math.round(activeAdherence.cardioMinDone).toLocaleString()} / ${activeAdherence.cardioMinPlanned.toLocaleString()}`}
          />
          <ProgressRing
            value={activeAdherence.setsPct}
            color="#A3E635"
            label="Working Sets"
            centerText={`${Math.round(activeAdherence.setsPct * 100)}%`}
            sublabel={`${activeAdherence.setsDone.toLocaleString()} / ${activeAdherence.setsPlanned.toLocaleString()}`}
          />
        </div>

        <div className="space-y-2.5 pt-3 border-t border-white/8">
          {adherenceBars.map((bar) => (
            <div key={bar.label} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-200">{bar.label}</span>
                <span className="font-tabular text-slate-300">
                  <strong className={bar.textClass}>{bar.pct}%</strong> ·{' '}
                  {bar.done.toLocaleString()} / {bar.planned.toLocaleString()}
                  {bar.unit}
                  {bar.remaining > 0
                    ? ` (${bar.remaining.toLocaleString()}${bar.unit} left)`
                    : ' ✓'}
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/8 overflow-hidden">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${bar.barClass} transition-all duration-500`}
                  style={{ width: `${Math.min(100, bar.pct)}%` }}
                />
              </div>
            </div>
          ))}

          {activeAdherence.qualitySessionsPlanned > 0 && (
            <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <Flame className="w-3.5 h-3.5 text-rose-300" />
                VO2 / Threshold quality sessions
              </span>
              <span className="font-tabular font-bold text-rose-200 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/30">
                {activeAdherence.qualitySessionsDone} / {activeAdherence.qualitySessionsPlanned} done
              </span>
            </div>
          )}
        </div>

        {activeAdherence.sessionsDropped > 0 && (
          <p className="text-center text-xs text-rose-200">
            {activeAdherence.sessionsDropped}{' '}
            {activeAdherence.sessionsDropped === 1 ? 'workout' : 'workouts'} dropped by break days,
            counted as missed.
          </p>
        )}
      </section>

      </details>
      {/* 5. All 5 Trend Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 1. Weekly VO2 Max */}
        <div className="glass-card rounded-2xl p-4 sm:p-5 border border-lime-400/20">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Weekly VO2 max (ml/kg/min)
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Mean Garmin VO2 max readings vs {fmtNum(vo2Goal, 1)} phase target
          </p>
          {hasAnyVo2 ? (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={vo2Data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <ReferenceLine
                    y={vo2Goal}
                    stroke="#A3E635"
                    strokeDasharray="4 4"
                    strokeOpacity={0.7}
                  />
                  <Line
                    type="monotone"
                    dataKey="VO2 Max"
                    stroke="#A3E635"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Record Garmin VO2 max estimates whenever they update to plot your aerobic trend." />
          )}
        </div>

        {/* 2. Resting HR Rolling Averages */}
        <div className="glass-card rounded-2xl p-4 sm:p-5 border border-cyan-400/15">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Resting HR rolling averages (bpm)
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Trailing 7-day &amp; 28-day week-end averages vs {rhrGoal} bpm target
          </p>
          {hasAnyRhr ? (
            <div className="h-[230px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={rhrData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <ReferenceLine
                    y={rhrGoal}
                    stroke="#22D3EE"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  <Line
                    type="monotone"
                    dataKey="7d Avg"
                    stroke="#22D3EE"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="28d Avg"
                    stroke="#FBBF24"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Enter daily resting HR in Recovery → Garmin Daily to chart 7-day and 28-day rolling averages." />
          )}
        </div>

        {/* 3. Cardio Minutes by Week */}
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <h4 className="font-display font-bold text-white text-sm sm:text-base mb-0.5">
            Cardio minutes by week
          </h4>
          <p className="text-[11px] text-slate-400 mb-3">
            Planned vs actual logged minutes, week by week
          </p>
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={cardioData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                <YAxis stroke="#64748B" fontSize={11} />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="Planned" fill="#334155" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual" fill="#22D3EE" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Fixed-Workload Treadmill HR */}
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
                <LineChart
                  data={treadmillData}
                  margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                >
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" />
                  <XAxis dataKey="name" stroke="#64748B" fontSize={11} />
                  <YAxis stroke="#64748B" fontSize={11} domain={['auto', 'auto']} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Line
                    type="monotone"
                    dataKey="Final 5m HR"
                    stroke="#FB7185"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Complete a matched treadmill test in Recovery → Treadmill Tests to chart cardiac drift over time." />
          )}
        </div>

        {/* 5. Estimated 1RM by Week */}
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
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="Bench"
                    stroke="#22D3EE"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="Squat"
                    stroke="#A3E635"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    connectNulls
                  />
                  <Line
                    type="monotone"
                    dataKey="Deadlift"
                    stroke="#818CF8"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                    connectNulls
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyChartNote text="Log your final set on Bench Press, Deadlift, or Back Squat to populate weekly e1RM curves." />
          )}
        </div>
      </section>

      <p className="text-[11px] text-slate-500 text-center pt-1">
        Actual charts populate as training is logged. e1RM is an estimate, not a tested maximum.
      </p>
    </div>
  );
}

function Results({computed}:{computed:ComputedWorkbook}){
  const {progress:p,weeklyMetrics}=computed;
  const index=weeklyMetrics.findIndex(w=>w.week===p.week);
  const week=weeklyMetrics[index];
  const prior=weeklyMetrics[index-1];
  const readings = [
    ['Workouts',week?.sessionsDone,prior?.sessionsDone],
    ['Working sets',week?.loggedSets,prior?.loggedSets],
    ['Cardio minutes',week?.actualMin,prior?.actualMin],
    ['Resting HR',week?.rhrMean,prior?.rhrMean],
    ['VO₂ max',week?.vo2Mean,prior?.vo2Mean],
  ] as const;
  return <section className="space-y-3">
    <h3 className="font-bold text-lg">This week {week && '· '+week.weekStartLabel}</h3>
    {week ? <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
      {readings.map(([label,value,previous])=><div key={label} className="glass-card rounded-xl p-3 text-sm">
        {label}<strong className="block text-3xl">{value==null?'—':fmtNum(value,1)}</strong>
        <span className="text-xs text-slate-300">{value==null?'No reading':previous==null?'No prior reading':(value===previous?'Steady':value>previous?'↑ Up':'↓ Down')+' vs last week'}</span>
      </div>)}
    </div>:<p>Outside this block’s schedule</p>}
    <div className="grid sm:grid-cols-3 gap-3 rounded-2xl bg-cyan-400/10 p-4 text-sm">
      <div>Adherence to date<strong className="block text-xl text-cyan-200">{p.adherence===null?'Nothing due yet':p.adherence+'% · '+p.done+'/'+p.due}</strong></div>
      <div>Plan completion<strong className="block text-xl">{p.completion}%</strong></div>
      <div>Consistency streak<strong className="block text-xl text-lime-200">{p.streak} workouts</strong></div>
    </div>
    <p className="text-sm text-slate-300">Full block · {computed.dashboard.adherence.setsDone} working sets · {computed.dashboard.adherence.cardioMinDone} cardio minutes</p>
  </section>
}
