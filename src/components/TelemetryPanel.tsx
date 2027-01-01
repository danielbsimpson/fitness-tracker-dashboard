import { useEffect, useState } from 'react';
import { TrendCharts } from './TrendCharts';
import {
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
import type { ComputedWorkbook, DayOfWeek, GlobalAssumptions } from '../engine/types';
import { ProgressRing } from './ProgressRing';
import { SegmentedTabs, fmtNum } from './ui';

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

  const horizon = computeTimeHorizonProgress(computed, assumptions, inspectedWeek ?? currentWeek);
  const goals = computeGoalProgressBars(computed, assumptions);

  const isInspectingOtherWeek =
    currentWeek !== undefined && inspectedWeek !== null && inspectedWeek !== currentWeek;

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

  const { vo2, rhr, treadmill, strength } = goals;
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
      accentText: 'text-[var(--alpine-accent)]',
      barClass: 'from-[#a3d1fa] to-[#7cb9f2]',
      activeBorder: 'border-[var(--alpine-accent)]/60',
    },
    {
      id: 'month',
      title: horizon.month.label,
      sublabel: horizon.month.sublabel,
      adherence: horizon.month.adherence,
      accentText: 'text-[#eaca9f]',
      barClass: 'from-[#eaca9f] to-[#d9b280]',
      activeBorder: 'border-[#eaca9f]/60',
    },
    {
      id: 'phase',
      title: horizon.phase.label,
      sublabel: `${horizon.phase.weeksCompleted}/${horizon.phase.totalTrainingWeeks} wks done`,
      adherence: horizon.phase.adherence,
      accentText: 'text-[#b3dca2]',
      barClass: 'from-[#b3dca2] to-[#94c982]',
      activeBorder: 'border-[#b3dca2]/60',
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
      barClass: 'from-[#a3d1fa] to-[#7cb9f2]',
      textClass: 'text-[var(--alpine-accent)]',
    },
    {
      label: 'Cardio Min',
      done: Math.round(activeAdherence.cardioMinDone),
      planned: activeAdherence.cardioMinPlanned,
      pct: Math.round(activeAdherence.cardioPct * 100),
      unit: ' min',
      remaining: Math.max(
        0,
        Math.round(activeAdherence.cardioMinPlanned - activeAdherence.cardioMinDone)
      ),
      barClass: 'from-[#7cb9f2] to-[#94a3f8]',
      textClass: 'text-[var(--alpine-accent)]',
    },
    {
      label: 'Working Sets',
      done: activeAdherence.setsDone,
      planned: activeAdherence.setsPlanned,
      pct: Math.round(activeAdherence.setsPct * 100),
      unit: '',
      remaining: Math.max(0, activeAdherence.setsPlanned - activeAdherence.setsDone),
      barClass: 'from-[#b3dca2] to-[#94c982]',
      textClass: 'text-[#b3dca2]',
    },
  ];

  return (
    <div className="space-y-6">
      <Results computed={computed} />
      {/* 4. Strength Goals (Bench · Squat · Deadlift Progress Bars) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[var(--alpine-accent)]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--alpine-text)]">
              Strength Goals
            </h3>
          </div>
          <span className="font-tabular text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#b3dca2] border border-[#b3dca2]/40">
            {strength.maintainingCount}/3 maintaining
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {strength.items.map(({ milestone: m, loggedPct, reportedPct }) => {
            const accent =
              m.id === 'bench'
                ? {
                    bar: 'from-[#a3d1fa] to-[#7cb9f2]',
                    text: 'text-[var(--alpine-accent)]',
                    ring: 'border-[var(--alpine-line)]',
                  }
                : m.id === 'squat'
                  ? {
                      bar: 'from-[#b3dca2] to-[#94c982]',
                      text: 'text-[#b3dca2]',
                      ring: 'border-[var(--alpine-line)]',
                    }
                  : {
                      bar: 'from-indigo-400 to-violet-400',
                      text: 'text-indigo-200',
                      ring: 'border-[var(--alpine-line)]',
                    };
            const hasLogged = m.bestLoggedE1rm !== null;
            return (
              <div
                key={m.id}
                className={`glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border ${
                  m.isMaintaining ? 'border-[#b3dca2]/45' : accent.ring
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                        {m.label}
                      </span>
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--alpine-tint)] text-[var(--alpine-muted)]">
                        {m.plateLabel}
                      </span>
                    </div>
                    <div className="font-tabular text-2xl font-bold text-white mt-1">
                      {hasLogged
                        ? `${fmtNum(m.bestLoggedE1rm, 1)} lb`
                        : `${fmtNum(m.reportedE1rm, 1)} lb`}
                    </div>
                    <div className="text-[11px] text-[var(--alpine-muted)] mt-0.5">
                      {hasLogged
                        ? 'Estimated 1RM · best logged'
                        : `Reported e1RM (${m.baselineWeight}×${m.baselineReps})`}
                    </div>
                  </div>
                  <div className="text-right">
                    <div
                      className={`font-tabular text-lg font-bold ${hasLogged ? accent.text : 'text-[var(--alpine-text)]'}`}
                    >
                      {hasLogged && m.pctOfGoal !== null
                        ? `${Math.round(m.pctOfGoal * 100)}%`
                        : `${Math.round(reportedPct)}%`}
                    </div>
                    <div className="font-tabular text-[11px] text-[var(--alpine-muted)]">
                      Goal {m.goalLb} lb
                    </div>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {m.isMaintaining ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-[#b3dca2] border border-[#b3dca2]/45">
                      <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                      Maintaining ✓ ({m.maintenanceRepRange})
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[var(--alpine-tint)]/70 text-[var(--alpine-muted)] border border-[var(--alpine-line)]">
                      Maintain at {m.goalLb} lb × {m.maintenanceRepRange}
                    </span>
                  )}
                </div>
                <div className="mt-3 h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                  {hasLogged ? (
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${
                        m.isMaintaining ? 'from-[#b3dca2] to-[#94c982]' : accent.bar
                      } transition-all duration-700`}
                      style={{ width: `${loggedPct}%` }}
                    />
                  ) : (
                    <div
                      className="h-full rounded-full bg-[var(--alpine-muted)]/50 transition-all duration-700"
                      style={{ width: `${reportedPct}%` }}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] font-tabular text-[var(--alpine-muted)] mt-2">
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
            <Flame className="w-4 h-4 text-[#b3dca2]" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--alpine-text)]">
              VO2 Max &amp; Heart Rate Goals
            </h3>
          </div>
          <span className="text-[11px] font-semibold text-[var(--alpine-muted)]">
            Phase {goals.phaseNumber} &amp; 4-Phase Targets
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          {/* VO2 Max Progress Bar Card */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-[#b3dca2]/35 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#b3dca2]">
                VO2 Max
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/40">
                {Math.round(vo2.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {vo2.latest !== null ? fmtNum(vo2.latest, 1) : '—'}
              </span>
              <span className="text-xs text-[var(--alpine-muted)]">ml/kg/min</span>
              {vo2.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    vo2.change >= 0
                      ? 'bg-lime-500/15 text-[#b3dca2]'
                      : 'bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {vo2.change > 0 ? '+' : ''}
                  {fmtNum(vo2.change, 1)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-[var(--alpine-text)] font-semibold">
                  Phase {goals.phaseNumber} Goal ({vo2.isEstimatedBaseline ? '~' : ''}
                  {fmtNum(vo2.startValue, 1)} → {fmtNum(vo2.phaseTarget, 1)})
                </span>
                <span className="text-[#b3dca2] font-bold">{Math.round(vo2.phasePct)}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#b3dca2] to-[#94c982] transition-all duration-700"
                  style={{ width: `${vo2.phasePct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-[var(--alpine-muted)]">
                  4-Phase Goal (→ {fmtNum(vo2.longTermTarget, 1)} ml/kg/min)
                </span>
                <span className="text-[var(--alpine-text)] font-semibold">
                  {Math.round(vo2.longTermPct)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#b3dca2]/70 transition-all duration-700"
                  style={{ width: `${vo2.longTermPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-[var(--alpine-muted)] pt-2 border-t border-[var(--alpine-line)]/60">
              <span>
                Baseline: {vo2.baseline !== null ? fmtNum(vo2.baseline, 1) : 'Log Garmin VO2'}
              </span>
              <span>Target: {fmtNum(vo2.phaseTarget, 1)}</span>
            </div>
          </div>

          {/* Resting HR Progress Bar Card */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-[var(--alpine-accent)]/30 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[var(--alpine-accent)]">
                Resting HR (7d)
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/40">
                {Math.round(rhr.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {rhr.latest !== null ? fmtNum(rhr.latest, 1) : '—'}
              </span>
              <span className="text-xs text-[var(--alpine-muted)]">bpm</span>
              {rhr.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    rhr.change <= 0
                      ? 'bg-lime-500/15 text-[#b3dca2]'
                      : 'bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {rhr.change > 0 ? '+' : ''}
                  {fmtNum(rhr.change, 1)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-[var(--alpine-text)] font-semibold">
                  Phase {goals.phaseNumber} Goal ({rhr.startValue} → {rhr.phaseTarget} bpm)
                </span>
                <span className="text-[var(--alpine-accent)] font-bold">
                  {Math.round(rhr.phasePct)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#a3d1fa] to-[#7cb9f2] transition-all duration-700"
                  style={{ width: `${rhr.phasePct}%` }}
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-[var(--alpine-muted)]">
                  4-Phase Goal ({rhr.startValue} → ≤{rhr.longTermTarget} bpm)
                </span>
                <span className="text-[var(--alpine-text)] font-semibold">
                  {Math.round(rhr.longTermPct)}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#a3d1fa]/70 transition-all duration-700"
                  style={{ width: `${rhr.longTermPct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-[var(--alpine-muted)] pt-2 border-t border-[var(--alpine-line)]/60">
              <span>Start: {rhr.startValue} bpm</span>
              <span>Target: ≤{rhr.phaseTarget} bpm</span>
            </div>
          </div>

          {/* Treadmill HR Progress Bar Card */}
          <div className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 border border-rose-400/35 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-rose-300">
                Treadmill HR
              </span>
              <span className="font-tabular text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-200 border border-rose-400/40">
                {Math.round(treadmill.phasePct)}% of P{goals.phaseNumber}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="font-tabular text-2xl font-bold text-white">
                {treadmill.latest !== null ? fmtNum(treadmill.latest, 0) : '—'}
              </span>
              <span className="text-xs text-[var(--alpine-muted)]">bpm</span>
              {treadmill.change !== null && (
                <span
                  className={`ml-auto font-tabular text-xs font-bold px-2 py-0.5 rounded-full ${
                    treadmill.change <= 0
                      ? 'bg-lime-500/15 text-[#b3dca2]'
                      : 'bg-rose-500/15 text-rose-200'
                  }`}
                >
                  {treadmill.change > 0 ? '+' : ''}
                  {fmtNum(treadmill.change, 0)}
                </span>
              )}
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-tabular">
                <span className="text-[var(--alpine-text)] font-semibold">
                  Phase {goals.phaseNumber} Goal (
                  {treadmill.baseline !== null && treadmill.target !== null
                    ? `${fmtNum(treadmill.baseline, 0)} → ${fmtNum(treadmill.target, 0)} bpm`
                    : `−${treadmill.targetDropBpm} bpm vs W1`}
                  )
                </span>
                <span className="text-rose-300 font-bold">{Math.round(treadmill.phasePct)}%</span>
              </div>
              <div className="h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-rose-400 to-[#eaca9f] transition-all duration-700"
                  style={{ width: `${treadmill.phasePct}%` }}
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-[var(--alpine-muted)]">
              <HeartPulse className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
              <span>
                {treadmill.baseline === null
                  ? 'Complete W1 test in Track to set baseline'
                  : `Matched final 5-min HR target (−${treadmill.targetDropBpm} bpm)`}
              </span>
            </div>

            <div className="flex items-center justify-between text-[11px] font-tabular text-[var(--alpine-muted)] pt-2 border-t border-[var(--alpine-line)]/60">
              <span>
                W1 Base:{' '}
                {treadmill.baseline !== null ? `${fmtNum(treadmill.baseline, 0)} bpm` : '—'}
              </span>
              <span>
                Target:{' '}
                {treadmill.target !== null
                  ? `≤${fmtNum(treadmill.target, 0)} bpm`
                  : `−${treadmill.targetDropBpm} bpm`}
              </span>
            </div>
          </div>
        </div>
      </section>

      <details>
        <summary className="text-[var(--alpine-accent)]">
          Explore workouts by week, month and phase
        </summary>
        {/* 1. Where You Are Now — Week / Month / Phase Overview */}
        <section className="glass-card rounded-[var(--alpine-panel-radius)] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-[var(--alpine-accent)]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--alpine-text)]">
                  Where You Are Now
                </h3>
              </div>
              <p className="text-xs text-[var(--alpine-muted)] mt-0.5 font-tabular">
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
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-line)] text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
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
                  className={`text-left rounded-[var(--alpine-control-radius)] p-3.5 sm:p-4 border transition-all cursor-pointer bg-[var(--alpine-input)] ${
                    isSelected
                      ? card.activeBorder
                      : 'border-[var(--alpine-line)] hover:bg-[var(--alpine-tint)]/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div
                        className={`text-[11px] font-bold uppercase tracking-wider ${card.accentText}`}
                      >
                        {card.title}
                      </div>
                      <div className="text-[11px] text-[var(--alpine-muted)] truncate mt-0.5">
                        {card.sublabel}
                      </div>
                    </div>
                    <div className="font-tabular text-xl font-bold text-white leading-none shrink-0">
                      {pct}%
                    </div>
                  </div>
                  <div className="mt-2.5 h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${card.barClass} transition-all duration-500`}
                      style={{ width: `${Math.min(100, pct)}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] font-tabular text-[var(--alpine-muted)]">
                    <span>
                      <strong className="text-[var(--alpine-text)]">
                        {card.adherence.sessionsDone}
                      </strong>
                      /{card.adherence.sessionsPlanned} workouts
                    </span>
                    <span>
                      <strong className="text-[var(--alpine-text)]">
                        {Math.round(card.adherence.cardioMinDone)}
                      </strong>
                      /{card.adherence.cardioMinPlanned}m
                    </span>
                    <span>
                      <strong className="text-[var(--alpine-text)]">
                        {card.adherence.setsDone}
                      </strong>
                      /{card.adherence.setsPlanned} sets
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Phase Week Strip */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
              <span>Phase {horizon.phase.phaseNumber} Timeline (tap any week to inspect)</span>
              <span className="font-tabular text-[var(--alpine-text)]">
                Week {horizon.focusWeekInfo.weekIndexInTimeline} of{' '}
                {horizon.focusWeekInfo.totalTimelineWeeks}
              </span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {horizon.phase.weekStrip.map((w) => {
                const pillCls =
                  w.status === 'completed'
                    ? 'bg-lime-500/15 text-[#b3dca2] border-[#b3dca2]/45'
                    : w.status === 'in-progress'
                      ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/50'
                      : w.status === 'vacation'
                        ? 'bg-amber-500/15 text-[#eaca9f] border-[#eaca9f]/45'
                        : 'bg-[var(--alpine-input)] text-[var(--alpine-muted)] border-[var(--alpine-line)] hover:text-[var(--alpine-text)]';
                const barColor =
                  w.status === 'completed'
                    ? 'bg-[#b3dca2]'
                    : w.status === 'in-progress'
                      ? 'bg-[var(--alpine-accent)]'
                      : w.status === 'vacation'
                        ? 'bg-[#eaca9f]'
                        : 'bg-[var(--alpine-line)]';
                return (
                  <button
                    key={w.weekId}
                    type="button"
                    onClick={() => setInspectedWeek(w.weekId)}
                    aria-pressed={w.isCurrent}
                    title={`${w.label} · ${w.phase} · ${w.sessionsDone}/${w.sessionsPlanned} workouts`}
                    className={`shrink-0 min-w-[48px] px-2 py-1.5 rounded-[var(--alpine-control-radius)] border text-center transition-all cursor-pointer ${pillCls} ${
                      w.isCurrent
                        ? 'ring-2 ring-[var(--alpine-accent)] ring-offset-1 ring-offset-[#1b2b3e]'
                        : ''
                    }`}
                  >
                    <div className="font-tabular text-[11px] font-bold leading-none">{w.label}</div>
                    <div className="mt-1.5 h-1 w-full rounded-full bg-[var(--alpine-tint)]/80 overflow-hidden">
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
            <div className="rounded-[var(--alpine-control-radius)] p-3 bg-amber-500/12 border border-[#eaca9f]/40 flex items-center gap-2.5 text-xs text-[#eaca9f]">
              <Coffee className="w-4 h-4 text-[#eaca9f] shrink-0" aria-hidden="true" />
              <span>
                <strong>{horizon.focusWeekInfo.name}</strong> — recovery week off with no scheduled
                workouts.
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
                  ? 'border-rose-400/35 bg-rose-500/10'
                  : isDone
                    ? 'border-[#b3dca2]/45 bg-lime-500/10'
                    : isInProgress
                      ? 'border-[var(--alpine-accent)]/45 bg-[var(--alpine-tint)]/55'
                      : 'border-[var(--alpine-line)] bg-[var(--alpine-input)]';
                const isQuality = d.hrZoneType === 'interval' || d.hrZoneType === 'threshold';
                return (
                  <button
                    key={d.day}
                    type="button"
                    disabled={!onJumpToSession}
                    onClick={() => onJumpToSession?.(horizon.focusWeekInfo.weekId, d.day)}
                    className={`text-left rounded-[var(--alpine-control-radius)] p-2.5 border transition-all min-w-0 ${statusBorder} ${
                      onJumpToSession
                        ? 'hover:border-[var(--alpine-accent)]/60 cursor-pointer'
                        : 'cursor-default'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-tabular text-[11px] font-bold text-[var(--alpine-text)] truncate">
                        {d.calendarDay ? d.calendarDay.slice(0, 3) : 'Drop'}
                      </span>
                      {d.isDropped || isSkipped ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-hidden="true" />
                      ) : isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#b3dca2] shrink-0" aria-hidden="true" />
                      ) : isInProgress ? (
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--alpine-accent)] shrink-0" />
                      ) : (
                        <Circle className="w-3.5 h-3.5 text-[var(--alpine-muted)]/60 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div
                      className="text-[10px] text-[var(--alpine-muted)] truncate mt-1"
                      title={d.trainingFocus}
                    >
                      {d.trainingFocus}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] font-tabular text-[var(--alpine-text)]">
                      <span>
                        {d.setsDone}/{d.setsPlanned}s
                      </span>
                      <span className="text-[var(--alpine-muted)]">·</span>
                      <span>
                        {Math.round(d.cardioDoneMin)}/{d.cardioPlanMin}m
                      </span>
                      {isQuality && (
                        <span
                          className={`ml-auto px-1 py-px rounded text-[8px] font-bold uppercase ${
                            d.hrZoneType === 'interval'
                              ? 'bg-rose-500/20 text-rose-200'
                              : 'bg-amber-500/20 text-[#eaca9f]'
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
        <section className="glass-card rounded-[var(--alpine-panel-radius)] p-5 sm:p-6 space-y-5 mt-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#b3dca2]" aria-hidden="true" />
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--alpine-text)]">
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
              color="#a3d1fa"
              label="Sessions"
              centerText={`${Math.round(activeAdherence.sessionsPct * 100)}%`}
              sublabel={`${activeAdherence.sessionsDone} / ${activeAdherence.sessionsPlanned}`}
            />
            <ProgressRing
              value={activeAdherence.cardioPct}
              color="#7cb9f2"
              label="Cardio Min"
              centerText={`${Math.round(activeAdherence.cardioPct * 100)}%`}
              sublabel={`${Math.round(activeAdherence.cardioMinDone).toLocaleString()} / ${activeAdherence.cardioMinPlanned.toLocaleString()}`}
            />
            <ProgressRing
              value={activeAdherence.setsPct}
              color="#b3dca2"
              label="Working Sets"
              centerText={`${Math.round(activeAdherence.setsPct * 100)}%`}
              sublabel={`${activeAdherence.setsDone.toLocaleString()} / ${activeAdherence.setsPlanned.toLocaleString()}`}
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[var(--alpine-line)]/60">
            {adherenceBars.map((bar) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--alpine-text)]">{bar.label}</span>
                  <span className="font-tabular text-[var(--alpine-muted)]">
                    <strong className={bar.textClass}>{bar.pct}%</strong> ·{' '}
                    {bar.done.toLocaleString()} / {bar.planned.toLocaleString()}
                    {bar.unit}
                    {bar.remaining > 0
                      ? ` (${bar.remaining.toLocaleString()}${bar.unit} left)`
                      : ' ✓'}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--alpine-tint)]/75 overflow-hidden">
                  <div
                    className={`h-full rounded-full bg-gradient-to-r ${bar.barClass} transition-all duration-500`}
                    style={{ width: `${Math.min(100, bar.pct)}%` }}
                  />
                </div>
              </div>
            ))}

            {activeAdherence.qualitySessionsPlanned > 0 && (
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 text-[var(--alpine-muted)]">
                  <Flame className="w-3.5 h-3.5 text-rose-300" aria-hidden="true" />
                  VO2 / Threshold quality sessions
                </span>
                <span className="font-tabular font-bold text-rose-200 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-400/35">
                  {activeAdherence.qualitySessionsDone} / {activeAdherence.qualitySessionsPlanned}{' '}
                  done
                </span>
              </div>
            )}
          </div>

          {activeAdherence.sessionsDropped > 0 && (
            <p className="text-center text-xs text-rose-200">
              {activeAdherence.sessionsDropped}{' '}
              {activeAdherence.sessionsDropped === 1 ? 'workout' : 'workouts'} dropped by break
              days, counted as missed.
            </p>
          )}
        </section>
      </details>
      <TrendCharts
        computed={computed}
        vo2={vo2.phaseTarget}
        rhr={rhr.phaseTarget}
        treadmill={treadmill.target}
      />

      <p className="text-[11px] text-[var(--alpine-muted)] text-center pt-1">
        Actual charts populate as training is logged. e1RM is an estimate, not a tested maximum.
      </p>
    </div>
  );
}

function WeeklyChange({ actual, previous }: { actual: number; previous: number | null | undefined }) {
  if (previous == null) return null;
  const change = previous > 0 ? ((actual - previous) / previous) * 100 : null;
  const color = change === null || change === 0
    ? 'text-[var(--alpine-muted)]'
    : change > 0 ? 'text-complete' : 'text-caution';

  return (
    <span className="mt-1 flex flex-col items-baseline gap-x-1 xl:flex-row xl:flex-wrap text-[11px] text-[var(--alpine-muted)]">
      {change !== null && (
        <span className={`font-tabular font-semibold ${color}`}>
          {change > 0 ? '+' : ''}{fmtNum(change, 1)}%
        </span>
      )}
      <span>{change === null ? '0 last week' : 'vs last week'}</span>
    </span>
  );
}

function Results({ computed }: { computed: ComputedWorkbook }) {
  const { progress: p, weeklyMetrics } = computed;
  const index = weeklyMetrics.findIndex((w) => w.week === p.week);
  const week = weeklyMetrics[index];
  const prior = weeklyMetrics[index - 1];
  const goals = week ? [
    ['Workouts', week.sessionsDone, week.sessionsPlanned, prior?.sessionsDone],
    ['Working sets', week.loggedSets, week.setTarget, prior?.loggedSets],
    ['Cardio minutes', week.actualMin ?? 0, week.planMin, prior?.actualMin],
  ] as const : [];
  const readings = [
    ['Volume (lb × reps)', week?.volumeLbReps, prior?.volumeLbReps],
    ['Resting HR', week?.rhrMean, prior?.rhrMean],
    ['VO₂ max', week?.vo2Mean, prior?.vo2Mean],
  ] as const;
  return (
    <section className="space-y-3">
      <h3 className="font-bold text-lg text-white">
        This week {week && '· ' + week.weekStartLabel}
      </h3>
      {week ? (
        <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-2.5">
          {goals.map(([label, actual, target, previous]) => {
            const percent = target > 0 ? (actual / target) * 100 : null;
            const reached = target > 0 && actual >= target;
            return (
              <div
                key={label}
                className="glass-card rounded-[var(--alpine-panel-radius)] px-2.5 py-3 sm:p-3.5 text-xs sm:text-sm flex flex-col"
              >
                <span className="text-[var(--alpine-muted)] min-h-[2lh] min-[380px]:min-h-0 lg:min-h-[2lh] xl:min-h-0">{label}</span>
                <strong className={`font-tabular text-lg min-[380px]:text-xl sm:text-2xl font-bold mt-0.5 break-words ${reached ? 'text-complete' : 'text-white'}`}>
                  {percent === null ? '—' : fmtNum(percent, 1) + '%'}
                </strong>
                {percent !== null && (
                  <div aria-hidden="true" className="h-1.5 my-2 rounded-full bg-elevated overflow-hidden">
                    <div
                      className={`h-full rounded-full ${reached ? 'bg-complete' : 'bg-accent'}`}
                      style={{ width: Math.min(100, percent) + '%' }}
                    />
                  </div>
                )}
                <span className="text-[11px] sm:text-xs font-tabular text-[var(--alpine-muted)]">
                  {fmtNum(actual)} {target > 0 ? 'of ' + fmtNum(target) : '· No target'}
                </span>
                <WeeklyChange actual={actual} previous={previous} />
              </div>
            );
          })}
          {readings.map(([label, value, previous]) => (
            <div
              key={label}
              className="glass-card rounded-[var(--alpine-panel-radius)] px-2.5 py-3 sm:p-3.5 text-xs sm:text-sm"
            >
              <span className="text-[var(--alpine-muted)]">{label}</span>
              <strong className="block font-tabular text-base min-[380px]:text-xl sm:text-2xl lg:text-lg xl:text-2xl font-bold text-white break-words mt-0.5">
                {value == null ? '—' : fmtNum(value, 1)}
              </strong>
              <span className="text-[11px] sm:text-xs text-[var(--alpine-muted)]">
                {value == null
                  ? 'No reading'
                  : previous == null
                    ? 'No prior reading'
                    : (value === previous ? 'Steady' : value > previous ? '↑ Up' : '↓ Down') +
                      ' vs last week'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[var(--alpine-muted)]">Outside this block’s schedule</p>
      )}
      <div className="grid sm:grid-cols-3 gap-3 rounded-[var(--alpine-panel-radius)] bg-[var(--alpine-tint)]/55 border border-[var(--alpine-line)]/60 p-4 sm:p-5 text-sm">
        <div>
          <span className="text-[var(--alpine-muted)]">Adherence to date</span>
          <strong className="block font-tabular text-xl text-[var(--alpine-accent)] mt-0.5">
            {p.adherence === null ? 'Nothing due yet' : p.adherence + '% · ' + p.done + '/' + p.due}
          </strong>
        </div>
        <div>
          <span className="text-[var(--alpine-muted)]">Plan completion</span>
          <strong className="block font-tabular text-xl text-white mt-0.5">{p.completion}%</strong>
        </div>
        <div>
          <span className="text-[var(--alpine-muted)]">Consistency streak</span>
          <strong className="block font-tabular text-xl text-[#bddcac] mt-0.5">
            {p.streak} workouts
          </strong>
        </div>
      </div>
      <p className="text-sm text-[var(--alpine-muted)]">
        Full block · {computed.dashboard.adherence.setsDone} working sets ·{' '}
        {computed.dashboard.adherence.cardioMinDone} cardio minutes
      </p>
    </section>
  );
}
