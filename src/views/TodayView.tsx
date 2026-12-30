import { triggerHaptic } from '../hooks/feedback';
import { elapsedSeconds, nextSession } from '../engine/workout';
import { formatMmSs } from '../hooks/useTimers';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Flame,
  HeartPulse,
  MapPin,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TREADMILL_TEST_WEEKS } from '../data/templateData';
import { getVariationsForSlot } from '../data/exerciseVariations';
import { MAX_SETS_PER_EXERCISE, findResumeTarget, formatTargetLabel } from '../engine/calculations';
import { getSmartRestSeconds, resolveRestSeconds } from '../engine/restTimer';
import { CALENDAR_DAYS, WEEKEND_BUFFER_DAYS, describeWeek, weekLabel } from '../engine/schedule';
import { validateTargetOverride } from '../engine/targetOverrides';
import type {
  CalendarDay,
  ComputedExercisePlan,
  ComputedSession,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseConfigOverride,
  GarminDailyInput,
  GlobalAssumptions,
  GymLocation,
  NextTargetOverride,
  RecoveryMetricSnapshot,
  SessionLogInput,
  SessionStatus,
  SetLogInput,
} from '../engine/types';
import type { RestTimerState } from '../hooks/useTimers';
import { InlineRestTimer, type RestTimerControls } from '../components/InlineRestTimer';
import { ReassessReviewPanel } from '../components/ReassessReviewPanel';
import { SessionRecapModal } from '../components/SessionRecapModal';
import { SetRow } from '../components/SetRow';
import { WeekDayPicker } from '../components/WeekDayPicker';
import { ActionBadge, PhaseBadge, fmtLb, fmtNum, parseNullableNumber } from '../components/ui';

interface TodayViewProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  /** Calendar slots (0 = Monday) taken as breaks in the selected week. */
  breakSlots: number[];
  /** Given only while this workout and the ones after it can still move. */
  onMarkBreakDay?: () => void;
  onRemoveBreakDay: (week: number, breakDay: CalendarDay) => void;
  /** Given only when the selected week can still be turned into a vacation. */
  onTakeVacation?: () => void;
  onRemoveVacation: (trainingWeek: number) => void;
  onUpdateSession: (key: string, patch: Partial<SessionLogInput>) => void;
  onUpdateSet: (key: string, patch: Partial<SetLogInput>) => void;
  onUpdateGarmin: (dayIndex: number, patch: Partial<GarminDailyInput>) => void;
  onAddSet: (week: number, slotId: string) => void;
  onRemoveAddedSet: (week: number, slotId: string, setNumber: number) => void;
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
  onSetTargetOverride: (
    week: number,
    day: DayOfWeek,
    exerciseId: string,
    override: NextTargetOverride
  ) => void;
  onClearTargetOverride: (week: number, day: DayOfWeek, exerciseId: string) => void;
  noRackLimits: Pick<GlobalAssumptions, 'noRackPressLimitLb' | 'noRackSquatLimitLb'>;
  restDate?: string;
  reviewRequested?: boolean;
  onReviewOpened?: () => void;
  haptics?: boolean;
  focusMode?: boolean;
  onToggleFocus?: () => void;
  autoStartRest: boolean;
  currentBlockName?: string;
  onOpenNextBlockDraft?: () => void;
  newerBlockName?: string | null;
  onJumpToNewerBlock?: () => void;
}

const getDefaultRpe = (ep: ComputedExercisePlan) =>
  ep.phase === 'Warm-up' ? 5.5 : ep.category === 'Main' ? 8 : 7;

const preserveRpeSource = (sl: ComputedExercisePlan['sets'][number]): SetLogInput['rpeSource'] =>
  sl.rpeSource === 'estimated' || sl.rpeSource === 'confirmed' ? sl.rpeSource : undefined;

const shouldShowNextTarget = (ep: ComputedExercisePlan) =>
  Boolean(
    ep.nextRegularTarget &&
    ep.action &&
    ep.action !== 'Log all sets' &&
    !(ep.isSessionSwap && ep.noRackNote !== null)
  );

const isExerciseComplete = (ep: ComputedExercisePlan) =>
  ep.totalSets > 0 && ep.completedSets >= ep.totalSets;

const getVariationNoRackLift = (ep: ComputedExercisePlan) =>
  getVariationsForSlot(ep.exerciseId).find((v) => v.id === ep.activeVariationId)?.noRackLift;

function Elapsed({ session }: { session: ComputedSession }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = elapsedSeconds(session, now);
  return seconds === null ? null : (
    <strong className="font-tabular text-cyan-200" aria-label="Workout elapsed">
      {formatMmSs(seconds)}
    </strong>
  );
}

export function TodayView({
  computed,
  week,
  day,
  onSelectWeekDay,
  onJumpToToday,
  breakSlots,
  onMarkBreakDay,
  onRemoveBreakDay,
  onTakeVacation,
  onRemoveVacation,
  onUpdateSession,
  onUpdateSet,
  onUpdateGarmin,
  onAddSet,
  onRemoveAddedSet,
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
  onSetTargetOverride,
  onClearTargetOverride,
  noRackLimits,
  restDate,
  reviewRequested,
  onReviewOpened,
  haptics,
  focusMode,
  onToggleFocus,
  autoStartRest,
  currentBlockName,
  onOpenNextBlockDraft,
  newerBlockName,
  onJumpToNewerBlock,
}: TodayViewProps) {
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});
  const [manualExpanded, setManualExpanded] = useState<Record<string, boolean>>({});
  const [focusedEpKey, setFocusedEpKey] = useState<string | null>(null);
  const [pendingCollapse, setPendingCollapse] = useState<Record<string, boolean>>({});
  const [cardioSessionKey, setCardioSessionKey] = useState<string | null>(null);
  const [editingOverrideKey, setEditingOverrideKey] = useState<string | null>(null);
  const [editingOverrideScope, setEditingOverrideScope] = useState<'next' | 'current'>('next');
  const [overrideLoadInput, setOverrideLoadInput] = useState('');
  const [overrideRepsInput, setOverrideRepsInput] = useState('');
  const [recapOpen, setRecapOpen] = useState(false);
  const [dismissedFatigueSessions, setDismissedFatigueSessions] = useState<Record<string, boolean>>(
    {}
  );
  const [pendingScrollSetKey, setPendingScrollSetKey] = useState<string | null>(null);
  // Counts removals, so the rows that move up a place start fresh
  const [removedSets, setRemovedSets] = useState(0);
  const collapseTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!pendingScrollSetKey) return;
    const timerId = window.setTimeout(() => {
      const el = document.getElementById(`set-row-${pendingScrollSetKey}`);
      if (el) {
        el.scrollIntoView({ behavior: 'instant', block: 'center' });
        const input = el.querySelector<HTMLInputElement>('input');
        (input ?? el.querySelector('button'))?.focus({ preventScroll: true });
      }
      setPendingScrollSetKey(null);
    }, 60);
    return () => window.clearTimeout(timerId);
  }, [pendingScrollSetKey, week, day]);

  const openOverrideEditor = (ep: ComputedExercisePlan, scope: 'next' | 'current' = 'next') => {
    if (scope === 'current') {
      setEditingOverrideKey(ep.key);
      setEditingOverrideScope('current');
      setOverrideLoadInput(
        ep.loadMode === 'Bodyweight' || ep.planTopLb === null ? '' : String(ep.planTopLb)
      );
      setOverrideRepsInput(String(ep.targetFinalReps));
      return;
    }
    const next = ep.nextRegularTarget;
    if (!next || next.week === null) return;
    setEditingOverrideKey(ep.key);
    setEditingOverrideScope('next');
    setOverrideLoadInput(
      ep.loadMode === 'Bodyweight' || next.loadLb === null ? '' : String(next.loadLb)
    );
    setOverrideRepsInput(String(next.reps));
  };

  const closeOverrideEditor = () => {
    setEditingOverrideKey(null);
    setEditingOverrideScope('next');
    setOverrideLoadInput('');
    setOverrideRepsInput('');
  };

  const renderNextTargetActions = (ep: ComputedExercisePlan, compact: boolean) => {
    const next = ep.nextRegularTarget;
    if (!next || !next.canAdjustNextTarget || next.week === null) return null;
    const btnSize = compact
      ? 'px-2 py-0.5 rounded-md text-[10px]'
      : 'min-h-[30px] px-2.5 rounded-lg text-[11px]';
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => openOverrideEditor(ep)}
          className={`${btnSize} bg-white/8 hover:bg-white/14 text-cyan-200 border border-white/10 font-semibold cursor-pointer`}
        >
          {next.isOverridden ? 'Edit' : 'Adjust'}
        </button>
        {next.isOverridden && (
          <button
            type="button"
            onClick={() => onClearTargetOverride(next.week!, ep.day, ep.exerciseId)}
            className={`${btnSize} bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 font-semibold cursor-pointer`}
          >
            Reset
          </button>
        )}
      </div>
    );
  };

  const renderNextTargetOverrideEditor = (ep: ComputedExercisePlan) => {
    if (editingOverrideKey !== ep.key) return null;
    const isCurrent = editingOverrideScope === 'current';
    const next = ep.nextRegularTarget;
    const targetWeek = isCurrent ? ep.week : (next?.week ?? null);
    if (targetWeek === null) return null;
    const targetWeekLabel = isCurrent ? weekLabel(ep.week) : (next?.weekLabel ?? 'next');
    const calcLabel = isCurrent
      ? formatTargetLabel(ep.loadMode, ep.calculatedBaseTopLb, ep.calculatedTargetFinalReps)
      : (next?.calculatedLabel ?? '');
    const isTargetOverridden = isCurrent ? ep.isTargetOverridden : Boolean(next?.isOverridden);
    const targetEp = isCurrent
      ? ep
      : computed.exercisePlans.find(
          (row) => row.week === targetWeek && row.day === ep.day && row.exerciseId === ep.exerciseId
        );
    const isBwTarget = (targetEp?.loadMode ?? ep.loadMode) === 'Bodyweight';
    const parsedLoad = isBwTarget ? null : parseNullableNumber(overrideLoadInput);
    const parsedReps = parseNullableNumber(overrideRepsInput);
    const validation = validateTargetOverride({
      loadMode: targetEp?.loadMode ?? ep.loadMode,
      incrementLb: targetEp?.incrementLb ?? ep.incrementLb,
      loadLb: parsedLoad,
      reps: parsedReps,
      gym: targetEp?.gym ?? ep.gym,
      equipment: targetEp?.variationEquipment ?? ep.variationEquipment,
      name: targetEp?.exerciseName ?? ep.exerciseName,
      noRackLift: targetEp ? getVariationNoRackLift(targetEp) : getVariationNoRackLift(ep),
      limits: noRackLimits,
    });
    return (
      <div className="mt-2 p-2.5 rounded-xl bg-[#070B14]/85 border border-cyan-400/30 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-300">
          <span className="font-semibold text-cyan-200">Adjust {targetWeekLabel} target</span>
          <span className="font-tabular text-slate-400">Calc: {calcLabel}</span>
        </div>
        <div className={`grid gap-2 ${isBwTarget ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {!isBwTarget && (
            <label className="space-y-0.5">
              <span className="block text-[10px] text-slate-400">Load (lb)</span>
              <input
                type="number"
                inputMode="decimal"
                aria-label={`Next target load for ${ep.exerciseName}`}
                aria-invalid={Boolean(validation.loadError)}
                value={overrideLoadInput}
                onChange={(e) => setOverrideLoadInput(e.target.value)}
                className={`w-full h-11 px-2.5 rounded-xl font-tabular text-sm text-white focus:outline-none ${
                  validation.loadError
                    ? 'bg-rose-500/10 border border-rose-400/70'
                    : 'bg-[#090D16] border border-white/15 focus:border-cyan-400/60'
                }`}
              />
            </label>
          )}
          <label className="space-y-0.5">
            <span className="block text-[10px] text-slate-400">Final-set reps</span>
            <input
              type="number"
              inputMode="numeric"
              aria-label={`Next target reps for ${ep.exerciseName}`}
              aria-invalid={Boolean(validation.repsError)}
              value={overrideRepsInput}
              onChange={(e) => setOverrideRepsInput(e.target.value)}
              className={`w-full h-11 px-2.5 rounded-xl font-tabular text-sm text-white focus:outline-none ${
                validation.repsError
                  ? 'bg-rose-500/10 border border-rose-400/70'
                  : 'bg-[#090D16] border border-white/15 focus:border-cyan-400/60'
              }`}
            />
          </label>
        </div>
        {validation.error && (
          <p role="alert" className="text-[11px] font-medium text-rose-300">
            {validation.error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!validation.valid || !validation.normalized}
            onClick={() => {
              if (!validation.normalized) return;
              onSetTargetOverride(targetWeek, ep.day, ep.exerciseId, validation.normalized);
              closeOverrideEditor();
            }}
            className="min-h-[38px] px-3 rounded-lg bg-cyan-400 text-slate-950 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={closeOverrideEditor}
            className="min-h-[38px] px-3 rounded-lg bg-white/8 hover:bg-white/12 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          {isTargetOverridden && (
            <button
              type="button"
              onClick={() => {
                onClearTargetOverride(targetWeek, ep.day, ep.exerciseId);
                closeOverrideEditor();
              }}
              className="min-h-[38px] px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/35 text-xs font-semibold cursor-pointer"
            >
              Reset to calc
            </button>
          )}
        </div>
      </div>
    );
  };

  const activeSession: ComputedSession =
    computed.sessions.find((s) => s.week === week && s.day === day) ?? computed.sessions[0];

  useEffect(() => {
    setRecapOpen(false);
  }, [activeSession.key]);
  useEffect(() => {
    if (reviewRequested) {
      setRecapOpen(true);
      onReviewOpened?.();
    }
  }, [reviewRequested, onReviewOpened]);

  useEffect(() => {
    return () => {
      for (const timerId of Object.values(collapseTimersRef.current)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  /** Drops a manual expand, so a card folds once its sets are done. */
  const clearManualExpand = (epKey: string) =>
    setManualExpanded((prev) => {
      const next = { ...prev };
      delete next[epKey];
      return next;
    });

  const scheduleAutoCollapse = (epKey: string) => {
    if (collapseTimersRef.current[epKey]) {
      window.clearTimeout(collapseTimersRef.current[epKey]);
    }
    setPendingCollapse((prev) => ({ ...prev, [epKey]: true }));
    clearManualExpand(epKey);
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

  const completedExercisesCount = dayExercises.filter((ep) => isExerciseComplete(ep)).length;
  const [workingSessionKey, setWorkingSessionKey] = useState<string | null>(null);
  const resumeTarget = findResumeTarget(computed, week, day);
  const otherSession =
    computed.sessions
      .filter((s) => s.calendarDay && s.key !== activeSession.key && s.status === 'In progress')
      .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))[0] ??
    computed.sessions.find(
      (s) =>
        resumeTarget &&
        !resumeTarget.isCurrentSession &&
        s.day === resumeTarget.day &&
        s.week === resumeTarget.week
    );
  const inWorkout =
    workingSessionKey === activeSession.key && activeSession.status === 'In progress';
  const current =
    dayExercises.find((ep) => manualExpanded[ep.key]) ??
    dayExercises.find((ep) => !isExerciseComplete(ep)) ??
    dayExercises.at(-1);
  const timerExercise = computed.exercisePlans.find((ep) => ep.key === rest.ownerKey) ?? current;
  const jump = (ep: ComputedExercisePlan) => {
    setManualExpanded({ [ep.key]: true });
    if (inWorkout && ep.week === week && ep.day === day)
      onUpdateSession(activeSession.key, { lastExercise: ep.key });
    const row = ep.sets.find((s) => s.planActive && !s.isLogged) ?? ep.sets[0];
    if (row) setPendingScrollSetKey(row.key);
  };

  const totalSetsPlanned = dayExercises.reduce((acc, e) => acc + e.totalSets, 0);
  const totalSetsDone = dayExercises.reduce((acc, e) => acc + e.completedSets, 0);
  const { kind: weekKind, trainingWeek } = describeWeek(week);
  const isReturnWeek = weekKind === 'return';
  const isWarmupWeek = week === 0 || isReturnWeek;
  const isIntervalDay = activeSession.hrZoneType === 'interval';
  const isThresholdDay = activeSession.hrZoneType === 'threshold';
  const isWarmupPrimerDay = isWarmupWeek && day === 'Monday';
  const isTreadmillTestDay =
    day === 'Thursday' && (TREADMILL_TEST_WEEKS as readonly number[]).includes(week);

  const isDropped = activeSession.calendarDay === null;
  // With the weekend already used up, one more break costs the week its last workout
  const lostToNextBreak =
    breakSlots.length >= WEEKEND_BUFFER_DAYS
      ? computed.sessions.filter((s) => s.week === week && s.calendarDay !== null).at(-1)
      : undefined;

  const cardioComplete = (activeSession.actualMin ?? 0) > 0;
  const isCardioExpanded = cardioSessionKey === activeSession.key;
  const begin = (activity: 'resume' | 'first' | 'cardio' = 'resume', session = activeSession) => {
    if (restDate || session.key !== activeSession.key) onSelectWeekDay(session.week, session.day);
    const unfinished = computed.exercisePlans.filter(
      (ep) => ep.week === session.week && ep.day === session.day && !isExerciseComplete(ep)
    );
    const preferred =
      activity === 'resume' && unfinished.find((ep) => ep.key === session.lastExercise);
    const next = preferred || unfinished[0];
    setWorkingSessionKey(session.key);
    onUpdateSession(session.key, { status: 'In progress' });
    if (activity !== 'cardio' && next) jump(next);
    else {
      setCardioSessionKey(session.key);
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>('#cardio input');
        input?.focus();
        input?.scrollIntoView({ block: 'center' });
      });
    }
  };

  const hrZoneColor =
    activeSession.hrZoneType === 'interval'
      ? 'from-rose-500/25 via-amber-500/15 to-transparent border-rose-400/35 text-rose-200'
      : activeSession.hrZoneType === 'threshold'
        ? 'from-amber-500/25 via-orange-500/15 to-transparent border-amber-400/35 text-amber-200'
        : activeSession.hrZoneType === 'conversational'
          ? isWarmupWeek
            ? 'from-teal-500/25 via-cyan-500/10 to-transparent border-teal-400/35 text-teal-200'
            : 'from-cyan-500/25 via-sky-500/10 to-transparent border-cyan-400/35 text-cyan-200'
          : 'from-lime-500/20 via-emerald-500/10 to-transparent border-lime-400/30 text-lime-200';

  const handleFillExercisePlanned = (ep: ComputedExercisePlan) => {
    let anyLoggedNow = false;
    let skippedInvalid = false;
    for (const sl of ep.sets) {
      if (!sl.planActive) continue;
      if (sl.isLogged) continue;
      if (sl.hasValidationError) {
        skippedInvalid = true;
        continue;
      }
      anyLoggedNow = true;
      const hasRpe = sl.rpe !== null;
      const patch: Partial<SetLogInput> = {
        actualLb: ep.loadMode === 'Bodyweight' ? null : (sl.actualLb ?? sl.planLb),
        actualReps: sl.actualReps ?? sl.planReps,
        rpe: hasRpe ? sl.rpe : getDefaultRpe(ep),
      };
      patch.rpeSource = hasRpe ? preserveRpeSource(sl) : 'estimated';
      onUpdateSet(sl.key, patch);
    }
    if (anyLoggedNow) setWorkingSessionKey(activeSession.key);
    if (anyLoggedNow && !skippedInvalid) {
      scheduleAutoCollapse(ep.key);
    }
  };

  const startRestAfterSet = (ep: ComputedExercisePlan, lastRpe: number | null) => {
    triggerHaptic('complete', !!haptics);
    if (!autoStartRest) return;
    const restSec = resolveRestSeconds(exerciseConfigs[ep.exerciseId]?.restSecOverride, {
      category: ep.category,
      phase: ep.phase,
      lastRpe,
    });
    restControls.start(restSec, `${ep.exerciseName} rest`, ep.key);
  };

  const handleQuickLogSet = (
    ep: ComputedExercisePlan,
    sl: ComputedExercisePlan['sets'][number],
    rpe: number | null = sl.rpe,
    confirmRpe = false
  ) => {
    if (sl.isLogged || sl.hasValidationError) return;
    const nextLb = ep.loadMode === 'Bodyweight' ? null : (sl.actualLb ?? sl.planLb);
    const nextReps = sl.actualReps ?? sl.planReps;
    const nextRpe = rpe ?? getDefaultRpe(ep);
    const nextRpeSource: SetLogInput['rpeSource'] = confirmRpe
      ? 'confirmed'
      : sl.rpe !== null
        ? preserveRpeSource(sl)
        : 'estimated';
    setWorkingSessionKey(activeSession.key);
    onUpdateSet(sl.key, {
      actualLb: nextLb,
      actualReps: nextReps,
      rpe: nextRpe,
      rpeSource: nextRpeSource,
    });
    const willBeLogged =
      (ep.loadMode === 'Bodyweight' || (nextLb !== null && nextLb > 0)) &&
      nextReps !== null &&
      Number.isInteger(nextReps) &&
      nextReps >= 0;
    if (!willBeLogged) return;
    if (ep.completedSets + 1 >= ep.totalSets) {
      // The tapped button unmounts with its row, so no blur will release the card
      setFocusedEpKey(null);
      scheduleAutoCollapse(ep.key);
    }
    startRestAfterSet(ep, nextRpe);
  };

  const handleConfirmSetRpe = (sl: ComputedExercisePlan['sets'][number]) => {
    if (sl.rpe === null) return;
    onUpdateSet(sl.key, { rpeSource: 'confirmed' });
  };

  const renderRpeConfirmBanner = (ep: ComputedExercisePlan, className: string) => {
    const finalPlannedSet = ep.sets[ep.planSets - 1];
    if (!ep.needsRpeConfirmation || !finalPlannedSet) return null;
    const reasonText =
      ep.finalRpe !== null && ep.finalRpe >= 10
        ? `Final RPE ${ep.finalRpe} is estimated — confirm to apply RPE-10 check.`
        : `Final RPE ${ep.finalRpe} is estimated — holding target until confirmed.`;
    return (
      <div
        className={`${className} px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/35 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-100`}
      >
        <span>{reasonText}</span>
        <button
          type="button"
          onClick={() => handleConfirmSetRpe(finalPlannedSet)}
          className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-bold border border-amber-400/40 cursor-pointer"
        >
          Confirm RPE {ep.finalRpe}
        </button>
      </div>
    );
  };

  const renderRepeatedDifficultyBanner = (ep: ComputedExercisePlan, className: string) => {
    const review = ep.repeatedDifficultyReview;
    if (!review) return null;
    return (
      <div
        className={`${className} px-3 py-2.5 rounded-xl bg-amber-500/12 border border-amber-400/35 space-y-1.5 text-[11px] text-amber-100`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-amber-200">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            Repeated difficulty review
          </span>
          {review.isApplied ? (
            <span className="px-2 py-0.5 rounded bg-lime-500/20 text-lime-200 border border-lime-400/35 text-[10px] font-bold">
              Applied ({review.suggestedLabel})
            </span>
          ) : review.alreadyReduced ? (
            <span className="px-2 py-0.5 rounded bg-white/10 text-slate-200 border border-white/15 text-[10px] font-semibold">
              Auto-reduction applied
            </span>
          ) : (
            review.canApply &&
            review.suggestedOverride &&
            review.targetWeek !== null && (
              <button
                type="button"
                onClick={() =>
                  onSetTargetOverride(
                    review.targetWeek!,
                    ep.day,
                    ep.exerciseId,
                    review.suggestedOverride!
                  )
                }
                className="min-h-[30px] px-2.5 rounded-lg bg-amber-400/25 hover:bg-amber-400/35 text-amber-50 font-bold border border-amber-400/45 cursor-pointer"
              >
                Apply {review.suggestedLabel}
              </button>
            )
          )}
        </div>
        <p className="text-amber-100/95 leading-snug">{review.reason}</p>
        <ul className="space-y-0.5 text-[10px] font-tabular text-slate-200/90">
          {review.sessions.map((s) => (
            <li key={`${s.blockId ?? 'cur'}-${s.week}`}>• {s.summary}</li>
          ))}
        </ul>
      </div>
    );
  };

  const renderPlateauBanner = (ep: ComputedExercisePlan, className: string) => {
    const review = ep.plateauReview;
    if (!review) return null;
    const targetsCurrent = review.targetWeek === ep.week;
    return (
      <div
        className={`${className} px-3 py-2.5 rounded-xl bg-sky-500/12 border border-sky-400/35 space-y-1.5 text-[11px] text-sky-100`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-sky-200">
            <AlertTriangle className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            Plateau review (3 sessions)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {review.isApplied ? (
              <span className="px-2 py-0.5 rounded bg-lime-500/20 text-lime-200 border border-lime-400/35 text-[10px] font-bold">
                Applied ({review.suggestedLabel})
              </span>
            ) : (
              review.canAdjust &&
              review.suggestedOverride &&
              review.targetWeek !== null && (
                <button
                  type="button"
                  onClick={() =>
                    onSetTargetOverride(
                      review.targetWeek!,
                      ep.day,
                      ep.exerciseId,
                      review.suggestedOverride!
                    )
                  }
                  className="min-h-[30px] px-2.5 rounded-lg bg-sky-400/25 hover:bg-sky-400/35 text-sky-50 font-bold border border-sky-400/45 cursor-pointer"
                >
                  Try {review.suggestedLabel}
                </button>
              )
            )}
            {review.canAdjust && (
              <button
                type="button"
                onClick={() => openOverrideEditor(ep, targetsCurrent ? 'current' : 'next')}
                className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-slate-100 border border-white/12 font-semibold cursor-pointer"
              >
                Adjust target
              </button>
            )}
          </div>
        </div>
        <p className="text-sky-100/95 leading-snug">{review.reason}</p>
        <ul className="space-y-0.5 text-[10px] font-tabular text-slate-200/90">
          {review.sessions.map((s) => (
            <li key={`${s.blockId ?? 'cur'}-${s.week}`}>• {s.summary}</li>
          ))}
        </ul>
      </div>
    );
  };

  const handleTypedSetLogged = (
    ep: ComputedExercisePlan,
    rpe: number | null,
    collapseCard = false
  ) => {
    startRestAfterSet(ep, rpe);
    if (collapseCard && isExerciseComplete(ep)) {
      setFocusedEpKey(null);
      scheduleAutoCollapse(ep.key);
    }
  };

  const handleAddSet = (ep: ComputedExercisePlan) => {
    setManualExpanded({ [ep.key]: true });
    const added = ep.sets.find((row) => !row.planActive);
    if (added) setPendingScrollSetKey(added.key);
    setFocusedEpKey(null);
    onAddSet(ep.week, ep.exerciseId);
  };

  const handleRemoveAddedSet = (ep: ComputedExercisePlan, setNumber: number) => {
    // The tapped button unmounts with its row, so no blur will release the card
    setFocusedEpKey(null);
    setRemovedSets((n) => n + 1);
    onRemoveAddedSet(ep.week, ep.exerciseId, setNumber);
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

  const picker = (
    <WeekDayPicker
      computed={computed}
      week={week}
      day={day}
      breakSlots={breakSlots}
      onSelectWeekDay={onSelectWeekDay}
      onJumpToToday={onJumpToToday}
      onRemoveBreakDay={onRemoveBreakDay}
    />
  );
  if (restDate)
    return (
      <div className="space-y-3">
        {picker}
        <section className="glass-card rounded-2xl p-5 space-y-3">
          <h2 className="text-2xl font-bold">{restDate} · Rest day</h2>
          <p>No workout scheduled today. Select another day to view a session.</p>
          {otherSession && (
            <button className="secondary" onClick={() => begin('resume', otherSession)}>
              Resume {otherSession.trainingFocus}
            </button>
          )}
          <details>
            <summary>Workout options</summary>
            {breakSlots.map((slot) => (
              <button
                key={slot}
                className="secondary"
                onClick={() => onRemoveBreakDay(week, CALENDAR_DAYS[slot])}
              >
                Undo {CALENDAR_DAYS[slot]} break
              </button>
            ))}
            {onTakeVacation && (
              <button className="secondary" onClick={onTakeVacation}>
                Take vacation week
              </button>
            )}
          </details>
        </section>
      </div>
    );
  return (
    <div className="space-y-3">
      {picker}
      {/* Session Hero Card */}
      <div className="glass-card rounded-2xl p-5 border border-white/10 relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-40 h-40 rounded-full bg-cyan-400/10 blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`font-tabular text-xs font-semibold ${isDropped ? 'text-rose-300' : 'text-cyan-300'}`}
              >
                {isDropped ? 'Dropped' : activeSession.dateLabel}
              </span>
              {!isDropped && activeSession.calendarDay !== activeSession.day && (
                <span className="text-[11px] text-amber-200/90">
                  Moved from {activeSession.day}
                </span>
              )}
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
                <strong className="font-tabular text-slate-100">{activeSession.planMin} min</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isDropped && activeSession.status !== 'Done' && activeSession.status !== 'Skipped' ? (
              <>
                <button className="primary" onClick={() => begin()}>
                  {activeSession.status || totalSetsDone || cardioComplete
                    ? 'Resume Workout'
                    : 'Start Workout'}
                </button>
                {!!dayExercises.length && (
                  <button className="secondary" onClick={() => begin('cardio')}>
                    Cardio first
                  </button>
                )}
                <button className="secondary" onClick={() => setRecapOpen(true)}>
                  Finish
                </button>
              </>
            ) : activeSession.status === 'Done' ? (
              <button className="secondary text-lime-300" onClick={() => setRecapOpen(true)}>
                Completed · View Recap
              </button>
            ) : (
              <strong>{isDropped ? 'Dropped' : 'Skipped'}</strong>
            )}
          </div>
        </div>
        <details className="mt-2 text-sm">
          <summary>Workout options</summary>
          <div className="flex flex-wrap gap-2">
            {onTakeVacation ? (
              <div>
                <button className="secondary" onClick={onTakeVacation}>
                  Take vacation week
                </button>
                <p className="text-xs text-amber-200">
                  This week and later workouts move back two weeks, including any completed
                  sessions.
                </p>
              </div>
            ) : (
              <p className="text-xs text-slate-300">
                Vacation is available for eligible training weeks that have not ended.
              </p>
            )}
            {breakSlots.map((slot) => {
              const name = CALENDAR_DAYS[slot];
              return (
                <button
                  key={slot}
                  className="secondary"
                  onClick={() => onRemoveBreakDay(week, name)}
                >
                  Undo {name} break
                </button>
              );
            })}

            <select
              aria-label="Session status"
              value={activeSession.status}
              onChange={(e) =>
                e.target.value === 'Done'
                  ? setRecapOpen(true)
                  : onUpdateSession(activeSession.key, {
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

            {onMarkBreakDay && (
              <button
                type="button"
                onClick={onMarkBreakDay}
                title={
                  lostToNextBreak
                    ? `Take ${activeSession.calendarDay} off. The week is full, so "${lostToNextBreak.trainingFocus}" is dropped.`
                    : `Take ${activeSession.calendarDay} off and move the rest of the week back a day`
                }
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 border border-amber-400/30 cursor-pointer min-h-[44px]"
              >
                <Coffee className="w-4 h-4" />
                Break Day
              </button>
            )}
          </div>
          {!onMarkBreakDay && !isDropped && activeSession.status !== 'Done' && (
            <p className="mt-3 text-[11px] text-slate-400 relative">
              Break Day is off because a later workout this week is already done.
            </p>
          )}
          {onMarkBreakDay && lostToNextBreak && (
            <p className="mt-3 text-[11px] text-amber-200/90 relative">
              The weekend is full: another break day drops “{lostToNextBreak.trainingFocus}”.
            </p>
          )}
        </details>
      </div>

      {!inWorkout && otherSession && (
        <button
          className="secondary w-full text-cyan-200"
          onClick={() => begin('resume', otherSession)}
        >
          Resume unfinished workout · {otherSession.dateLabel} · {otherSession.trainingFocus}
        </button>
      )}

      {isDropped && (
        <div className="rounded-2xl p-4 bg-rose-500/10 border border-rose-400/30 flex items-start gap-3">
          <Coffee className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
          <p className="text-xs text-slate-200 leading-relaxed">
            <strong className="text-rose-200">Dropped this week.</strong> Break days pushed this
            workout past Sunday. Next week is unchanged. Remove a break day above to bring it back.
          </p>
        </div>
      )}

      {/* Offline Recovery Context & High-Fatigue Review */}
      {!isDropped &&
        activeSession.recovery.dayIndex !== null &&
        (() => {
          const rec = activeSession.recovery;
          const formatRecency = (daysAgo: number | null, isStale: boolean) => {
            if (daysAgo === null) return '';
            if (daysAgo === 0) return 'Today';
            if (daysAgo === 1) return 'Yesterday';
            return isStale ? `${daysAgo}d ago · Stale` : `${daysAgo}d ago`;
          };
          const formatDelta = (m: RecoveryMetricSnapshot) => {
            if (m.delta === null || !Number.isFinite(m.delta)) return null;
            const rounded =
              m.key === 'vo2' || Math.abs(m.delta) < 10
                ? m.delta.toFixed(1)
                : String(Math.round(m.delta));
            const sign = m.delta > 0 ? '+' : '';
            return `${sign}${rounded}${m.key === 'vo2' ? '' : m.unit}`;
          };
          const metrics: RecoveryMetricSnapshot[] = [rec.vo2, rec.rhr, rec.hrv, rec.sleep];
          const showHighFatiguePrompt =
            rec.isHighFatigue && !dismissedFatigueSessions[activeSession.key];
          const unappliedOptions = rec.suggestedAdjustments.filter((o) => !o.isAlreadyApplied);

          return (
            <details
              open={showHighFatiguePrompt || undefined}
              className="glass-card rounded-2xl px-4 space-y-3"
            >
              <summary>
                Recovery {showHighFatiguePrompt ? '· High fatigue' : '· Daily check-in'}
              </summary>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                  <HeartPulse className="w-4 h-4 text-cyan-300" />
                  <span>Recovery Context</span>
                  <span className="text-[10px] font-medium normal-case tracking-normal text-slate-400">
                    (offline · Garmin Daily)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-slate-400 mr-0.5">Fatigue:</span>
                  {[1, 2, 3, 4, 5].map((level) => {
                    const active = rec.todayFatigue === level;
                    const isHigh = level >= 4;
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-label={`Set today fatigue ${level} out of 5`}
                        aria-pressed={active}
                        onClick={() =>
                          onUpdateGarmin(rec.dayIndex!, { fatigue: active ? null : level })
                        }
                        className={`w-8 h-8 rounded-lg font-tabular text-xs font-bold border transition-colors cursor-pointer ${
                          active
                            ? isHigh
                              ? 'bg-amber-400 text-slate-950 border-amber-300'
                              : 'bg-cyan-400 text-slate-950 border-cyan-300'
                            : 'bg-white/5 hover:bg-white/10 text-slate-300 border-white/10'
                        }`}
                      >
                        {level}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {metrics.map((m) => {
                  const deltaText = formatDelta(m);
                  const isVo2 = m.key === 'vo2';
                  const oneDecimal = m.key === 'sleep' || isVo2;
                  return (
                    <div
                      key={m.key}
                      className={`rounded-xl px-2.5 py-2 border text-[11px] min-w-0 ${
                        m.value === null
                          ? 'bg-white/[0.02] border-white/6 text-slate-500'
                          : m.isStale
                            ? 'bg-amber-500/[0.05] border-amber-400/25 text-slate-200'
                            : isVo2
                              ? 'bg-lime-500/[0.07] border-lime-400/30 text-lime-50'
                              : 'bg-white/[0.04] border-white/10 text-slate-100'
                      }`}
                    >
                      <div
                        className={`text-[10px] uppercase tracking-wider font-semibold ${isVo2 ? 'text-lime-300' : 'text-slate-400'}`}
                      >
                        {m.label}
                      </div>
                      {m.value === null ? (
                        <div className="mt-0.5 space-y-0.5">
                          <div className="text-[11px] text-slate-500">Unavailable</div>
                          {m.baseline !== null && (
                            <div className="font-tabular text-[10px] text-slate-500 truncate">
                              Base {oneDecimal ? m.baseline.toFixed(1) : Math.round(m.baseline)}
                              {isVo2 ? '' : m.unit}
                            </div>
                          )}
                        </div>
                      ) : (
                        <>
                          <div className="font-tabular font-bold text-sm leading-tight mt-0.5">
                            {oneDecimal ? m.value.toFixed(1) : Math.round(m.value)}
                            <span className="text-[10px] font-normal text-slate-400 ml-0.5">
                              {isVo2 ? '' : m.unit}
                            </span>
                          </div>
                          <div className="font-tabular text-[10px] text-slate-400 truncate mt-0.5">
                            {m.baseline !== null
                              ? `${isVo2 ? 'Base' : 'Avg'} ${oneDecimal ? m.baseline.toFixed(1) : Math.round(m.baseline)}${isVo2 ? '' : m.unit}${deltaText ? ` (${deltaText})` : ''}`
                              : 'No baseline yet'}
                          </div>
                          <div
                            className={`text-[10px] truncate ${
                              m.isStale ? 'text-amber-300' : 'text-slate-500'
                            }`}
                          >
                            {m.dateLabel ? `${m.dateLabel} · ` : ''}
                            {formatRecency(m.daysAgo, m.isStale)}
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>

              {rec.todayFatigue === null && rec.latestFatigue && (
                <p className="text-[10px] text-slate-400">
                  No fatigue logged for today · Last logged: {rec.latestFatigue.value}/5 (
                  {rec.latestFatigue.dateLabel} ·{' '}
                  {formatRecency(rec.latestFatigue.daysAgo, rec.latestFatigue.isStale)}).
                </p>
              )}

              {showHighFatiguePrompt && (
                <div className="rounded-xl p-3 bg-amber-500/12 border border-amber-400/35 space-y-2 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-bold text-amber-200">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      High fatigue logged today ({rec.todayFatigue}/5)
                    </div>
                    <div className="flex items-center gap-1.5">
                      {unappliedOptions.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            for (const opt of unappliedOptions) {
                              onSetTargetOverride(week, day, opt.exerciseId, opt.suggestedOverride);
                            }
                          }}
                          className="min-h-[30px] px-2.5 rounded-lg bg-amber-400 text-slate-950 font-bold cursor-pointer"
                        >
                          Apply all lighter
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setDismissedFatigueSessions((prev) => ({
                            ...prev,
                            [activeSession.key]: true,
                          }))
                        }
                        className="min-h-[30px] px-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-slate-200 font-semibold border border-white/10 cursor-pointer"
                      >
                        Keep planned
                      </button>
                    </div>
                  </div>
                  <p className="text-slate-200 leading-snug">
                    Prescriptions stay unchanged unless you choose a lighter target below.
                  </p>
                  {rec.suggestedAdjustments.length > 0 ? (
                    <div className="space-y-1.5">
                      {rec.suggestedAdjustments.map((opt) => (
                        <div
                          key={opt.exerciseId}
                          className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#090D16]/70 border border-white/8"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-white">{opt.exerciseName}</span>
                            <span className="ml-1.5 font-tabular text-slate-400">
                              {opt.currentLabel} →{' '}
                              <strong className="text-amber-200">{opt.suggestedLabel}</strong>
                            </span>
                          </div>
                          {opt.isAlreadyApplied ? (
                            <button
                              type="button"
                              onClick={() => onClearTargetOverride(week, day, opt.exerciseId)}
                              className="min-h-[28px] px-2 rounded-md bg-lime-500/20 text-lime-200 border border-lime-400/35 text-[10px] font-bold cursor-pointer"
                            >
                              Applied · Reset
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                onSetTargetOverride(
                                  week,
                                  day,
                                  opt.exerciseId,
                                  opt.suggestedOverride
                                )
                              }
                              className="min-h-[28px] px-2 rounded-md bg-amber-400/25 hover:bg-amber-400/35 text-amber-50 border border-amber-400/45 text-[10px] font-bold cursor-pointer"
                            >
                              Apply {opt.suggestedLabel}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[10px] text-slate-300">
                      No unstarted regular exercises left to adjust in this session.
                    </p>
                  )}
                </div>
              )}
            </details>
          );
        })()}

      {/* Warm-up Week Banner */}
      {isWarmupWeek && (
        <div className="rounded-2xl p-4 bg-gradient-to-r from-teal-500/15 via-cyan-500/10 to-transparent border border-teal-400/35 flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-teal-300 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs font-bold uppercase tracking-wider text-teal-200">
              {isReturnWeek ? 'Return Warm-Up Week' : 'Week 0 · Warm-Up Week Primer'}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              2 light sets at ~
              {Math.round(
                (computed.exercisePlans[0]?.planTopLb && computed.exercisePlans[0]?.baseTopLb
                  ? computed.exercisePlans[0].planTopLb / computed.exercisePlans[0].baseTopLb
                  : 0.7) * 100
              )}
              % working load (target <strong>RPE 5–6</strong>).{' '}
              {isReturnWeek
                ? 'Ease back in after your vacation with light sets and easy cardio'
                : 'Groove technique, rehearse treadmill pace, and calibrate HR zones'}{' '}
              —{' '}
              <strong>
                does not alter Week {isReturnWeek ? trainingWeek : 1}{' '}
                {isReturnWeek ? 'working' : 'starting'} weights
              </strong>
              .
            </p>
            {isReturnWeek && (
              <button
                type="button"
                onClick={() => onRemoveVacation(trainingWeek)}
                className="mt-1.5 inline-flex items-center gap-1.5 min-h-[32px] text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Undo the vacation before Week {trainingWeek}
              </button>
            )}
          </div>
        </div>
      )}

      {inWorkout && (
        <div className="workout-strip">
          <div className="flex items-center gap-2 flex-wrap text-sm">
            <Elapsed session={activeSession} />
            <span className="mr-auto">
              {totalSetsDone}/{totalSetsPlanned} sets
            </span>
            <button
              onClick={() => {
                setWorkingSessionKey(null);
                window.scrollTo(0, 0);
              }}
            >
              Leave
            </button>
            <button className="primary" onClick={() => setRecapOpen(true)}>
              Finish
            </button>
          </div>
          {current && (
            <div className="flex gap-2 items-center">
              <label className="relative flex-1 min-w-0 flex items-center justify-between gap-1 control-input px-2">
                <span className="text-sm font-semibold break-words min-w-0">
                  {current.exerciseName}
                </span>
                <ChevronDown className="shrink-0 size-4" />
                <select
                  className="absolute inset-0 w-full h-full opacity-0"
                  aria-label="Jump to exercise"
                  value={current.key}
                  onChange={(e) => jump(dayExercises.find((ep) => ep.key === e.target.value)!)}
                >
                  {dayExercises.map((ep) => (
                    <option key={ep.key} value={ep.key}>
                      {ep.exerciseName} · {ep.completedSets}/{ep.totalSets}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="text-xs text-cyan-200"
                aria-pressed={focusMode}
                onClick={onToggleFocus}
              >
                Focus Mode {focusMode ? 'on' : 'off'}
              </button>
            </div>
          )}
          {timerExercise && renderRestTimer(timerExercise)}
        </div>
      )}
      {/* Cardio & Heart Rate Zone Card (Collapsible once logged) */}
      <div
        id="cardio"
        className={`rounded-2xl bg-gradient-to-br border ${
          !isCardioExpanded && cardioComplete
            ? 'border-lime-400/35 from-lime-500/10 via-transparent to-transparent'
            : hrZoneColor
        } bg-[#0D1320] overflow-hidden transition-all`}
      >
        {!isCardioExpanded ? (
          <button
            type="button"
            onClick={() => setCardioSessionKey(activeSession.key)}
            className="w-full px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-3 min-w-0">
              {cardioComplete ? (
                <CheckCircle2 className="w-5 h-5 text-lime-400 shrink-0" />
              ) : (
                <HeartPulse className="shrink-0" />
              )}
              <div className="min-w-0">
                <div className="font-display font-bold text-sm text-white truncate">
                  {activeSession.actualMode || activeSession.plannedCardio}
                </div>
                <div className="font-tabular text-[11px] text-slate-300 flex flex-wrap items-center gap-2">
                  <span>{activeSession.actualMin ?? activeSession.planMin} min</span>
                  {activeSession.avgHr !== null && <span>· Avg {activeSession.avgHr} bpm</span>}
                  {activeSession.hardMin !== null && <span>· {activeSession.hardMin}m hard</span>}
                  <span>{cardioComplete ? 'Cardio logged' : 'Log cardio'}</span>
                </div>
              </div>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        ) : (
          <div className="p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <HeartPulse className="w-4 h-4" />
                  <span className="text-[11px] font-bold uppercase tracking-wider">
                    Cardio Target · {activeSession.intensity}
                  </span>
                  {isIntervalDay && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/35 text-[10px] font-bold uppercase tracking-wider">
                      VO2 Max Focus
                    </span>
                  )}
                  {isThresholdDay && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[10px] font-bold uppercase tracking-wider">
                      VO2 / Threshold Builder
                    </span>
                  )}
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
                {(isIntervalDay || isThresholdDay || isWarmupPrimerDay) && (
                  <button
                    type="button"
                    onClick={onLaunchIntervalTimer}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs cursor-pointer min-h-[44px] ${
                      isWarmupPrimerDay
                        ? 'bg-teal-400 text-slate-950 shadow-[0_0_20px_rgba(45,212,191,0.3)] hover:bg-teal-300'
                        : isThresholdDay
                          ? 'bg-amber-400 text-slate-950 shadow-[0_0_20px_rgba(251,191,36,0.3)] hover:bg-amber-300'
                          : 'bg-rose-500 text-white shadow-[0_0_20px_rgba(244,63,94,0.35)] hover:bg-rose-400'
                    }`}
                  >
                    <Play className="w-3.5 h-3.5" />
                    {isWarmupPrimerDay
                      ? 'Launch Warm-up Timer'
                      : isThresholdDay
                        ? 'Launch Threshold Timer'
                        : 'Launch Interval Timer'}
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
                {
                  <button
                    type="button"
                    onClick={() => setCardioSessionKey(null)}
                    aria-label="Collapse cardio tile"
                    title="Collapse cardio"
                    className="p-2.5 rounded-xl bg-white/8 hover:bg-white/15 text-slate-300 border border-white/10 cursor-pointer"
                  >
                    <ChevronUp className="w-4 h-4" />
                  </button>
                }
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
                  placeholder={isIntervalDay ? '8' : isThresholdDay ? '16' : '—'}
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
                  placeholder="Mode"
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
              onChange={(e) => onUpdateSession(activeSession.key, { notes: e.target.value })}
              className="mt-2.5 w-full h-10 px-3 rounded-xl bg-[#070B14]/70 border border-white/10 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex items-center gap-2">
          <h3 className="font-display text-base font-bold text-white">
            {dayExercises.length
              ? 'Strength · ' + dayExercises.length + ' exercises'
              : 'Cardio only'}
          </h3>
          {completedExercisesCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-tabular font-bold bg-lime-500/15 text-lime-300 border border-lime-400/30">
              {completedExercisesCount}/{dayExercises.length} done
            </span>
          )}
        </div>
      </div>

      {/* Exercise Cards */}
      <div className="space-y-3.5">
        {dayExercises.map((ep) => {
          const isBw = ep.loadMode === 'Bodyweight';
          const isComplete = isExerciseComplete(ep);
          const activeSet = ep.sets.find((s) => s.planActive && !s.isLogged);
          const canAddSet = ep.totalSets < MAX_SETS_PER_EXERCISE;
          const noteOpen = Boolean(expandedNotes[ep.key]) || ep.notes.length > 0;
          if (inWorkout && focusMode && ep !== current) return null;
          const isExpanded =
            ep === current ||
            (!inWorkout && (focusedEpKey === ep.key || !!pendingCollapse[ep.key]));
          if (!isExpanded && !isComplete)
            return (
              <button
                key={ep.key}
                className="glass-card w-full text-left rounded-xl p-4 flex justify-between gap-2"
                onClick={() => jump(ep)}
              >
                <strong>
                  {ep.exerciseName}
                  {(!ep.isAvailableAtGym || ep.noRackNote) && ' · Check equipment'}
                </strong>
                <span>
                  {ep.completedSets}/{ep.totalSets}
                </span>
              </button>
            );

          if (!isExpanded) {
            return (
              <div
                key={ep.key}
                className="glass-card rounded-2xl border border-lime-400/30 bg-lime-500/[0.04] overflow-hidden transition-all"
              >
                <div className="flex items-stretch">
                  <button
                    type="button"
                    onClick={() => jump(ep)}
                    className="flex-1 min-w-0 pl-4 pr-2 py-3.5 min-h-[60px] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <CheckCircle2 className="w-5 h-5 text-lime-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="font-display font-bold text-sm text-white flex flex-wrap items-center gap-1.5">
                          <span>{ep.exerciseName}</span>
                          {ep.effortEfficiencyProgress && (
                            <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-teal-500/20 text-teal-200 border border-teal-400/35">
                              Easier (-{ep.effortEfficiencyProgress.rpeDrop} RPE)
                            </span>
                          )}
                          {ep.records.map((r) => (
                            <span
                              key={r.kind}
                              className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/35"
                            >
                              <Trophy className="w-2.5 h-2.5" />
                              {r.kind === 'e1rm' ? 'e1RM PR' : `${r.kind} PR`}
                            </span>
                          ))}
                          {ep.isTargetOverridden && (
                            <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35">
                              Custom target
                            </span>
                          )}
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
                            {ep.completedSets}/{ep.totalSets} sets
                          </span>
                          {ep.finalReps !== null && (
                            <span>
                              ·{' '}
                              {isBw
                                ? `BW × ${ep.finalReps}`
                                : `${fmtLb(ep.finalLb)} lb × ${ep.finalReps}`}
                              {ep.finalRpe !== null && (
                                <span
                                  className={
                                    ep.finalRpeSource === 'estimated' ? ' text-amber-300' : ''
                                  }
                                >
                                  {ep.finalRpeSource === 'estimated'
                                    ? ` @ Est. RPE ${ep.finalRpe}`
                                    : ` @ RPE ${ep.finalRpe}`}
                                </span>
                              )}
                            </span>
                          )}
                          {ep.previousComparable && (
                            <span className="text-slate-400">
                              · Last {ep.previousComparable.dateLabel}:{' '}
                              {isBw
                                ? `BW × ${ep.previousComparable.finalReps}`
                                : `${fmtLb(ep.previousComparable.finalLb)}×${ep.previousComparable.finalReps}`}
                            </span>
                          )}
                          {ep.tracksE1rm && ep.bestE1rmLb !== null ? (
                            <span className="text-lime-200">· e1RM {fmtNum(ep.bestE1rmLb, 1)}</span>
                          ) : (
                            ep.volumeLbReps !== null &&
                            ep.volumeLbReps > 0 && (
                              <span className="text-slate-400">
                                · Vol {Math.round(ep.volumeLbReps).toLocaleString()}
                              </span>
                            )
                          )}
                        </div>
                        {ep.noRackWarning && (
                          <div className="flex items-start gap-1.5 mt-1 text-[11px] text-amber-200">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-px" />
                            <span>{ep.noRackWarning}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    </div>
                  </button>
                  {canAddSet && (
                    <button
                      type="button"
                      onClick={() => handleAddSet(ep)}
                      aria-label={`Add set to ${ep.exerciseName}`}
                      title="Add set"
                      className="w-11 shrink-0 flex items-center justify-center border-l border-white/8 text-slate-300 hover:text-cyan-200 hover:bg-white/5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {ep.isTargetOverridden && (
                  <div className="px-4 py-1.5 border-t border-amber-400/20 bg-amber-500/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-tabular text-amber-100">
                      Custom target ·{' '}
                      <span className="text-slate-300">
                        Calc:{' '}
                        {formatTargetLabel(
                          ep.loadMode,
                          ep.calculatedBaseTopLb,
                          ep.calculatedTargetFinalReps
                        )}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onClearTargetOverride(ep.week, ep.day, ep.exerciseId)}
                      className="min-h-[28px] px-2 rounded-md bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 border border-amber-400/35 text-[10px] font-bold cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                )}
                {shouldShowNextTarget(ep) && ep.nextRegularTarget && (
                  <div className="px-4 py-2 border-t border-white/6 bg-white/[0.015] space-y-1 text-[11px] leading-snug">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-tabular text-cyan-200">
                        Next
                        {ep.nextRegularTarget.weekLabel
                          ? ` (${ep.nextRegularTarget.weekLabel})`
                          : ''}
                        : <strong>{ep.nextRegularTarget.label}</strong>
                        {ep.nextRegularTarget.isOverridden && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[9px] font-bold uppercase tracking-wider">
                            Custom
                          </span>
                        )}
                        {ep.nextRegularTarget.isOverridden && (
                          <span className="ml-1.5 text-[10px] text-slate-400">
                            Calc: {ep.nextRegularTarget.calculatedLabel}
                          </span>
                        )}
                        {ep.nextRegularTarget.interveningPrescriptionLabel && (
                          <span className="text-amber-200/90">
                            {' '}
                            · Before then: {ep.nextRegularTarget.interveningPrescriptionLabel}
                          </span>
                        )}
                      </div>
                      {renderNextTargetActions(ep, false)}
                    </div>
                    {ep.decisionReason && <p className="text-slate-300/90">{ep.decisionReason}</p>}
                    {renderNextTargetOverrideEditor(ep)}
                  </div>
                )}
                {renderRpeConfirmBanner(ep, 'mx-3 mb-3')}
                {renderRepeatedDifficultyBanner(ep, 'mx-3 mb-3')}
                {renderPlateauBanner(ep, 'mx-3 mb-3')}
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
                      <span className="font-tabular text-[10px] text-cyan-200 font-semibold">
                        Target: {ep.plannedTargetLabel}
                      </span>
                      {ep.isTargetOverridden && (
                        <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/18 text-amber-100 border border-amber-400/35">
                          <span>
                            Custom target · Calc:{' '}
                            {formatTargetLabel(
                              ep.loadMode,
                              ep.calculatedBaseTopLb,
                              ep.calculatedTargetFinalReps
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => onClearTargetOverride(ep.week, ep.day, ep.exerciseId)}
                            className="underline decoration-amber-300/70 hover:text-white cursor-pointer"
                          >
                            Reset
                          </button>
                        </span>
                      )}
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
                      {ep.category === 'Main' &&
                        ep.goalWeightLb !== null &&
                        (ep.inMaintenanceMode ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-400/35">
                            <ShieldCheck className="w-3 h-3" />
                            Maintaining ✓ · {ep.maintenanceRepRangeLabel}
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-200 border border-sky-400/25">
                            Goal: {ep.maintenanceRepRangeLabel}
                          </span>
                        ))}
                    </div>
                    <h4 className="font-display font-bold text-white text-lg leading-snug break-words">
                      {ep.exerciseName}
                    </h4>
                    {ep.effortEfficiencyProgress && (
                      <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-teal-500/18 text-teal-100 border border-teal-400/35 text-[10px] font-semibold font-tabular">
                        {ep.effortEfficiencyProgress.label}
                      </div>
                    )}
                    {ep.records.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {ep.records.map((r) => (
                          <span
                            key={r.kind}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-100 border border-violet-400/35 text-[10px] font-bold font-tabular"
                          >
                            <Trophy className="w-3 h-3" />
                            {r.label}
                          </span>
                        ))}
                      </div>
                    )}
                    {ep.increaseThresholdLabel && (
                      <div className="mt-1 text-[11px] text-slate-300 leading-snug">
                        <span className="text-slate-400">Progress:</span>{' '}
                        <span className="font-tabular">{ep.increaseThresholdLabel}</span>
                      </div>
                    )}
                    <div className="mt-1 text-[11px] font-tabular leading-snug">
                      {ep.previousComparable ? (
                        <span className="text-slate-300">
                          Last (
                          {ep.previousComparable.blockName
                            ? `${ep.previousComparable.blockName} · `
                            : ''}
                          {ep.previousComparable.dateLabel} ·{' '}
                          {weekLabel(ep.previousComparable.week)}
                          ):{' '}
                          <strong className="text-slate-100">
                            {isBw
                              ? `BW × ${ep.previousComparable.finalReps}`
                              : `${fmtLb(ep.previousComparable.finalLb)} lb × ${ep.previousComparable.finalReps}`}
                          </strong>{' '}
                          @ RPE {ep.previousComparable.finalRpe}
                          {ep.previousComparable.finalRpeSource === 'estimated' && (
                            <span className="text-amber-300"> (est.)</span>
                          )}
                        </span>
                      ) : ep.isSessionSwap ? (
                        <span className="text-violet-200/90">
                          One-day swap — does not change planned progression history
                        </span>
                      ) : (
                        <span className="text-slate-400">
                          First session — baseline will be recorded once planned sets are logged
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-1.5">
                      <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                      {isComplete && (
                        <button
                          type="button"
                          onClick={() => clearManualExpand(ep.key)}
                          aria-label={`Collapse ${ep.exerciseName}`}
                          title="Collapse completed exercise"
                          className="p-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10 cursor-pointer"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <span className="font-tabular text-xs font-semibold text-slate-300">
                      {ep.completedSets}/{ep.totalSets} sets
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
                    {/* On a one-day no-rack swap, "next" is the planned lift's weight, not this one's */}
                    {shouldShowNextTarget(ep) && ep.nextRegularTarget && (
                      <span className="text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>
                          Next
                          {ep.nextRegularTarget.weekLabel
                            ? ` (${ep.nextRegularTarget.weekLabel})`
                            : ''}
                          : <strong className="text-cyan-300">{ep.nextRegularTarget.label}</strong>
                        </span>
                        {ep.nextRegularTarget.isOverridden && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/35 text-[9px] font-bold uppercase">
                            Custom
                          </span>
                        )}
                        {ep.nextRegularTarget.isOverridden && (
                          <span className="text-[10px] text-slate-400">
                            Calc: {ep.nextRegularTarget.calculatedLabel}
                          </span>
                        )}
                        {renderNextTargetActions(ep, true)}
                      </span>
                    )}
                    {ep.tracksE1rm && ep.bestE1rmLb !== null && (
                      <span className="px-2 py-0.5 rounded-md bg-lime-500/15 text-lime-300 border border-lime-400/25 font-semibold">
                        e1RM {fmtNum(ep.bestE1rmLb, 1)} lb
                      </span>
                    )}
                    {ep.volumeLbReps !== null && ep.volumeLbReps > 0 && (
                      <span className="text-slate-400">
                        Vol{' '}
                        <strong className="text-slate-200">
                          {Math.round(ep.volumeLbReps).toLocaleString()}
                        </strong>
                      </span>
                    )}
                  </div>

                  <details className="w-full">
                    <summary className="text-cyan-200">Exercise options</summary>
                    <div className="flex flex-wrap items-center gap-2">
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
                    <label className="flex flex-wrap gap-2 items-center text-sm mt-2">
                      Rest duration
                      <select
                        className="control-input"
                        value={exerciseConfigs[ep.exerciseId]?.restSecOverride ?? ''}
                        onChange={(e) =>
                          onUpdateRestOverride(ep.exerciseId, Number(e.target.value) || null)
                        }
                      >
                        <option value="">Smart rest</option>
                        {Array.from(
                          new Set([
                            45,
                            60,
                            90,
                            120,
                            180,
                            210,
                            exerciseConfigs[ep.exerciseId]?.restSecOverride,
                          ])
                        )
                          .filter(Boolean)
                          .map((sec) => (
                            <option key={sec} value={sec}>
                              {sec} seconds
                            </option>
                          ))}
                      </select>
                    </label>
                  </details>
                </div>

                {ep.decisionReason && ep.action && (
                  <div className="text-[11px] leading-snug text-slate-300 space-y-0.5">
                    <p>{ep.decisionReason}</p>
                    {shouldShowNextTarget(ep) &&
                      ep.nextRegularTarget?.interveningPrescriptionLabel && (
                        <p className="font-tabular text-amber-200/90">
                          Before {ep.nextRegularTarget.weekLabel ?? 'next regular session'}:{' '}
                          {ep.nextRegularTarget.interveningPrescriptionLabel}
                        </p>
                      )}
                  </div>
                )}

                {editingOverrideKey === ep.key &&
                  (editingOverrideScope === 'current' || shouldShowNextTarget(ep)) &&
                  renderNextTargetOverrideEditor(ep)}

                {ep.liveFeedback.isProvisional && (
                  <div className="mt-1 px-3 py-2 rounded-xl bg-cyan-500/10 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="px-1.5 py-0.5 rounded bg-cyan-400/20 text-cyan-100 border border-cyan-400/35 text-[9px] font-bold uppercase tracking-wider">
                        Provisional
                      </span>
                      <span className="text-slate-200 font-tabular">
                        {ep.liveFeedback.remainingPlannedSets}{' '}
                        {ep.liveFeedback.remainingPlannedSets === 1 ? 'set' : 'sets'} left
                        {ep.liveFeedback.nextSetLabel
                          ? ` · Next ${ep.liveFeedback.nextSetLabel}`
                          : ''}
                      </span>
                    </div>
                    {ep.liveFeedback.latestDeltaLabel && (
                      <span className="font-tabular text-cyan-200 font-semibold">
                        Last: {ep.liveFeedback.latestDeltaLabel}
                      </span>
                    )}
                  </div>
                )}

                {!inWorkout && ep === current && renderRestTimer(timerExercise ?? ep)}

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

                {renderRpeConfirmBanner(ep, 'mt-1')}
                {renderRepeatedDifficultyBanner(ep, 'mt-1')}
                {renderPlateauBanner(ep, 'mt-1')}

                {ep.noRackNote && (
                  <div className="mt-1 px-3 py-2 rounded-xl bg-cyan-500/8 border border-cyan-400/25 flex items-start gap-1.5 text-[11px] text-cyan-100">
                    <ShieldAlert className="w-3.5 h-3.5 text-cyan-300 shrink-0 mt-px" />
                    <span>{ep.noRackNote}</span>
                  </div>
                )}

                {ep.noRackWarning && (
                  <div
                    role="status"
                    className="mt-1 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-400/35 flex items-start gap-1.5 text-[11px] text-amber-100"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-px" />
                    <span>{ep.noRackWarning}</span>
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

              {activeSet && (
                <div className="px-4 py-3 bg-cyan-400/10 text-sm">
                  Current set {activeSet.setNumber} · {ep.loadMode}
                  <strong className="block text-2xl text-cyan-100">
                    {formatTargetLabel(ep.loadMode, activeSet.planLb, activeSet.planReps ?? 0)}
                  </strong>
                  <div>
                    Final goal · {formatTargetLabel(ep.loadMode, ep.planTopLb, ep.targetFinalReps)}
                  </div>
                  <div className="text-slate-300">
                    Previous ·{' '}
                    {activeSet.previousSet
                      ? formatTargetLabel(
                          ep.loadMode,
                          activeSet.previousSet.actualLb,
                          activeSet.previousSet.actualReps
                        )
                      : 'No comparable set'}
                  </div>
                </div>
              )}
              {/* Set Rows */}
              <div className="divide-y divide-white/5">
                {ep.sets
                  .filter((sl) => sl.planActive)
                  .map((sl) => (
                    <SetRow
                      key={sl.isAdded ? `${sl.key}-${removedSets}` : sl.key}
                      rowId={`set-row-${sl.key}`}
                      isNextSet={activeSet === sl}
                      exerciseName={ep.exerciseName}
                      set={sl}
                      onUpdate={(patch) => {
                        setManualExpanded({ [ep.key]: true });
                        setWorkingSessionKey(activeSession.key);
                        onUpdateSet(sl.key, patch);
                      }}
                      onLogSet={(rpe, confirmRpe) => handleQuickLogSet(ep, sl, rpe, confirmRpe)}
                      onTypedSetLogged={(collapseCard) =>
                        handleTypedSetLogged(ep, sl.rpe, collapseCard)
                      }
                      onConfirmRpe={() => handleConfirmSetRpe(sl)}
                      onRemove={
                        sl.isAdded ? () => handleRemoveAddedSet(ep, sl.setNumber) : undefined
                      }
                    />
                  ))}
                <div className="p-2">
                  {canAddSet ? (
                    <button
                      type="button"
                      onClick={() => handleAddSet(ep)}
                      aria-label={`Add set to ${ep.exerciseName}`}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/15 hover:border-cyan-400/40 text-xs font-semibold text-slate-300 hover:text-cyan-200 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Add set
                    </button>
                  ) : (
                    <p className="py-2 text-center text-[11px] text-slate-400">
                      {MAX_SETS_PER_EXERCISE} sets is the most for one exercise.
                    </p>
                  )}
                </div>
              </div>

              {/* Exercise Note Footer */}
              <div className="px-4 py-2.5 bg-white/[0.02] border-t border-white/5">
                <button
                  type="button"
                  onClick={() => setExpandedNotes((prev) => ({ ...prev, [ep.key]: !noteOpen }))}
                  className="flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {noteOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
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

      <div id="block-review" tabIndex={-1} />
      {activeSession.phase === 'Reassess' && (
        <ReassessReviewPanel
          reassess={computed.reassess}
          currentBlockName={currentBlockName}
          onOpenNextBlockDraft={onOpenNextBlockDraft}
          newerBlockName={newerBlockName}
          onJumpToNewerBlock={onJumpToNewerBlock}
        />
      )}

      <SessionRecapModal
        open={recapOpen}
        session={activeSession}
        onClose={() => setRecapOpen(false)}
        next={nextSession(computed.sessions, activeSession)}
        onReview={() => {
          setRecapOpen(false);
          onSelectWeekDay(12, 'Friday');
          requestAnimationFrame(() =>
            document.getElementById('block-review')?.scrollIntoView({ block: 'center' })
          );
        }}
        onConfirm={() => {
          onUpdateSession(activeSession.key, { status: 'Done' });
          triggerHaptic('milestone', !!haptics);
          if (dayExercises.some((ep) => ep.key === rest.ownerKey)) restControls.reset();
        }}
        onResumeIncomplete={() => {
          setRecapOpen(false);
          begin('first');
        }}
      />
    </div>
  );
}
