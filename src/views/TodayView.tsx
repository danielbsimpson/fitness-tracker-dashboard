import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  HeartPulse,
  MapPin,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DAYS_ORDER,
  TREADMILL_TEST_WEEKS,
  WEEKS_ORDER,
} from '../data/templateData';
import { sessionKey } from '../engine/calculations';
import { getSmartRestSeconds, resolveRestSeconds } from '../engine/restTimer';
import type {
  ComputedExercisePlan,
  ComputedSession,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseConfigOverride,
  GymLocation,
  SessionLogInput,
  SessionStatus,
  SetLogInput,
} from '../engine/types';
import type { RestTimerState } from '../hooks/useTimers';
import { InlineRestTimer, type RestTimerControls } from '../components/InlineRestTimer';
import {
  ActionBadge,
  PhaseBadge,
  fmtNum,
  parseNullableNumber,
} from '../components/ui';

interface TodayViewProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  onUpdateSession: (key: string, patch: Partial<SessionLogInput>) => void;
  onUpdateSet: (key: string, patch: Partial<SetLogInput>) => void;
  onUpdateExerciseNote: (epKey: string, note: string) => void;
  onLaunchIntervalTimer: () => void;
  onLaunchTreadmillTimer: () => void;
  rest: RestTimerState;
  restControls: RestTimerControls;
  exerciseConfigs: Record<string, ExerciseConfigOverride>;
  onUpdateRestOverride: (exerciseId: string, seconds: number | null) => void;
  onOpenSwapModal: (slotId: string, week: number, day: DayOfWeek) => void;
  onToggleSessionGym: (week: number, day: DayOfWeek, nextGym: GymLocation) => void;
  onRevertSessionSwap: (week: number, day: DayOfWeek, slotId: string) => void;
  autoStartRest: boolean;
}

const RPE_CHIPS = [6, 7, 8, 9, 10];

export function TodayView({
  computed,
  week,
  day,
  onSelectWeekDay,
  onJumpToToday,
  onUpdateSession,
  onUpdateSet,
  onUpdateExerciseNote,
  onLaunchIntervalTimer,
  onLaunchTreadmillTimer,
  rest,
  restControls,
  exerciseConfigs,
  onUpdateRestOverride,
  onOpenSwapModal,
  onToggleSessionGym,
  onRevertSessionSwap,
  autoStartRest,
}: TodayViewProps) {
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [showOptionalSets, setShowOptionalSets] = useState(false);
  const [manualExpanded, setManualExpanded] = useState<Record<string, boolean>>({});
  const [focusedEpKey, setFocusedEpKey] = useState<string | null>(null);
  const [pendingCollapse, setPendingCollapse] = useState<Record<string, boolean>>({});
  const [cardioManualOpen, setCardioManualOpen] = useState<boolean | null>(null);
  const [cardioFocused, setCardioFocused] = useState(false);
  const collapseTimersRef = useRef<Record<string, number>>({});

  const activeSession: ComputedSession =
    computed.sessions.find((s) => s.week === week && s.day === day) ??
    computed.sessions[0];

  useEffect(() => {
    setCardioManualOpen(null);
    setCardioFocused(false);
  }, [activeSession.key]);

  useEffect(() => {
    return () => {
      for (const timerId of Object.values(collapseTimersRef.current)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const scheduleAutoCollapse = (epKey: string) => {
    if (collapseTimersRef.current[epKey]) {
      window.clearTimeout(collapseTimersRef.current[epKey]);
    }
    setPendingCollapse((prev) => ({ ...prev, [epKey]: true }));
    setManualExpanded((prev) => {
      const next = { ...prev };
      delete next[epKey];
      return next;
    });
    collapseTimersRef.current[epKey] = window.setTimeout(() => {
      setPendingCollapse((prev) => {
        const next = { ...prev };
        delete next[epKey];
        return next;
      });
      delete collapseTimersRef.current[epKey];
    }, 350);
  };

  const dayExercises: ComputedExercisePlan[] = computed.exercisePlans.filter(
    (ep) => ep.week === week && ep.day === day
  );

  const completedExercisesCount = dayExercises.filter(
    (ep) => ep.planSets > 0 && ep.completedSets >= ep.planSets
  ).length;
  const allCompletedExpanded =
    completedExercisesCount > 0 &&
    dayExercises
      .filter((ep) => ep.planSets > 0 && ep.completedSets >= ep.planSets)
      .every((ep) => Boolean(manualExpanded[ep.key]));

  const totalSetsPlanned = dayExercises.reduce((acc, e) => acc + e.planSets, 0);
  const totalSetsDone = dayExercises.reduce((acc, e) => acc + e.completedSets, 0);
  const isWarmupWeek = week === 0;
  const isIntervalDay = activeSession.hrZoneType === 'interval';
  const isWarmupPrimerDay = week === 0 && day === 'Monday';
  const isTreadmillTestDay =
    day === 'Thursday' &&
    (TREADMILL_TEST_WEEKS as readonly number[]).includes(week);

  const cardioComplete =
    (activeSession.actualMin !== null && activeSession.actualMin > 0) ||
    activeSession.status === 'Done';
  const isCardioExpanded =
    cardioFocused || (cardioManualOpen !== null ? cardioManualOpen : !cardioComplete);

  const hrZoneColor =
    activeSession.hrZoneType === 'interval'
      ? 'from-rose-500/25 via-amber-500/15 to-transparent border-rose-400/35 text-rose-200'
      : activeSession.hrZoneType === 'conversational'
        ? isWarmupWeek
          ? 'from-teal-500/25 via-cyan-500/10 to-transparent border-teal-400/35 text-teal-200'
          : 'from-cyan-500/25 via-sky-500/10 to-transparent border-cyan-400/35 text-cyan-200'
        : 'from-lime-500/20 via-emerald-500/10 to-transparent border-lime-400/30 text-lime-200';

  const handleStatusToggle = (next: SessionStatus) => {
    onUpdateSession(sessionKey(week, day), {
      status: activeSession.status === next ? '' : next,
    });
  };

  const handleFillExercisePlanned = (ep: ComputedExercisePlan) => {
    let anyLoggedNow = false;
    for (const sl of ep.sets) {
      if (!sl.planActive) continue;
      if (sl.isLogged) continue;
      anyLoggedNow = true;
      onUpdateSet(sl.key, {
        actualLb: ep.loadMode === 'Bodyweight' ? null : (sl.actualLb ?? sl.planLb),
        actualReps: sl.actualReps ?? sl.planReps,
        rpe: sl.rpe ?? (ep.phase === 'Warm-up' ? 5.5 : ep.category === 'Main' ? 8 : 7),
      });
    }
    if (anyLoggedNow && ep.planSets > 0) {
      scheduleAutoCollapse(ep.key);
    }
  };

  const handleQuickLogSet = (
    ep: ComputedExercisePlan,
    sl: ComputedExercisePlan['sets'][number]
  ) => {
    if (sl.isLogged) {
      // Unlog by clearing RPE so user can toggle back cleanly
      onUpdateSet(sl.key, { rpe: null });
      return;
    }
    const nextLb =
      ep.loadMode === 'Bodyweight' ? null : (sl.actualLb ?? sl.planLb);
    const nextReps = sl.actualReps ?? sl.planReps;
    const nextRpe = sl.rpe ?? (ep.phase === 'Warm-up' ? 5.5 : ep.category === 'Main' ? 8 : 7);
    onUpdateSet(sl.key, {
      actualLb: nextLb,
      actualReps: nextReps,
      rpe: nextRpe,
    });
    const willBeComplete =
      ep.completedSets + 1 >= ep.planSets &&
      (ep.loadMode === 'Bodyweight' || nextLb !== null) &&
      nextReps !== null;
    if (willBeComplete) {
      scheduleAutoCollapse(ep.key);
    }
    if (autoStartRest) {
      const restSec = resolveRestSeconds(exerciseConfigs[ep.exerciseId]?.restSecOverride, {
        category: ep.category,
        phase: ep.phase,
        lastRpe: nextRpe,
      });
      restControls.start(restSec, `${ep.exerciseName} rest`, ep.key);
    }
  };

  const renderRestTimer = (ep: ComputedExercisePlan) => {
    const override = exerciseConfigs[ep.exerciseId]?.restSecOverride;
    const lastRpe = ep.sets.filter((s) => s.isLogged).at(-1)?.rpe ?? null;
    const context = { category: ep.category, phase: ep.phase, lastRpe };
    return (
      <InlineRestTimer
        exerciseName={ep.exerciseName}
        ownerKey={ep.key}
        rest={rest}
        controls={restControls}
        effectiveSec={resolveRestSeconds(override, context)}
        smartSec={getSmartRestSeconds(context)}
        isCustom={override !== undefined}
        onSaveOverride={(sec) => onUpdateRestOverride(ep.exerciseId, sec)}
      />
    );
  };

  const handleToggleExpandAllDone = () => {
    const completedKeys = dayExercises
      .filter((ep) => ep.planSets > 0 && ep.completedSets >= ep.planSets)
      .map((ep) => ep.key);
    if (allCompletedExpanded) {
      setManualExpanded((prev) => {
        const next = { ...prev };
        for (const k of completedKeys) delete next[k];
        return next;
      });
    } else {
      setManualExpanded((prev) => {
        const next = { ...prev };
        for (const k of completedKeys) next[k] = true;
        return next;
      });
    }
  };

  return (
    <div className="space-y-5">
      {/* Week / Day Picker */}
      <div className="glass-card rounded-2xl p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Select Workout
          </div>
          <button
            type="button"
            onClick={onJumpToToday}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-400/30 text-[11px] font-semibold cursor-pointer"
          >
            <Crosshair className="w-3.5 h-3.5" />
            Jump to Today
          </button>
        </div>

        {/* Week pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {WEEKS_ORDER.map((w) => {
            const active = w === week;
            const isWarmup = w === 0;
            const isDeload = w === 4 || w === 8 || w === 12;
            const wDone =
              computed.weeklyMetrics.find((m) => m.week === w)?.sessionsDone ?? 0;
            return (
              <button
                key={w}
                type="button"
                onClick={() => onSelectWeekDay(w, day)}
                className={`relative shrink-0 min-w-[44px] h-11 px-2.5 rounded-xl text-xs font-tabular font-bold border transition-all cursor-pointer flex flex-col items-center justify-center leading-tight ${
                  active
                    ? isWarmup
                      ? 'bg-teal-400 text-slate-950 border-teal-300 shadow-[0_0_18px_rgba(45,212,191,0.35)]'
                      : 'bg-cyan-400 text-slate-950 border-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.35)]'
                    : isWarmup
                      ? 'bg-teal-500/15 text-teal-200 border-teal-400/35 hover:bg-teal-500/25'
                      : isDeload
                        ? 'bg-amber-500/10 text-amber-200 border-amber-400/25 hover:bg-amber-500/20'
                        : 'bg-white/5 text-slate-300 border-white/8 hover:bg-white/10'
                }`}
              >
                <span>W{w}</span>
                {isWarmup && (
                  <span className="text-[8px] font-sans font-bold uppercase tracking-wider opacity-85">
                    WU
                  </span>
                )}
                {wDone > 0 && !active && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-lime-400 text-slate-950 text-[9px] font-bold flex items-center justify-center">
                    {wDone}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Day pills */}
        <div className="grid grid-cols-5 gap-1.5">
          {DAYS_ORDER.map((d) => {
            const active = d === day;
            const s = computed.sessions.find((row) => row.week === week && row.day === d);
            const done = s?.status === 'Done';
            return (
              <button
                key={d}
                type="button"
                onClick={() => onSelectWeekDay(week, d)}
                className={`py-2.5 px-1 rounded-xl text-xs font-semibold border transition-all cursor-pointer flex flex-col items-center gap-0.5 ${
                  active
                    ? 'bg-cyan-500/20 text-white border-cyan-400/45 shadow-[0_0_14px_rgba(34,211,238,0.2)]'
                    : done
                      ? 'bg-lime-500/10 text-lime-200 border-lime-400/25'
                      : 'bg-white/[0.03] text-slate-400 border-white/8 hover:text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1">
                  {d.slice(0, 3)}
                  {done && <CheckCircle2 className="w-3 h-3 text-lime-400" />}
                </span>
                <span className="text-[10px] font-normal opacity-75">
                  {s?.gym === 'Apartment' ? 'Apt' : 'Office'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Session Hero Card */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-40 h-40 rounded-full bg-cyan-400/10 blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-tabular text-xs font-semibold text-cyan-300">
                {activeSession.dateLabel}
              </span>
              <PhaseBadge phase={activeSession.phase} />
              <button
                type="button"
                onClick={() =>
                  onToggleSessionGym(
                    week,
                    day,
                    activeSession.gym === 'Apartment' ? 'Office' : 'Apartment'
                  )
                }
                title="Switch gym location for this workout only"
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                  activeSession.isGymOverridden
                    ? 'bg-amber-500/15 text-amber-200 border-amber-400/40 hover:bg-amber-500/25'
                    : 'bg-white/8 text-slate-200 border-white/10 hover:bg-white/14'
                }`}
              >
                <MapPin className="w-3 h-3 opacity-80" />
                <span>{activeSession.gym}</span>
                {activeSession.isGymOverridden && (
                  <span className="text-[9px] uppercase tracking-wider opacity-85">Switched</span>
                )}
                <ArrowLeftRight className="w-2.5 h-2.5 opacity-65" />
              </button>
            </div>
            <h2 className="font-display text-2xl font-bold text-white tracking-tight">
              {activeSession.trainingFocus}
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-0.5">
              <span>
                Sets logged:{' '}
                <strong className="font-tabular text-slate-100">
                  {totalSetsDone}/{totalSetsPlanned}
                </strong>
              </span>
              <span>
                Planned cardio:{' '}
                <strong className="font-tabular text-slate-100">
                  {activeSession.planMin} min
                </strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleStatusToggle('Done')}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold border transition-all cursor-pointer min-h-[44px] ${
                activeSession.status === 'Done'
                  ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-[0_0_22px_rgba(163,230,53,0.35)]'
                  : 'bg-cyan-400/15 hover:bg-cyan-400/25 text-cyan-100 border-cyan-400/40'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {activeSession.status === 'Done' ? 'Completed' : 'Mark Done'}
            </button>

            <select
              aria-label="Session status"
              value={activeSession.status}
              onChange={(e) =>
                onUpdateSession(activeSession.key, {
                  status: e.target.value as SessionStatus,
                })
              }
              className="h-[44px] px-3 py-0 leading-[44px] rounded-xl bg-[#0B0F1A] text-xs font-semibold text-slate-200 border border-white/10 focus:outline-none focus:border-cyan-400/50 cursor-pointer"
            >
              <option value="">Not started</option>
              <option value="In progress">In progress</option>
              <option value="Done">Done</option>
              <option value="Skipped">Skipped</option>
            </select>
          </div>
        </div>
      </div>

      {/* Warm-up Week Banner */}
      {isWarmupWeek && (
        <div className="rounded-2xl p-4 bg-gradient-to-r from-teal-500/15 via-cyan-500/10 to-transparent border border-teal-400/35 flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-200">
              Week 0 · Warm-Up Week Primer
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              2 light sets at ~{Math.round((computed.exercisePlans[0]?.planTopLb && computed.exercisePlans[0]?.baseTopLb ? computed.exercisePlans[0].planTopLb / computed.exercisePlans[0].baseTopLb : 0.7) * 100)}% working load (target <strong>RPE 5–6</strong>). Groove technique, rehearse treadmill pace, and calibrate HR zones — <strong>does not alter Week 1 starting weights</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Cardio & Heart Rate Zone Card (Collapsible once logged) */}
      <div
        onFocusCapture={() => setCardioFocused(true)}
        onBlurCapture={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setCardioFocused(false);
          }
        }}
        className={`rounded-2xl bg-gradient-to-br border ${
          !isCardioExpanded
            ? 'border-lime-400/35 from-lime-500/10 via-transparent to-transparent'
            : hrZoneColor
        } bg-[#0D1320] overflow-hidden transition-all`}
      >
        {!isCardioExpanded ? (
          <button
            type="button"
            onClick={() => setCardioManualOpen(true)}
            className="w-full px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3 min-w-0">
              <CheckCircle2 className="w-5 h-5 text-lime-400 shrink-0" />
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-white truncate">
                  {activeSession.actualMode || activeSession.plannedCardio}
                </div>
                <div className="font-tabular text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
                  <span>{activeSession.actualMin ?? activeSession.planMin} min</span>
                  {activeSession.avgHr !== null && <span>· Avg {activeSession.avgHr} bpm</span>}
                  {activeSession.hardMin !== null && <span>· {activeSession.hardMin}m hard</span>}
                  <span className="text-lime-300 font-semibold">· Cardio logged</span>
                </div>
              </div>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ) : (
          <div className="p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <HeartPulse className="w-4 h-4" />
                  <span className="text-[11px] font-bold uppercase tracking-wider">
                    Cardio Target · {activeSession.intensity}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">
                  {activeSession.plannedCardio}
                </h3>
                <p className="text-xs text-slate-300 font-tabular">
                  {activeSession.planMin} min planned · Target zone{' '}
                  <strong className="text-white">
                    {activeSession.hrLow}–{activeSession.hrHigh} bpm
                  </strong>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(isIntervalDay || isWarmupPrimerDay) && (
                  <button
                    type="button"
                    onClick={onLaunchIntervalTimer}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs cursor-pointer min-h-[44px] ${
                      isWarmupPrimerDay
                        ? 'bg-teal-400 text-slate-950 shadow-[0_0_20px_rgba(45,212,191,0.3)] hover:bg-teal-300'
                        : 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.35)] hover:bg-rose-400'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isWarmupPrimerDay ? 'Launch Warm-up Timer' : 'Launch Interval Timer'}
                  </button>
                )}
                {isTreadmillTestDay && (
                  <button
                    type="button"
                    onClick={onLaunchTreadmillTimer}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-bold text-xs shadow-[0_0_20px_rgba(251,191,36,0.3)] hover:bg-amber-300 cursor-pointer min-h-[44px]"
                  >
                    <Flame className="w-3.5 h-3.5" />
                    Launch Test Timer
                  </button>
                )}
                {cardioComplete && (
                  <button
                    type="button"
                    onClick={() => setCardioManualOpen(false)}
                    aria-label="Collapse cardio tile"
                    title="Collapse cardio"
                    className="p-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-slate-300 border border-white/10 cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Actual min
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder={String(activeSession.planMin)}
                  value={activeSession.actualMin ?? ''}
                  onChange={(e) =>
                    onUpdateSession(activeSession.key, {
                      actualMin: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#070B14]/90 border border-white/10 font-tabular text-sm text-white focus:outline-none focus:border-cyan-400/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Avg HR (bpm)
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  placeholder={`${activeSession.hrLow}–${activeSession.hrHigh}`}
                  value={activeSession.avgHr ?? ''}
                  onChange={(e) =>
                    onUpdateSession(activeSession.key, {
                      avgHr: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#070B14]/90 border border-white/10 font-tabular text-sm text-white focus:outline-none focus:border-cyan-400/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Hard min
                </span>
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder={isIntervalDay ? '8' : '—'}
                  value={activeSession.hardMin ?? ''}
                  onChange={(e) =>
                    onUpdateSession(activeSession.key, {
                      hardMin: parseNullableNumber(e.target.value),
                    })
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#070B14]/90 border border-white/10 font-tabular text-sm text-white focus:outline-none focus:border-cyan-400/60"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Actual mode
                </span>
                <input
                  type="text"
                  placeholder={activeSession.plannedCardio}
                  value={activeSession.actualMode}
                  onChange={(e) =>
                    onUpdateSession(activeSession.key, {
                      actualMode: e.target.value,
                    })
                  }
                  className="w-full h-11 px-3 rounded-xl bg-[#070B14]/90 border border-white/10 text-sm text-white focus:outline-none focus:border-cyan-400/60"
                />
              </label>
            </div>

            <input
              type="text"
              placeholder="Cardio or session notes..."
              value={activeSession.notes}
              onChange={(e) =>
                onUpdateSession(activeSession.key, { notes: e.target.value })
              }
              className="mt-2.5 w-full h-10 px-3 rounded-xl bg-[#070B14]/70 border border-white/10 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>
        )}
      </div>

      {/* Strength Pyramid Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <h3 className="font-display text-base font-bold text-white">
            Strength Pyramid ({dayExercises.length} exercises)
          </h3>
          {completedExercisesCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-tabular font-bold bg-lime-500/15 text-lime-300 border border-lime-400/30">
              {completedExercisesCount}/{dayExercises.length} done
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {completedExercisesCount > 0 && (
            <button
              type="button"
              onClick={handleToggleExpandAllDone}
              className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              {allCompletedExpanded ? 'Collapse done' : 'Expand all'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowOptionalSets((v) => !v)}
            className="text-xs font-medium text-slate-400 hover:text-cyan-300 cursor-pointer"
          >
            {showOptionalSets ? 'Hide optional sets' : 'Show optional sets'}
          </button>
        </div>
      </div>

      {/* Exercise Cards */}
      <div className="space-y-3.5">
        {dayExercises.map((ep) => {
          const isBw = ep.loadMode === 'Bodyweight';
          const isComplete = ep.planSets > 0 && ep.completedSets >= ep.planSets;
          const isExpanded =
            focusedEpKey === ep.key ||
            Boolean(pendingCollapse[ep.key]) ||
            (manualExpanded[ep.key] !== undefined
              ? manualExpanded[ep.key]
              : !isComplete);
          const visibleSets = showOptionalSets
            ? ep.sets
            : ep.sets.filter((s) => s.planActive);
          const noteOpen = Boolean(expandedNotes[ep.key]) || ep.notes.length > 0;

          if (!isExpanded) {
            return (
              <div
                key={ep.key}
                className="glass-card rounded-2xl border border-lime-400/30 bg-lime-500/[0.04] overflow-hidden transition-all"
              >
                <button
                  type="button"
                  onClick={() =>
                    setManualExpanded((prev) => ({ ...prev, [ep.key]: true }))
                  }
                  className="w-full px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CheckCircle2 className="w-5 h-5 text-lime-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-display font-bold text-sm text-white flex flex-wrap items-center gap-1.5">
                        <span className="truncate">{ep.exerciseName}</span>
                        {ep.isSessionSwap ? (
                          <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/35">
                            Today only
                          </span>
                        ) : (
                          ep.isSwapped && (
                            <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 border border-cyan-400/25">
                              Swapped
                            </span>
                          )
                        )}
                      </div>
                      <div className="font-tabular text-[11px] text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                        <span className="text-lime-300 font-semibold">
                          {ep.completedSets}/{ep.planSets} sets
                        </span>
                        {ep.finalReps !== null && (
                          <span>
                            ·{' '}
                            {isBw
                              ? `BW × ${ep.finalReps}`
                              : `${ep.finalLb !== null ? fmtNum(ep.finalLb, 1) : '—'} lb × ${ep.finalReps}`}
                            {ep.finalRpe !== null ? ` @ RPE ${ep.finalRpe}` : ''}
                          </span>
                        )}
                        {ep.tracksE1rm && ep.finalE1rmLb !== null ? (
                          <span className="text-lime-200">· e1RM {fmtNum(ep.finalE1rmLb, 1)}</span>
                        ) : (
                          ep.volumeLbReps !== null &&
                          ep.volumeLbReps > 0 && (
                            <span className="text-slate-400">
                              · Vol {Math.round(ep.volumeLbReps).toLocaleString()}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </div>
                </button>
                {rest.ownerKey === ep.key && (
                  <div className="px-3 pb-3">{renderRestTimer(ep)}</div>
                )}
              </div>
            );
          }

          return (
            <div
              key={ep.key}
              onFocusCapture={() => setFocusedEpKey(ep.key)}
              onBlurCapture={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setFocusedEpKey((cur) => (cur === ep.key ? null : cur));
                }
              }}
              className={`glass-card rounded-2xl overflow-hidden border transition-all ${
                ep.category === 'Main'
                  ? ep.inMaintenanceMode
                    ? 'border-emerald-400/35 shadow-[0_10px_28px_-14px_rgba(16,185,129,0.28)]'
                    : 'border-cyan-400/25 shadow-[0_10px_28px_-14px_rgba(34,211,238,0.28)]'
                  : isComplete
                    ? 'border-lime-400/30'
                    : 'border-white/8'
              }`}
            >
              {/* Card Header */}
              <div className="p-4 pb-3 border-b border-white/6 flex flex-col gap-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                          ep.category === 'Main'
                            ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-400/35'
                            : 'bg-white/6 text-slate-300 border border-white/8'
                        }`}
                      >
                        {ep.category}
                      </span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-white/5 text-slate-400">
                        {ep.loadMode}
                      </span>
                      <span className="font-tabular text-[10px] text-slate-400">
                        Target final: {ep.phase === 'Warm-up' ? `${ep.sets[1]?.planReps ?? 8} reps @ RPE 5–6` : `${ep.targetFinalReps} reps`}
                      </span>
                      {ep.isSessionSwap ? (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-violet-500/18 text-violet-200 border border-violet-400/35">
                          Today only · Planned: {ep.plannedExerciseName}
                        </span>
                      ) : (
                        ep.isSwapped && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-200 border border-cyan-400/25">
                            Swapped · Default: {ep.baseExerciseName}
                          </span>
                        )
                      )}
                      {ep.category === 'Main' && ep.goalWeightLb !== null && (
                        ep.inMaintenanceMode ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                            <ShieldCheck className="w-3 h-3" />
                            Maintaining ✓ · {ep.maintenanceRepRangeLabel}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-200 border border-sky-400/25">
                            Goal: {ep.maintenanceRepRangeLabel}
                          </span>
                        )
                      )}
                    </div>
                    <h4 className="font-display font-bold text-white text-base leading-snug">
                      {ep.exerciseName}
                    </h4>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                      {isComplete && (
                        <button
                          type="button"
                          onClick={() =>
                            setManualExpanded((prev) => {
                              const next = { ...prev };
                              delete next[ep.key];
                              return next;
                            })
                          }
                          aria-label={`Collapse ${ep.exerciseName}`}
                          title="Collapse completed exercise"
                          className="p-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <span className="font-tabular text-xs font-semibold text-slate-300">
                      {ep.completedSets}/{ep.planSets} sets
                    </span>
                  </div>
                </div>

                {/* Telemetry Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-tabular">
                    {!isBw && (
                      <span className="text-slate-400">
                        Top:{' '}
                        <strong className="text-slate-100">
                          {ep.planTopLb !== null ? `${fmtNum(ep.planTopLb, 1)} lb` : 'Set load'}
                        </strong>
                      </span>
                    )}
                    {!isBw && ep.nextBaseLb !== null && ep.action && ep.action !== 'Log all sets' && (
                      <span className="text-slate-400">
                        Next:{' '}
                        <strong className="text-cyan-300">
                          {fmtNum(ep.nextBaseLb, 1)} lb
                        </strong>
                      </span>
                    )}
                    {ep.tracksE1rm && ep.finalE1rmLb !== null && (
                      <span className="px-2 py-0.5 rounded-md bg-lime-500/15 text-lime-300 border border-lime-400/25 font-semibold">
                        e1RM {fmtNum(ep.finalE1rmLb, 1)} lb
                      </span>
                    )}
                    {ep.volumeLbReps !== null && ep.volumeLbReps > 0 && (
                      <span className="text-slate-400">
                        Vol <strong className="text-slate-200">{Math.round(ep.volumeLbReps).toLocaleString()}</strong>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {ep.isSessionSwap && (
                      <button
                        type="button"
                        onClick={() => onRevertSessionSwap(week, day, ep.exerciseId)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-violet-500/12 hover:bg-violet-500/22 text-violet-200 text-[11px] font-semibold border border-violet-400/30 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Revert
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenSwapModal(ep.exerciseId, week, day)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-[11px] font-semibold border border-white/10 cursor-pointer"
                    >
                      <ArrowLeftRight className="w-3 h-3 text-cyan-300" />
                      Swap
                    </button>
                    <button
                      type="button"
                      onClick={() => handleFillExercisePlanned(ep)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-[11px] font-semibold border border-cyan-400/25 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Fill Plan
                    </button>
                  </div>
                </div>

                {renderRestTimer(ep)}

                {!ep.isAvailableAtGym && (
                  <div className="mt-1 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/35 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      Not available at <strong>{activeSession.gym}</strong> gym
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSwapModal(ep.exerciseId, week, day)}
                      className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-bold border border-amber-400/40 cursor-pointer"
                    >
                      Swap for {activeSession.gym}
                    </button>
                  </div>
                )}

                {ep.dbRackWarning && (
                  <div className="mt-1 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-400/30 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                    <span className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      {ep.dbRackWarning}
                    </span>
                    <button
                      type="button"
                      onClick={() => onOpenSwapModal(ep.exerciseId, week, day)}
                      className="px-2 py-1 rounded-lg bg-amber-400/15 hover:bg-amber-400/25 text-amber-100 font-semibold border border-amber-400/30 cursor-pointer"
                    >
                      Swap
                    </button>
                  </div>
                )}
              </div>

              {/* Set Rows */}
              <div className="divide-y divide-white/5">
                {visibleSets.map((sl) => {
                  const inactive = !sl.planActive;
                  return (
                    <div
                      key={sl.key}
                      className={`p-3 sm:px-4 space-y-2 transition-colors ${
                        inactive
                          ? 'opacity-45 bg-black/20'
                          : sl.isLogged
                            ? 'bg-lime-500/[0.05]'
                            : ''
                      }`}
                    >
                      <div className="flex items-center gap-2 sm:gap-3">
                        {/* Set Badge */}
                        <div className="w-11 shrink-0 text-center">
                          <div className="text-[10px] font-semibold uppercase text-slate-500">
                            Set {sl.setNumber}
                          </div>
                          <div className="font-tabular text-[11px] text-slate-300 leading-tight">
                            {inactive
                              ? 'Off'
                              : isBw
                                ? `×${sl.planReps}`
                                : `${sl.planLb !== null ? fmtNum(sl.planLb, sl.planLb % 1 === 0 ? 0 : 1) : '—'}×${sl.planReps}`}
                          </div>
                        </div>

                        {/* Inputs */}
                        <div className={`flex-1 grid gap-2 ${isBw ? 'grid-cols-2' : 'grid-cols-3'}`}>
                          {!isBw && (
                            <input
                              type="number"
                              inputMode="decimal"
                              disabled={inactive}
                              aria-label={`${ep.exerciseName} set ${sl.setNumber} weight`}
                              placeholder={sl.planLb !== null ? `${fmtNum(sl.planLb, sl.planLb % 1 === 0 ? 0 : 1)}` : 'lb'}
                              value={sl.actualLb ?? ''}
                              onChange={(e) =>
                                onUpdateSet(sl.key, {
                                  actualLb: parseNullableNumber(e.target.value),
                                })
                              }
                              className="h-11 px-2.5 rounded-xl bg-[#090D16] border border-white/10 font-tabular text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60"
                            />
                          )}
                          <input
                            type="number"
                            inputMode="numeric"
                            disabled={inactive}
                            aria-label={`${ep.exerciseName} set ${sl.setNumber} reps`}
                            placeholder={sl.planReps !== null ? `${sl.planReps} reps` : 'reps'}
                            value={sl.actualReps ?? ''}
                            onChange={(e) =>
                              onUpdateSet(sl.key, {
                                actualReps: parseNullableNumber(e.target.value),
                              })
                            }
                            className="h-11 px-2.5 rounded-xl bg-[#090D16] border border-white/10 font-tabular text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60"
                          />
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.5"
                            min="1"
                            max="10"
                            disabled={inactive}
                            aria-label={`${ep.exerciseName} set ${sl.setNumber} RPE`}
                            placeholder="RPE"
                            value={sl.rpe ?? ''}
                            onChange={(e) =>
                              onUpdateSet(sl.key, {
                                rpe: parseNullableNumber(e.target.value),
                              })
                            }
                            className="h-11 px-2.5 rounded-xl bg-[#090D16] border border-white/10 font-tabular text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60"
                          />
                        </div>

                        {/* Check toggle */}
                        <button
                          type="button"
                          disabled={inactive}
                          onClick={() => handleQuickLogSet(ep, sl)}
                          title={sl.isLogged ? 'Unmark set' : 'Log set'}
                          className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center border transition-all cursor-pointer ${
                            inactive
                              ? 'bg-white/[0.02] border-white/5 text-slate-600 cursor-not-allowed'
                              : sl.isLogged
                                ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-[0_0_16px_rgba(163,230,53,0.3)]'
                                : 'bg-white/5 hover:bg-cyan-500/20 text-slate-400 hover:text-cyan-200 border-white/10'
                          }`}
                        >
                          <Check className="w-5 h-5" />
                        </button>
                      </div>

                      {/* Quick RPE tap chips on active unlogged or focused final set */}
                      {!inactive && (
                        <div className="flex items-center justify-between pl-13 pr-13 gap-1">
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-500 mr-1">RPE:</span>
                            {RPE_CHIPS.map((r) => (
                              <button
                                key={r}
                                type="button"
                                onClick={() => onUpdateSet(sl.key, { rpe: r })}
                                className={`px-2 py-0.5 rounded-md font-tabular text-[11px] font-semibold cursor-pointer border transition-colors ${
                                  sl.rpe === r
                                    ? r === 10
                                      ? 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                                      : 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40'
                                    : 'bg-white/[0.03] text-slate-400 border-white/5 hover:bg-white/10'
                                }`}
                              >
                                {r}
                              </button>
                            ))}
                          </div>
                          {sl.tracksE1rm && sl.e1rmLb !== null && (
                            <span className="font-tabular text-[10px] text-lime-300/90 hidden sm:inline">
                              e1RM {fmtNum(sl.e1rmLb, 1)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Exercise Note Footer */}
              <div className="px-4 py-2.5 bg-white/[0.02] border-t border-white/5">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedNotes((prev) => ({ ...prev, [ep.key]: !noteOpen }))
                  }
                  className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {noteOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {ep.notes ? 'Exercise note' : 'Add exercise note'}
                </button>
                {noteOpen && (
                  <input
                    type="text"
                    placeholder="Tempo, machine setting, pain check, substitution..."
                    value={ep.notes}
                    onChange={(e) => onUpdateExerciseNote(ep.key, e.target.value)}
                    className="mt-2 w-full h-10 px-3 rounded-xl bg-[#090D16] border border-white/10 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
