import { triggerHaptic } from '../hooks/feedback';
import { elapsedSeconds, nextSession } from '../engine/workout';
import { formatMmSs } from '../hooks/useTimers';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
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
import { useEffect, useState } from 'react';
import { TREADMILL_TEST_WEEKS } from '../data/templateData';
import { findLastLoggedTopLoadForVariation, isVariationAvailableAtGym, type ApplySwapParams } from '../engine/swaps';
import { exerciseOptions, extraSlotId, getVariationMuscleGroup, getVariationsForSlot } from '../data/exerciseVariations';
import { exercisePlanKey, setLogKey, MAX_SETS_PER_EXERCISE, formatTargetLabel } from '../engine/calculations';
import { getSmartRestSeconds, resolveRestSeconds } from '../engine/restTimer';
import { WEEKEND_BUFFER_DAYS, describeWeek, weekLabel } from '../engine/schedule';
import { validateTargetOverride } from '../engine/targetOverrides';
import type {
  IntervalProtocol,
  CalendarDay,
  ComputedExercisePlan,
  ComputedSession,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseConfigOverride,
  GarminDailyInput,
  GlobalAssumptions,
  GymLocation,
  HrZoneType,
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
import { workoutArtwork } from '../components/workoutArtwork';
import { WeekDayPicker, WorkoutHeadline } from '../components/WeekDayPicker';
import { ActionBadge, PhaseBadge, fmtLb, fmtNum, parseNullableNumber } from '../components/ui';

// Keep recovery options gentle and reserve sustained efforts for the harder sessions.
const cardioAlternatives: Record<HrZoneType, string[]> = {
  recovery: ['Outdoor walk', 'Easy bike', 'Easy elliptical', 'Treadmill walk', 'Easy jog/walk'],
  conversational: ['Outdoor walk', 'Bike', 'Elliptical', 'Incline walking', 'Treadmill', 'Stair climber', 'Rowing erg', 'Muay Thai'],
  interval: ['Bike', 'Elliptical', 'Treadmill', 'Manual treadmill', 'Stair climber', 'Rowing erg'],
  threshold: ['Bike', 'Elliptical', 'Treadmill', 'Rowing erg'],
};

interface TodayViewProps {
  computed: ComputedWorkbook;
  week: number;
  day: DayOfWeek;
  onSelectWeekDay: (week: number, day: DayOfWeek) => void;
  onJumpToToday: () => void;
  /** Calendar slots (0 = Monday) taken as breaks in the selected week. */
  breaksForWeek: (week: number) => number[];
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
  onLaunchIntervalTimer: (protocol?: IntervalProtocol) => void;
  onLaunchTreadmillTimer: () => void;
  rest: RestTimerState;
  restControls: RestTimerControls;
  exerciseConfigs: Record<string, ExerciseConfigOverride>;
  onUpdateRestOverride: (exerciseId: string, seconds: number | null) => void;
  onApplySwap: (params: ApplySwapParams) => void;
  onOpenSwapModal: (slotId: string, week: number, day: DayOfWeek, initialVariationId?: string) => void;
  onToggleSessionGym: (week: number, day: DayOfWeek, nextGym: GymLocation) => void;
  onRevertSessionSwap: (week: number, day: DayOfWeek, slotId: string) => void;
  onSetTargetOverride: (
    week: number,
    day: DayOfWeek,
    exerciseId: string,
    override: NextTargetOverride
  ) => void;
  onClearTargetOverride: (week: number, day: DayOfWeek, exerciseId: string) => void;
  equipmentLimits: Pick<GlobalAssumptions, 'noRackPressLimitLb' | 'noRackSquatLimitLb' | 'pulleyLimitLb'>;
  phaseDetails: React.ReactNode;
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
    <strong className="font-tabular text-[var(--alpine-accent)]" aria-label="Workout elapsed">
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
  breaksForWeek,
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
  onApplySwap,
  onOpenSwapModal,
  onToggleSessionGym,
  onRevertSessionSwap,
  onSetTargetOverride,
  onClearTargetOverride,
  equipmentLimits,
  phaseDetails,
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
  // A manual selection pins a card while the user edits it, even if the last
  // keystroke makes the entry valid. Null follows the first unfinished activity.
  const [selection, setSelection] = useState<string | null>(null);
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
      ? 'min-h-[36px] px-3 rounded-[var(--alpine-control-radius)] text-xs'
      : 'min-h-[36px] px-3 rounded-[var(--alpine-control-radius)] text-xs';
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => openOverrideEditor(ep)}
          className={`${btnSize} bg-[var(--alpine-tint)] hover:brightness-110 text-[var(--alpine-accent)] border border-[var(--alpine-line)] font-semibold cursor-pointer`}
        >
          {next.isOverridden ? 'Edit' : 'Adjust'}
        </button>
        {next.isOverridden && (
          <button
            type="button"
            onClick={() => onClearTargetOverride(next.week!, ep.day, ep.exerciseId)}
            className={`${btnSize} bg-amber-500/15 hover:bg-amber-500/25 text-[#eaca9f] border border-[#eaca9f]/45 font-semibold cursor-pointer`}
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
      limits: equipmentLimits,
    });
    return (
      <div className="mt-2 p-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-[var(--alpine-muted)]">
          <span className="font-semibold text-[var(--alpine-accent)]">Adjust {targetWeekLabel} target</span>
          <span className="font-tabular text-[var(--alpine-muted)]">Calc: {calcLabel}</span>
        </div>
        <div className={`grid gap-2 ${isBwTarget ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {!isBwTarget && (
            <label className="space-y-0.5">
              <span className="block text-[11px] text-[var(--alpine-muted)]">Load (lb)</span>
              <input
                type="number"
                inputMode="decimal"
                aria-label={`Next target load for ${ep.exerciseName}`}
                aria-invalid={Boolean(validation.loadError)}
                value={overrideLoadInput}
                onChange={(e) => setOverrideLoadInput(e.target.value)}
                className={`w-full h-11 px-3 rounded-[var(--alpine-control-radius)] font-tabular text-base text-[var(--alpine-text)] ${
                  validation.loadError
                    ? 'bg-rose-500/12 border border-rose-400/80'
                    : 'bg-[var(--alpine-input)] border border-[var(--alpine-input-line)]'
                }`}
              />
            </label>
          )}
          <label className="space-y-0.5">
            <span className="block text-[11px] text-[var(--alpine-muted)]">Final-set reps</span>
            <input
              type="number"
              inputMode="numeric"
              aria-label={`Next target reps for ${ep.exerciseName}`}
              aria-invalid={Boolean(validation.repsError)}
              value={overrideRepsInput}
              onChange={(e) => setOverrideRepsInput(e.target.value)}
              className={`w-full h-11 px-3 rounded-[var(--alpine-control-radius)] font-tabular text-base text-[var(--alpine-text)] ${
                validation.repsError
                  ? 'bg-rose-500/12 border border-rose-400/80'
                  : 'bg-[var(--alpine-input)] border border-[var(--alpine-input-line)]'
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
            className="min-h-[44px] px-4 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Save
          </button>
          <button
            type="button"
            onClick={closeOverrideEditor}
            className="min-h-[44px] px-4 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border border-[var(--alpine-line)] text-xs font-semibold cursor-pointer"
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
              className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-amber-500/15 hover:bg-amber-500/25 text-[#eaca9f] border border-[#eaca9f]/45 text-xs font-semibold cursor-pointer"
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
    setSelection(null);
  }, [activeSession.key]);
  useEffect(() => {
    if (reviewRequested) {
      setRecapOpen(true);
      onReviewOpened?.();
    }
  }, [reviewRequested, onReviewOpened]);

  const dayExercises: ComputedExercisePlan[] = computed.exercisePlans.filter(
    (ep) => ep.week === week && ep.day === day
  );

  const extras = activeSession.addedExercises ?? [];
  const extraFor = (ep: ComputedExercisePlan) =>
    extras.find(entry => extraSlotId(activeSession.key, entry.optionId) === ep.exerciseId);
  const restOverride = (ep: ComputedExercisePlan) =>
    extraFor(ep)?.restSecOverride ?? exerciseConfigs[ep.exerciseId]?.restSecOverride;
  const saveRestOverride = (ep: ComputedExercisePlan, seconds: number | null) => {
    const extra = extraFor(ep);
    if (!extra) return onUpdateRestOverride(ep.exerciseId, seconds);
    onUpdateSession(activeSession.key, {
      addedExercises: extras.map(entry => entry !== extra ? entry : {
        optionId: entry.optionId,
        ...(seconds !== null ? { restSecOverride: seconds } : {}),
      }),
    });
  };

  // Follow swaps, but keep the day's focus stable as extras are added.
  const dayMuscles = new Set(dayExercises.filter(ep => !extraFor(ep)).map(ep => {
    const active = getVariationsForSlot(ep.exerciseId).find(v => v.id === ep.activeVariationId);
    return getVariationMuscleGroup(ep.exerciseId, active);
  }));
  const names = new Set(dayExercises.map(ep => ep.exerciseName.toLowerCase()));
  const choices = new Map<string, { id: string; name: string; suggested: boolean }>();
  for (const [id, option] of exerciseOptions) {
    const name = option.name.toLowerCase();
    if (names.has(name) || !isVariationAvailableAtGym(option.gymFit, activeSession.gym)) continue;
    const suggested = dayMuscles.has(getVariationMuscleGroup(option.slotId, option));
    // The same movement can appear in multiple slots. Prefer a matching slot.
    if (!choices.has(name) || (suggested && !choices.get(name)?.suggested)) {
      choices.set(name, { id, name: option.name, suggested });
    }
  }
  const sorted = Array.from(choices.values()).sort((a, b) => a.name.localeCompare(b.name));
  const groups = [
    { label: 'Suggested', options: sorted.filter(option => option.suggested) },
    { label: 'Other exercises', options: sorted.filter(option => !option.suggested) },
  ];

  const addExercise = (optionId: string) => {
    if (!sorted.some(option => option.id === optionId)) return;
    const slot = extraSlotId(activeSession.key, optionId);
    const key = exercisePlanKey(week, slot);
    onUpdateSession(activeSession.key, {
      addedExercises: [...extras, { optionId }],
      lastExercise: key,
    });
    setSelection(key);
    setPendingScrollSetKey(setLogKey(week, slot, 1));
  };

  const cardioComplete = (activeSession.actualMin ?? 0) > 0;
  useEffect(() => {
    if (cardioComplete && !document.getElementById('cardio')?.contains(document.activeElement)) {
      setSelection((previous) => (previous === 'cardio' ? null : previous));
    }
  }, [cardioComplete]);
  const unavailable =
    activeSession.status === 'Done' ||
    activeSession.status === 'Skipped' ||
    !activeSession.calendarDay;
  const firstLift = dayExercises.find((ep) => !isExerciseComplete(ep));
  const nextKey = unavailable
    ? undefined
    : !cardioComplete && activeSession.planMin > 0
      ? 'cardio'
      : firstLift?.key;
  const openKey = selection ?? nextKey;
  const isCardioExpanded = openKey === 'cardio';
  const current = dayExercises.find((ep) => ep.key === openKey);
  const timerExercise = computed.exercisePlans.find((ep) => ep.key === rest.ownerKey) ?? current;
  const inWorkout = activeSession.status === 'In progress' && !!current;
  const jump = (ep: ComputedExercisePlan) => {
    setSelection(ep.key);
    if (activeSession.status === 'In progress')
      onUpdateSession(activeSession.key, { lastExercise: ep.key });
    const row = ep.sets.find((s) => s.planActive && !s.isLogged) ?? ep.sets[0];
    if (row) setPendingScrollSetKey(row.key);
  };
  const advance = (ep: ComputedExercisePlan) => {
    const remaining = dayExercises.filter((row) => row.key !== ep.key && !isExerciseComplete(row));
    const following =
      remaining.find((row) => dayExercises.indexOf(row) > dayExercises.indexOf(ep)) ?? remaining[0];
    setSelection((previous) =>
      previous && previous !== ep.key ? previous : (following?.key ?? null)
    );
  };

  const totalSetsPlanned = dayExercises.reduce((acc, e) => acc + e.totalSets, 0);
  const totalSetsDone = dayExercises.reduce((acc, e) => acc + e.completedSets, 0);
  const { kind: weekKind, trainingWeek } = describeWeek(week);
  const isReturnWeek = weekKind === 'return';
  const isWarmupWeek = week === 0 || isReturnWeek;
  const isIntervalDay = activeSession.hrZoneType === 'interval';
  const isThresholdDay = activeSession.hrZoneType === 'threshold';
  const isWarmupPrimerDay = isWarmupWeek && activeSession.intensity === 'Warm-up primer';
  const originalCardio = activeSession.originalCardio ?? activeSession.plannedCardio;
  const swappedCardio = activeSession.originalCardio !== undefined;
  const canSwapCardio = !unavailable && !cardioComplete && activeSession.planMin > 0;
  const isTreadmillTestDay =
    day === 'Thursday' && (TREADMILL_TEST_WEEKS as readonly number[]).includes(week);

  const isDropped = activeSession.calendarDay === null;
  // With the weekend already used up, one more break costs the week its last workout
  const lostToNextBreak =
    breaksForWeek(week).length >= WEEKEND_BUFFER_DAYS
      ? computed.sessions.filter((s) => s.week === week && s.calendarDay !== null).at(-1)
      : undefined;

  const handleFillExercisePlanned = (ep: ComputedExercisePlan) => {
    let anyLoggedNow = false;
    let skippedInvalid = false;
    for (const sl of ep.sets) {
      if (!sl.planActive) continue;
      if (sl.isLogged) continue;
      if (
        sl.hasValidationError ||
        (ep.loadMode !== 'Bodyweight' && !(sl.actualLb ?? sl.planLb)) ||
        (sl.actualReps ?? sl.planReps) === null
      ) {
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

    if (anyLoggedNow && !skippedInvalid) {
      advance(ep);
    }
  };

  const startRestAfterSet = (ep: ComputedExercisePlan, lastRpe: number | null) => {
    triggerHaptic('complete', !!haptics);
    if (!autoStartRest) return;
    const restSec = resolveRestSeconds(restOverride(ep), {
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
      advance(ep);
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
        className={`${className} px-3 py-2 rounded-[var(--alpine-control-radius)] bg-amber-500/12 border border-[#eaca9f]/45 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#eaca9f]`}
      >
        <span>{reasonText}</span>
        <button
          type="button"
          onClick={() => handleConfirmSetRpe(finalPlannedSet)}
          className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] font-bold border border-[#eaca9f]/50 cursor-pointer"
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
        className={`${className} px-3 py-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/12 border border-[#eaca9f]/45 space-y-1.5 text-[11px] text-[#eaca9f]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-[#eaca9f]">
            <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0" aria-hidden="true" />
            Repeated difficulty review
          </span>
          {review.isApplied ? (
            <span className="px-2 py-0.5 rounded bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/45 text-[10px] font-bold">
              Applied ({review.suggestedLabel})
            </span>
          ) : review.alreadyReduced ? (
            <span className="px-2 py-0.5 rounded bg-[var(--alpine-tint)] text-[var(--alpine-text)] border border-[var(--alpine-line)] text-[10px] font-semibold">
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
                className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[#eaca9f] text-[var(--alpine-on-accent)] font-bold cursor-pointer"
              >
                Apply {review.suggestedLabel}
              </button>
            )
          )}
        </div>
        <p className="text-[var(--alpine-text)] leading-snug">{review.reason}</p>
        <ul className="space-y-0.5 text-[10px] font-tabular text-[var(--alpine-muted)]">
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
        className={`${className} px-3 py-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/55 border border-[var(--alpine-accent)]/40 space-y-1.5 text-[11px] text-[var(--alpine-text)]`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-[10px] text-[var(--alpine-accent)]">
            <AlertTriangle className="w-3.5 h-3.5 text-[var(--alpine-accent)] shrink-0" aria-hidden="true" />
            Plateau review (3 sessions)
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {review.isApplied ? (
              <span className="px-2 py-0.5 rounded bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/45 text-[10px] font-bold">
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
                  className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold cursor-pointer"
                >
                  Try {review.suggestedLabel}
                </button>
              )
            )}
            {review.canAdjust && (
              <button
                type="button"
                onClick={() => openOverrideEditor(ep, targetsCurrent ? 'current' : 'next')}
                className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border border-[var(--alpine-line)] font-semibold cursor-pointer"
              >
                Adjust target
              </button>
            )}
          </div>
        </div>
        <p className="text-[var(--alpine-text)] leading-snug">{review.reason}</p>
        <ul className="space-y-0.5 text-[10px] font-tabular text-[var(--alpine-muted)]">
          {review.sessions.map((s) => (
            <li key={`${s.blockId ?? 'cur'}-${s.week}`}>• {s.summary}</li>
          ))}
        </ul>
      </div>
    );
  };

  const handleTypedSetLogged = (ep: ComputedExercisePlan, rpe: number | null) => {
    startRestAfterSet(ep, rpe);
    if (isExerciseComplete(ep)) {
      advance(ep);
    }
  };

  const handleAddSet = (ep: ComputedExercisePlan) => {
    setSelection(ep.key);
    const added = ep.sets.find((row) => !row.planActive);
    if (added) setPendingScrollSetKey(added.key);

    onAddSet(ep.week, ep.exerciseId);
  };

  const handleRemoveAddedSet = (ep: ComputedExercisePlan, setNumber: number) => {
    // The tapped button unmounts with its row, so no blur will release the card

    if (
      ep.sets
        .filter((row) => row.planActive && row.setNumber !== setNumber)
        .every((row) => row.isLogged)
    )
      advance(ep);
    setRemovedSets((n) => n + 1);
    onRemoveAddedSet(ep.week, ep.exerciseId, setNumber);
  };

  const renderRestTimer = (ep: ComputedExercisePlan) => {
    const override = restOverride(ep);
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
        onSaveOverride={(sec) => saveRestOverride(ep, sec)}
      />
    );
  };

  const picker = (
    <WeekDayPicker
      computed={computed}
      week={week}
      day={day}
      breaksForWeek={breaksForWeek}
      onSelectWeekDay={onSelectWeekDay}
      onJumpToToday={onJumpToToday}
      onRemoveBreakDay={onRemoveBreakDay}
    />
  );
  if (restDate)
    return (
      <WorkoutHeadline title={restDate + ' · Rest day'} picker={picker} phase={phaseDetails}>
        {onTakeVacation && (
          <button className="secondary" onClick={onTakeVacation}>
            Take vacation week
          </button>
        )}
      </WorkoutHeadline>
    );

  const focus = activeSession.trainingFocus
    .split(' + ')
    .at(-1)!
    .split(' / ')[0]
    .replace('supplementary', 'Supplementary');
  const title = [
    activeSession.calendarDay ?? 'Dropped',
    activeSession.plannedCardio.split(' (')[0].split(' / ')[0],
    focus,
  ]
    .filter(Boolean)
    .join(' - ');
  const warning =
    onMarkBreakDay && lostToNextBreak
      ? 'Another break drops ' + lostToNextBreak.trainingFocus + ' this week.'
      : activeSession.recovery.isHighFatigue && !dismissedFatigueSessions[activeSession.key]
        ? 'High fatigue · Open Details to review recovery.'
        : undefined;
  const nextGym: GymLocation = activeSession.gym === 'Apartment' ? 'Office' : 'Apartment';
  const gymControl = !isDropped ? (
    <button
      type="button"
      onClick={() => onToggleSessionGym?.(week, day, nextGym)}
      aria-label={`Switch gym from ${activeSession.gym} to ${nextGym}`}
      title="Switch gym location for this workout (auto-swaps unavailable exercises)"
      className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
        activeSession.isGymOverridden
          ? 'bg-amber-500/20 text-[#eaca9f] border-[#eaca9f]/45 hover:bg-amber-500/30'
          : 'bg-[#101b2a]/60 text-[var(--alpine-text)] border-[var(--alpine-muted)]/30 hover:bg-[#101b2a]/80'
      }`}
    >
      <MapPin className="w-3.5 h-3.5 opacity-85 shrink-0" aria-hidden="true" />
      <span>{activeSession.gym}</span>
      {activeSession.isGymOverridden && (
        <span className="text-[10px] uppercase tracking-wider opacity-85">Switched</span>
      )}
      <ArrowLeftRight className="w-3 h-3 opacity-75 shrink-0" aria-hidden="true" />
    </button>
  ) : undefined;
  return (
    <div className="space-y-4">
      {current && !inWorkout && (
        <div className="workout-strip exercise-identity text-sm font-semibold break-words">
          {current.exerciseName}
        </div>
      )}
      {inWorkout && current && (
        <div className="workout-strip">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-1 items-center">
            <label className="relative min-w-0 flex items-center justify-between gap-1 control-input px-2">
              <span className="text-sm font-semibold break-words min-w-0">
                {current.exerciseName}
              </span>
              <ChevronDown className="shrink-0 size-4 text-[var(--alpine-muted)]" aria-hidden="true" />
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
            <div className="text-xs text-center font-tabular text-[var(--alpine-muted)] px-1">
              <Elapsed session={activeSession} />
              <span className="block">{totalSetsDone}/{totalSetsPlanned} sets</span>
            </div>
            <button
              className="text-xs text-[var(--alpine-accent)] font-semibold px-1"
              aria-pressed={focusMode}
              onClick={onToggleFocus}
            >
              Focus Mode <span className="block sm:inline">{focusMode ? 'on' : 'off'}</span>
            </button>
          </div>
          {timerExercise && renderRestTimer(timerExercise)}
        </div>
      )}
      {!inWorkout &&
        timerExercise &&
        (rest.running || rest.ownerKey) &&
        renderRestTimer(timerExercise)}

      <div className={dayExercises.length > 0 ? 'alpine-workout' : 'alpine-context'}>
        <div className="alpine-context">
          <WorkoutHeadline
            key={activeSession.key}
            title={title}
            artwork={workoutArtwork(activeSession.plannedCardio, activeSession.actualMode)}
            picker={picker}
            phase={
              <>
                {phaseDetails}
                {/* Warm-up Week Banner */}
                {isWarmupWeek && (
                  <div className="rounded-[var(--alpine-control-radius)] p-4 bg-[var(--alpine-tint)]/60 border border-[var(--alpine-accent)]/35 flex items-start gap-3 mt-2">
                    <Sparkles className="w-5 h-5 text-[var(--alpine-accent)] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold uppercase tracking-wider text-[var(--alpine-accent)]">
                        {isReturnWeek ? 'Return Warm-Up Week' : 'Week 0 · Warm-Up Week Primer'}
                      </div>
                      <p className="text-xs text-[var(--alpine-text)] leading-relaxed">
                        2 light sets at ~
                        {Math.round(
                          (computed.exercisePlans[0]?.planTopLb && computed.exercisePlans[0]?.baseTopLb
                            ? computed.exercisePlans[0].planTopLb / computed.exercisePlans[0].baseTopLb
                            : 0.7) * 100
                        )}
                        % working load (target <strong>RPE 5–6</strong>).{' '}
                        {computed.sessions.filter((s) => s.week === week).length === 3
                          ? 'Ease back in with push, pull and legs, each paired with cardio'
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
                          className="mt-1.5 inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-[var(--alpine-accent)] hover:underline cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Undo the vacation before Week {trainingWeek}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </>
            }
            gymControl={gymControl}
            onBreak={onMarkBreakDay}
            warning={warning}
          >
            <details name="today-info">
              <summary className="text-accent">Session details</summary>
              <div className="pb-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`font-tabular text-xs font-semibold ${isDropped ? 'text-rose-300' : 'text-[var(--alpine-accent)]'}`}
                  >
                    {isDropped ? 'Dropped' : activeSession.dateLabel}
                  </span>
                  {!isDropped && activeSession.calendarDay !== activeSession.day && (
                    <span className="text-[11px] text-[#eaca9f]">Moved from {activeSession.day}</span>
                  )}
                  <PhaseBadge phase={activeSession.phase} />
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--alpine-muted)] pt-0.5">
                  <span>
                    Sets logged:{' '}
                    <strong className="font-tabular text-[var(--alpine-text)]">
                      {totalSetsDone}/{totalSetsPlanned}
                    </strong>
                  </span>
                  <span>
                    Planned cardio:{' '}
                    <strong className="font-tabular text-[var(--alpine-text)]">
                      {activeSession.planMin} min
                    </strong>
                  </span>
                </div>

                <div className="flex flex-wrap gap-2 items-center">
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
                    className="h-[44px] px-3 py-0 leading-[44px] rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] text-sm font-semibold text-[var(--alpine-text)] border border-[var(--alpine-input-line)] cursor-pointer"
                  >
                    <option value="">Not started</option>
                    <option value="In progress">In progress</option>
                    <option value="Done">Done</option>
                    <option value="Skipped">Skipped</option>
                  </select>
                </div>
                {!onMarkBreakDay && !isDropped && activeSession.status !== 'Done' && (
                  <p className="text-xs text-[var(--alpine-muted)]">
                    Break Day is unavailable because a later workout is complete.
                  </p>
                )}
              </div>
              <div className="pb-3">
                {onTakeVacation ? (
                  <div className="space-y-2 pb-2">
                    <button className="secondary" onClick={onTakeVacation}>
                      Take vacation week
                    </button>
                    <p className="text-xs text-[#eaca9f]">
                      This week and later workouts move back two weeks, including any completed
                      sessions.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--alpine-muted)] pb-2">
                    Vacation is available for eligible training weeks that have not ended.
                  </p>
                )}
              </div>
              {isDropped && (
                <div className="rounded-[var(--alpine-control-radius)] p-4 bg-rose-500/12 border border-rose-400/35 flex items-start gap-3">
                  <Coffee className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs text-[var(--alpine-text)] leading-relaxed">
                    <strong className="text-rose-200">Dropped this week.</strong> Break days pushed
                    this workout past Sunday. Next week is unchanged. Use Change workout to remove a break and
                    bring it back.
                  </p>
                </div>
              )}
            </details>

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
                    name="today-info"
                    open={showHighFatiguePrompt || undefined}
                    className="open:space-y-3 open:pb-3"
                  >
                    <summary className="text-[var(--alpine-accent)]">
                      {showHighFatiguePrompt ? 'Recovery · High fatigue' : 'Recovery check-in'}
                    </summary>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--alpine-muted)]">
                        <HeartPulse className="w-4 h-4 text-[var(--alpine-accent)]" aria-hidden="true" />
                        <span>Recovery Context</span>
                        <span className="text-[10px] font-medium normal-case tracking-normal text-[var(--alpine-muted)]">
                          (offline · Garmin Daily)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] text-[var(--alpine-muted)] mr-0.5">Fatigue:</span>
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
                              className={`min-w-[44px] min-h-[44px] rounded-[var(--alpine-control-radius)] font-tabular text-xs font-bold border transition-colors cursor-pointer ${
                                active
                                  ? isHigh
                                    ? 'bg-[#eaca9f] text-[var(--alpine-on-accent)] border-[#eaca9f]'
                                    : 'bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] border-[var(--alpine-accent)]'
                                  : 'bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border-[var(--alpine-line)]'
                              }`}
                            >
                              {level}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {metrics.map((m) => {
                        const deltaText = formatDelta(m);
                        const isVo2 = m.key === 'vo2';
                        const oneDecimal = m.key === 'sleep' || isVo2;
                        return (
                          <div
                            key={m.key}
                            className={`rounded-[var(--alpine-control-radius)] px-2.5 py-2 border text-[11px] min-w-0 ${
                              m.value === null
                                ? 'bg-[var(--alpine-input)] border-[var(--alpine-line)]/60 text-[var(--alpine-muted)]'
                                : m.isStale
                                  ? 'bg-amber-500/10 border-[#eaca9f]/35 text-[var(--alpine-text)]'
                                  : isVo2
                                    ? 'bg-lime-500/10 border-[#b3dca2]/35 text-[var(--alpine-text)]'
                                    : 'bg-[var(--alpine-card)] border-[var(--alpine-line)] text-[var(--alpine-text)]'
                            }`}
                          >
                            <div
                              className={`text-[10px] uppercase tracking-wider font-semibold ${isVo2 ? 'text-[#b3dca2]' : 'text-[var(--alpine-muted)]'}`}
                            >
                              {m.label}
                            </div>
                            {m.value === null ? (
                              <div className="mt-0.5 space-y-0.5">
                                <div className="text-[11px] text-[var(--alpine-muted)]">
                                  Unavailable
                                </div>
                                {m.baseline !== null && (
                                  <div className="font-tabular text-[10px] text-[var(--alpine-muted)] truncate">
                                    Base {oneDecimal ? m.baseline.toFixed(1) : Math.round(m.baseline)}
                                    {isVo2 ? '' : m.unit}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <>
                                <div className="font-tabular font-bold text-sm leading-tight mt-0.5">
                                  {oneDecimal ? m.value.toFixed(1) : Math.round(m.value)}
                                  <span className="text-[10px] font-normal text-[var(--alpine-muted)] ml-0.5">
                                    {isVo2 ? '' : m.unit}
                                  </span>
                                </div>
                                <div className="font-tabular text-[10px] text-[var(--alpine-muted)] truncate mt-0.5">
                                  {m.baseline !== null
                                    ? `${isVo2 ? 'Base' : 'Avg'} ${oneDecimal ? m.baseline.toFixed(1) : Math.round(m.baseline)}${isVo2 ? '' : m.unit}${deltaText ? ` (${deltaText})` : ''}`
                                    : 'No baseline yet'}
                                </div>
                                <div
                                  className={`text-[10px] truncate ${
                                    m.isStale ? 'text-[#eaca9f]' : 'text-[var(--alpine-muted)]'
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
                      <p className="text-[10px] text-[var(--alpine-muted)] pb-2">
                        No fatigue logged for today · Last logged: {rec.latestFatigue.value}/5 (
                        {rec.latestFatigue.dateLabel} ·{' '}
                        {formatRecency(rec.latestFatigue.daysAgo, rec.latestFatigue.isStale)}).
                      </p>
                    )}

                    {showHighFatiguePrompt && (
                      <div className="rounded-[var(--alpine-control-radius)] p-3 bg-amber-500/12 border border-[#eaca9f]/45 space-y-2 text-[11px] mb-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 font-bold text-[#eaca9f]">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0" aria-hidden="true" />
                            High fatigue logged today ({rec.todayFatigue}/5)
                          </div>
                          <div className="flex items-center gap-1.5">
                            {unappliedOptions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  for (const opt of unappliedOptions) {
                                    onSetTargetOverride(
                                      week,
                                      day,
                                      opt.exerciseId,
                                      opt.suggestedOverride
                                    );
                                  }
                                }}
                                className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[#eaca9f] text-[var(--alpine-on-accent)] font-bold cursor-pointer"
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
                              className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] font-semibold border border-[var(--alpine-line)] cursor-pointer"
                            >
                              Keep planned
                            </button>
                          </div>
                        </div>
                        <p className="text-[var(--alpine-text)] leading-snug">
                          Prescriptions stay unchanged unless you choose a lighter target below.
                        </p>
                        {rec.suggestedAdjustments.length > 0 ? (
                          <div className="space-y-1.5">
                            {rec.suggestedAdjustments.map((opt) => (
                              <div
                                key={opt.exerciseId}
                                className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-line)]"
                              >
                                <div className="min-w-0">
                                  <span className="font-semibold text-white">{opt.exerciseName}</span>
                                  <span className="ml-1.5 font-tabular text-[var(--alpine-muted)]">
                                    {opt.currentLabel} →{' '}
                                    <strong className="text-[#eaca9f]">{opt.suggestedLabel}</strong>
                                  </span>
                                </div>
                                {opt.isAlreadyApplied ? (
                                  <button
                                    type="button"
                                    onClick={() => onClearTargetOverride(week, day, opt.exerciseId)}
                                    className="min-h-[34px] px-2.5 rounded-[var(--alpine-control-radius)] bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/45 text-[10px] font-bold cursor-pointer"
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
                                    className="min-h-[34px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] border border-[#eaca9f]/45 text-[10px] font-bold cursor-pointer"
                                  >
                                    Apply {opt.suggestedLabel}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="text-[10px] text-[var(--alpine-muted)]">
                            No unstarted regular exercises left to adjust in this session.
                          </p>
                        )}
                      </div>
                    )}
                  </details>
                );
              })()}

          </WorkoutHeadline>

          {activeSession.status === 'Done' ? (
            <button
              className="secondary w-full text-[#b3dca2]"
              onClick={() => setRecapOpen(true)}
            >
              Completed · View recap
            </button>
          ) : activeSession.status === 'Skipped' ? (
            <p className="text-sm text-[var(--alpine-muted)]">
              Skipped · Open Details and change the session status to log this session.
            </p>
          ) : (
            !isDropped &&
            !nextKey && (
              <button className="primary w-full" onClick={() => setRecapOpen(true)}>
                Review workout
              </button>
            )
          )}

          {/* Cardio */}
          <div
            id="cardio"
            onBlur={(event) => {
              if (cardioComplete && !event.currentTarget.contains(event.relatedTarget)) {
                setSelection((previous) => (previous === 'cardio' ? null : previous));
              }
            }}
            className={
              !isCardioExpanded
                ? `rounded-[var(--alpine-panel-radius)] bg-[var(--alpine-card)] border ${
                    cardioComplete ? 'border-[#b3dca2]/45' : 'border-[var(--alpine-line)]'
                  } shadow-[0_6px_20px_#0000000c] overflow-hidden transition-colors`
                : 'alpine-cardio overflow-hidden transition-colors'
            }
          >
            {!isCardioExpanded ? (
              <button
                type="button"
                onClick={() => setSelection('cardio')}
                className="w-full px-4 py-3.5 min-h-[60px] flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--alpine-tint)]/30"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {cardioComplete ? (
                    <CheckCircle2 className="w-5 h-5 text-[#b3dca2] shrink-0" aria-hidden="true" />
                  ) : (
                    <HeartPulse className="w-5 h-5 text-[var(--alpine-accent)] shrink-0" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-[var(--alpine-text)] truncate">
                      {activeSession.actualMode || activeSession.plannedCardio}
                    </div>
                    <div className="font-tabular text-xs text-[var(--alpine-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>{activeSession.actualMin ?? activeSession.planMin} min</span>
                      {activeSession.avgHr !== null && <span>· Avg {activeSession.avgHr} bpm</span>}
                      {activeSession.hardMin !== null && <span>· {activeSession.hardMin}m hard</span>}
                      <span className={cardioComplete ? 'text-[#b3dca2]' : undefined}>
                        {cardioComplete ? 'Cardio logged' : 'Log cardio'}
                      </span>
                    </div>
                  </div>
                </div>
                <ChevronDown className="w-4 h-4 text-[var(--alpine-muted)] shrink-0" aria-hidden="true" />
              </button>
            ) : (
              <div className="p-4 lg:p-5">
                <div className="space-y-3 mb-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[var(--alpine-accent)]">
                      <HeartPulse className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span className="text-[11px] font-bold uppercase tracking-wider">
                        Cardio Target · {activeSession.intensity}
                      </span>
                      {isIntervalDay && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-200 border border-rose-400/40 text-[10px] font-bold uppercase tracking-wider">
                          VO2 Max Focus
                        </span>
                      )}
                      {isThresholdDay && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45 text-[10px] font-bold uppercase tracking-wider">
                          VO2 / Threshold Builder
                        </span>
                      )}
                    </div>
                    <h3 className="alpine-cardio-title">
                      {canSwapCardio ? (
                        <label className="relative inline-flex max-w-full items-center gap-2 min-h-[44px] rounded-md focus-within:ring-2 focus-within:ring-accent">
                          <span className="min-w-0 break-words">{activeSession.plannedCardio}</span>
                          <ChevronDown className="size-5 shrink-0 text-accent" aria-hidden="true" />
                          <select
                            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                            aria-label="Swap cardio for this workout"
                            value={swappedCardio ? activeSession.plannedCardio : ''}
                            onChange={event => onUpdateSession(activeSession.key, {
                              cardioSwap: event.target.value || undefined,
                            })}
                          >
                            <option value="">{originalCardio} (original plan)</option>
                            {['Outdoor run', ...cardioAlternatives[activeSession.hrZoneType]]
                              .filter(mode => mode.toLowerCase() !== originalCardio.trim().toLowerCase())
                              .map(mode => <option key={mode} value={mode}>{mode}</option>)}
                          </select>
                        </label>
                      ) : activeSession.plannedCardio}
                    </h3>
                    {swappedCardio && canSwapCardio && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent py-2 cursor-pointer text-left"
                        onClick={() => onUpdateSession(activeSession.key, { cardioSwap: undefined })}
                      >
                        <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
                        Restore {originalCardio}
                      </button>
                    )}
                    {swappedCardio && isTreadmillTestDay && (
                      <p className="text-xs text-caution">This swap won’t count as a treadmill test.</p>
                    )}
                    <p className="text-xs text-[var(--alpine-muted)] font-tabular">
                      {activeSession.planMin} min planned · Target zone{' '}
                      <strong className="whitespace-nowrap text-[var(--alpine-text)]">
                        {activeSession.hrLow}–{activeSession.hrHigh} bpm
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {(isIntervalDay || isThresholdDay || isWarmupPrimerDay) && (
                      <button
                        type="button"
                        onClick={() => onLaunchIntervalTimer()}
                        className={
                          isWarmupPrimerDay
                            ? 'primary inline-flex items-center gap-2'
                            : isThresholdDay
                              ? 'inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--alpine-control-radius)] bg-[#eaca9f] hover:brightness-105 text-[#132b43] font-bold text-sm cursor-pointer min-h-[44px]'
                              : 'inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--alpine-control-radius)] bg-rose-400 hover:bg-rose-300 text-[#132b43] font-bold text-sm cursor-pointer min-h-[44px]'
                        }
                      >
                        <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                        {isWarmupPrimerDay
                          ? 'Launch Warm-up Timer'
                          : isThresholdDay
                            ? 'Launch Threshold Timer'
                            : 'Launch Interval Timer'}
                      </button>
                    )}
                    {!isIntervalDay &&
                      !isThresholdDay &&
                      !isWarmupPrimerDay &&
                      (!isTreadmillTestDay || swappedCardio) &&
                      activeSession.planMin > 0 && (
                        <button
                          type="button"
                          className="primary inline-flex gap-2 items-center"
                          onClick={() =>
                            onLaunchIntervalTimer({
                              id: 'cardio-' + activeSession.key,
                              title: activeSession.plannedCardio,
                              summary: 'Keep a steady pace within the planned heart rate range.',
                              weeksLabel: weekLabel(week),
                              totalMinutes: activeSession.planMin,
                              steps: [
                                {
                                  kind: 'recovery',
                                  label: activeSession.plannedCardio,
                                  durationSec: activeSession.planMin * 60,
                                  targetHrLabel:
                                    activeSession.hrLow + '-' + activeSession.hrHigh + ' bpm',
                                },
                              ],
                            })
                          }
                        >
                          <Play className="w-4 h-4 shrink-0" aria-hidden="true" />
                          Launch cardio timer
                        </button>
                      )}
                    {isTreadmillTestDay && !swappedCardio && (
                      <button
                        type="button"
                        onClick={onLaunchTreadmillTimer}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[var(--alpine-control-radius)] bg-[#eaca9f] hover:brightness-105 text-[#132b43] font-bold text-sm cursor-pointer min-h-[44px]"
                      >
                        <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Launch Test Timer
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelection(firstLift?.key ?? 'closed')}
                      aria-label="Collapse cardio tile"
                      title="Collapse cardio"
                      className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/75 hover:bg-[var(--alpine-tint)] text-[var(--alpine-muted)] border border-[var(--alpine-line)] cursor-pointer"
                    >
                      <ChevronUp className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-[10px]">
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                      Actual min
                    </span>
                    <input
                      type="number"
                      inputMode="decimal"
                      placeholder={String(activeSession.planMin)}
                      value={activeSession.actualMin ?? ''}
                      onChange={(e) => {
                        setSelection('cardio');
                        onUpdateSession(activeSession.key, {
                          actualMin: parseNullableNumber(e.target.value),
                        });
                      }}
                      className="w-full h-11 px-3 alpine-field font-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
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
                      className="w-full h-11 px-3 alpine-field font-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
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
                      className="w-full h-11 px-3 alpine-field font-tabular"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="block text-[11px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)]">
                      Actual mode
                    </span>
                    <input
                      type="text"
                      placeholder={swappedCardio ? activeSession.plannedCardio : 'Mode'}
                      value={activeSession.actualMode}
                      onChange={(e) =>
                        onUpdateSession(activeSession.key, {
                          actualMode: e.target.value,
                        })
                      }
                      className="w-full h-11 px-3 alpine-field"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  placeholder="Cardio or session notes..."
                  value={activeSession.notes}
                  onChange={(e) => onUpdateSession(activeSession.key, { notes: e.target.value })}
                  className="mt-[10px] w-full h-11 px-3 alpine-field"
                />
              </div>
            )}
          </div>
        </div>

        {/* Exercise Cards */}
        {(dayExercises.length > 0 || !unavailable) && (
          <div className="flex flex-col gap-[14px]">
            {dayExercises.map((ep, exerciseIndex) => {
              const isExtra = !!extraFor(ep);
              const isBw = ep.loadMode === 'Bodyweight';
              const isComplete = isExerciseComplete(ep);
              const activeSet = ep.sets.find((s) => s.planActive && !s.isLogged);
              const canAddSet = ep.totalSets < MAX_SETS_PER_EXERCISE;
              const noteOpen = Boolean(expandedNotes[ep.key]) || ep.notes.length > 0;
              if (inWorkout && focusMode && ep !== current) return null;
              const isExpanded = ep === current;
              const indexLabel = String(exerciseIndex + 1).padStart(2, '0');
              if (!isExpanded && !isComplete)
                return (
                  <button
                    key={ep.key}
                    type="button"
                    className="alpine-exercise-row cursor-pointer"
                    onClick={() => jump(ep)}
                  >
                    <span className="alpine-exercise-index" aria-hidden="true">
                      {indexLabel}
                    </span>
                    <strong className="alpine-exercise-name">
                      {ep.exerciseName}
                      {(!ep.isAvailableAtGym || ep.noRackNote) && ' · Check equipment'}
                    </strong>
                    <span className="alpine-exercise-meta">
                      <span>
                        {ep.completedSets}/{ep.totalSets}
                      </span>
                      <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </span>
                  </button>
                );

              if (!isExpanded) {
                return (
                  <div
                    key={ep.key}
                    className="rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] border border-[#b3dca2]/40 shadow-[0_6px_20px_#0000000c] overflow-hidden transition-all"
                  >
                    <div className="flex items-stretch">
                      <button
                        type="button"
                        onClick={() => jump(ep)}
                        className="flex-1 min-w-0 pl-4 pr-2 py-3.5 min-h-[60px] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--alpine-tint)]/30"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CheckCircle2 className="w-5 h-5 text-[#b3dca2] shrink-0" aria-hidden="true" />
                          <div className="min-w-0">
                            <div className="font-display font-bold text-sm text-[var(--alpine-text)] flex flex-wrap items-center gap-1.5">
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
                                  <Trophy className="w-2.5 h-2.5" aria-hidden="true" />
                                  {r.kind === 'e1rm' ? 'e1RM PR' : `${r.kind} PR`}
                                </span>
                              ))}
                              {ep.isTargetOverridden && (
                                <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45">
                                  Custom target
                                </span>
                              )}
                              {ep.isSessionSwap ? (
                                <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200 border border-violet-400/35">
                                  Today only
                                </span>
                              ) : (
                                ep.isSwapped && (
                                  <span className="text-[9px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/35">
                                    Swapped
                                  </span>
                                )
                              )}
                            </div>
                            <div className="font-tabular text-[11px] text-[var(--alpine-muted)] flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                              <span className="text-[#b3dca2] font-semibold">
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
                                        ep.finalRpeSource === 'estimated' ? ' text-[#eaca9f]' : ''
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
                                <span>
                                  · Last {ep.previousComparable.dateLabel}:{' '}
                                  {isBw
                                    ? `BW × ${ep.previousComparable.finalReps}`
                                    : `${fmtLb(ep.previousComparable.finalLb)}×${ep.previousComparable.finalReps}`}
                                </span>
                              )}
                              {ep.tracksE1rm && ep.bestE1rmLb !== null ? (
                                <span className="text-[#b3dca2]">
                                  · e1RM {fmtNum(ep.bestE1rmLb, 1)}
                                </span>
                              ) : (
                                ep.volumeLbReps !== null &&
                                ep.volumeLbReps > 0 && (
                                  <span>
                                    · Vol {Math.round(ep.volumeLbReps).toLocaleString()}
                                  </span>
                                )
                              )}
                            </div>
                            {ep.noRackWarning && (
                              <div className="flex items-start gap-1.5 mt-1 text-[11px] text-[#eaca9f]">
                                <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0 mt-px" aria-hidden="true" />
                                <span>{ep.noRackWarning}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <ActionBadge action={ep.action} incrementLb={ep.incrementLb} />
                          <ChevronDown className="w-4 h-4 text-[var(--alpine-muted)]" aria-hidden="true" />
                        </div>
                      </button>
                      {canAddSet && (
                        <button
                          type="button"
                          onClick={() => handleAddSet(ep)}
                          aria-label={`Add set to ${ep.exerciseName}`}
                          title="Add set"
                          className="w-11 shrink-0 flex items-center justify-center border-l border-[var(--alpine-line)] text-[var(--alpine-muted)] hover:text-[var(--alpine-accent)] hover:bg-[var(--alpine-tint)]/40 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {ep.isTargetOverridden && (
                      <div className="px-4 py-1.5 border-t border-[#eaca9f]/25 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-tabular text-[#eaca9f]">
                          Custom target ·{' '}
                          <span className="text-[var(--alpine-muted)]">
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
                          className="min-h-[32px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/15 hover:bg-amber-500/25 text-[#eaca9f] border border-[#eaca9f]/45 text-[10px] font-bold cursor-pointer"
                        >
                          Reset
                        </button>
                      </div>
                    )}
                    {shouldShowNextTarget(ep) && ep.nextRegularTarget && (
                      <div className="px-4 py-2 border-t border-[var(--alpine-line)]/60 bg-[var(--alpine-input)]/30 space-y-1 text-[11px] leading-snug">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-tabular text-[var(--alpine-accent)]">
                            Next
                            {ep.nextRegularTarget.weekLabel
                              ? ` (${ep.nextRegularTarget.weekLabel})`
                              : ''}
                            : <strong>{ep.nextRegularTarget.label}</strong>
                            {ep.nextRegularTarget.isOverridden && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45 text-[9px] font-bold uppercase tracking-wider">
                                Custom
                              </span>
                            )}
                            {ep.nextRegularTarget.isOverridden && (
                              <span className="ml-1.5 text-[10px] text-[var(--alpine-muted)]">
                                Calc: {ep.nextRegularTarget.calculatedLabel}
                              </span>
                            )}
                            {ep.nextRegularTarget.interveningPrescriptionLabel && (
                              <span className="text-[#eaca9f]">
                                {' '}
                                · Before then: {ep.nextRegularTarget.interveningPrescriptionLabel}
                              </span>
                            )}
                          </div>
                          {renderNextTargetActions(ep, false)}
                        </div>
                        {ep.decisionReason && (
                          <p className="text-[var(--alpine-muted)]">{ep.decisionReason}</p>
                        )}
                        {renderNextTargetOverrideEditor(ep)}
                      </div>
                    )}
                    {renderRpeConfirmBanner(ep, 'mx-3 mb-3')}
                    {renderRepeatedDifficultyBanner(ep, 'mx-3 mb-3')}
                    {renderPlateauBanner(ep, 'mx-3 mb-3')}
                  </div>
                );
              }

              const variations = getVariationsForSlot(ep.exerciseId);
              const active = variations.find((v) => v.id === ep.activeVariationId);
              const muscle = getVariationMuscleGroup(ep.exerciseId, active);
              const matchesMuscle = (group: typeof muscle) =>
                group === muscle || (activeSession.gym === 'Apartment' &&
                  [muscle, group].every((m) => m === 'back' || m === 'lats'));
              const alternatives = variations.filter((v) =>
                v.id !== ep.activeVariationId &&
                isVariationAvailableAtGym(v.gymFit, activeSession.gym) &&
                matchesMuscle(getVariationMuscleGroup(ep.exerciseId, v))
              );
              const selectVariation = (id: string) => {
                const choice = alternatives.find((v) => v.id === id);
                // Review existing entries before changing the lift or its weight units.
                if (!choice || ep.sets.some((set) =>
                  set.actualLb !== null || set.actualReps !== null || set.rpe !== null
                )) {
                  onOpenSwapModal(ep.exerciseId, week, day, choice?.id);
                  return;
                }
                if (ep.isSessionSwap && id === ep.plannedVariationId) {
                  onRevertSessionSwap(week, day, ep.exerciseId);
                  return;
                }
                const recalled = findLastLoggedTopLoadForVariation(computed, {
                  variationId: id,
                  name: choice.name,
                  loadMode: choice.loadMode,
                  beforeOrAtWeek: week,
                });
                onApplySwap({
                  slotId: ep.exerciseId,
                  scope: 'session',
                  week,
                  day,
                  variationId: id,
                  loadMode: choice.loadMode,
                  incrementLb: choice.incrementLb,
                  topLoadLb: recalled?.topLoadLb ?? null,
                });
              };

              return (
                <div
                  key={ep.key}
                  className={`glass-card rounded-[var(--alpine-panel-radius)] overflow-hidden transition-all ${
                    ep.category === 'Main' && ep.inMaintenanceMode
                      ? 'border-emerald-400/45'
                      : isComplete
                        ? 'border-[#b3dca2]/45'
                        : 'border-[var(--alpine-line)]'
                  }`}
                >
                  {/* Card Header */}
                  <div className="p-4 sm:p-5 pb-3.5 border-b border-[var(--alpine-line)]/70 flex flex-col gap-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${
                              ep.category === 'Main'
                                ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/40'
                                : 'bg-[var(--alpine-tint)]/50 text-[var(--alpine-muted)] border-[var(--alpine-line)]'
                            }`}
                          >
                            {ep.category}
                          </span>
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[var(--alpine-input)] text-[var(--alpine-muted)] border border-[var(--alpine-line)]/60">
                            {ep.loadMode}
                          </span>
                          <span className="font-tabular text-[11px] text-[var(--alpine-accent)] font-semibold">
                            Target: {ep.plannedTargetLabel}
                          </span>
                          {ep.isTargetOverridden && (
                            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45">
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
                                className="underline hover:text-white cursor-pointer"
                              >
                                Reset
                              </button>
                            </span>
                          )}
                          {ep.isSessionSwap ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-200 border border-violet-400/35">
                              Today only · Planned: {ep.plannedExerciseName}
                            </span>
                          ) : (
                            ep.isSwapped && (
                              <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/35">
                                Swapped · Default: {ep.baseExerciseName}
                              </span>
                            )
                          )}
                          {ep.category === 'Main' &&
                            ep.goalWeightLb !== null &&
                            (ep.inMaintenanceMode ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-[#b3dca2] border border-[#b3dca2]/45">
                                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                                Maintaining ✓ · {ep.maintenanceRepRangeLabel}
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-[var(--alpine-tint)]/55 text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/35">
                                Goal: {ep.maintenanceRepRangeLabel}
                              </span>
                            ))}
                        </div>
                        <h4 className="font-display font-bold text-white text-lg leading-snug break-words">
                          {isExtra ? ep.exerciseName : (
                            <label className="relative inline-flex max-w-full items-center gap-2 min-h-[44px] rounded-md focus-within:ring-2 focus-within:ring-[var(--alpine-accent)]">
                              <span className="min-w-0">{ep.exerciseName}</span>
                              <ChevronDown className="size-5 shrink-0 text-[var(--alpine-accent)]" aria-hidden="true" />
                              <select
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer text-base"
                                aria-label={`Swap ${ep.exerciseName} for this workout at ${activeSession.gym}`}
                                value={ep.activeVariationId}
                                onChange={(event) => selectVariation(event.target.value)}
                              >
                                <option value={ep.activeVariationId}>{ep.exerciseName}</option>
                                {alternatives.map((v) => (
                                  <option key={v.id} value={v.id}>{v.name}</option>
                                ))}
                                <option value="more">More swap options…</option>
                              </select>
                            </label>
                          )}
                        </h4>
                        {ep.effortEfficiencyProgress && (
                          <div className="mt-1 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-teal-500/20 text-teal-100 border border-teal-400/35 text-[10px] font-semibold font-tabular">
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
                                <Trophy className="w-3 h-3" aria-hidden="true" />
                                {r.label}
                              </span>
                            ))}
                          </div>
                        )}
                        {ep.increaseThresholdLabel && (
                          <div className="mt-1 text-[11px] text-[var(--alpine-text)] leading-snug">
                            <span className="text-[var(--alpine-muted)]">Progress:</span>{' '}
                            <span className="font-tabular">{ep.increaseThresholdLabel}</span>
                          </div>
                        )}
                        <div className="mt-1 text-[11px] font-tabular leading-snug">
                          {ep.previousComparable ? (
                            <span className="text-[var(--alpine-muted)]">
                              Last (
                              {ep.previousComparable.blockName
                                ? `${ep.previousComparable.blockName} · `
                                : ''}
                              {ep.previousComparable.dateLabel} ·{' '}
                              {weekLabel(ep.previousComparable.week)}
                              ):{' '}
                              <strong className="text-[var(--alpine-text)]">
                                {isBw
                                  ? `BW × ${ep.previousComparable.finalReps}`
                                  : `${fmtLb(ep.previousComparable.finalLb)} lb × ${ep.previousComparable.finalReps}`}
                              </strong>{' '}
                              @ RPE {ep.previousComparable.finalRpe}
                              {ep.previousComparable.finalRpeSource === 'estimated' && (
                                <span className="text-[#eaca9f]"> (est.)</span>
                              )}
                            </span>
                          ) : ep.isSessionSwap ? (
                            <span className="text-violet-200">
                              One-day swap — does not change planned progression history
                            </span>
                          ) : (
                            <span className="text-[var(--alpine-muted)]">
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
                              onClick={() => setSelection(null)}
                              aria-label={`Collapse ${ep.exerciseName}`}
                              title="Collapse completed exercise"
                              className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/60 hover:bg-[var(--alpine-tint)] text-[var(--alpine-muted)] border border-[var(--alpine-line)] cursor-pointer"
                            >
                              <ChevronUp className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>
                        <span className="font-tabular text-xs font-semibold text-[var(--alpine-muted)]">
                          {ep.completedSets}/{ep.totalSets} sets
                        </span>
                      </div>
                    </div>

                    {/* Telemetry Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-3 text-xs font-tabular">
                        {!isBw && (
                          <span className="text-[var(--alpine-muted)]">
                            Top:{' '}
                            <strong className="text-[var(--alpine-text)]">
                              {ep.planTopLb !== null ? `${fmtNum(ep.planTopLb, 1)} lb` : 'Set load'}
                            </strong>
                          </span>
                        )}
                        {/* On a one-day no-rack swap, "next" is the planned lift's weight, not this one's */}
                        {shouldShowNextTarget(ep) && ep.nextRegularTarget && (
                          <span className="text-[var(--alpine-muted)] flex flex-wrap items-center gap-1.5">
                            <span>
                              Next
                              {ep.nextRegularTarget.weekLabel
                                ? ` (${ep.nextRegularTarget.weekLabel})`
                                : ''}
                              :{' '}
                              <strong className="text-[var(--alpine-accent)]">
                                {ep.nextRegularTarget.label}
                              </strong>
                            </span>
                            {ep.nextRegularTarget.isOverridden && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-[#eaca9f]/45 text-[9px] font-bold uppercase">
                                Custom
                              </span>
                            )}
                            {ep.nextRegularTarget.isOverridden && (
                              <span className="text-[10px] text-[var(--alpine-muted)]">
                                Calc: {ep.nextRegularTarget.calculatedLabel}
                              </span>
                            )}
                            {renderNextTargetActions(ep, true)}
                          </span>
                        )}
                        {ep.tracksE1rm && ep.bestE1rmLb !== null && (
                          <span className="px-2 py-0.5 rounded-md bg-lime-500/15 text-[#b3dca2] border border-[#b3dca2]/40 font-semibold">
                            e1RM {fmtNum(ep.bestE1rmLb, 1)} lb
                          </span>
                        )}
                        {ep.volumeLbReps !== null && ep.volumeLbReps > 0 && (
                          <span className="text-[var(--alpine-muted)]">
                            Vol{' '}
                            <strong className="text-[var(--alpine-text)]">
                              {Math.round(ep.volumeLbReps).toLocaleString()}
                            </strong>
                          </span>
                        )}
                      </div>

                      <details className="w-full">
                        <summary className="text-[var(--alpine-accent)]">Exercise options</summary>
                        <div className="flex flex-wrap items-center gap-2">
                          {isExtra && !ep.notes && ep.sets.every(s =>
                            s.actualLb === null && s.actualReps === null && s.rpe === null && !s.notes
                          ) && (
                            <button
                              type="button"
                              className="min-h-[44px] px-3 text-sm text-[var(--alpine-accent)] cursor-pointer"
                              onClick={() => {
                                const addedSets = { ...activeSession.addedSets };
                                delete addedSets[ep.exerciseId];
                                onUpdateSession(activeSession.key, {
                                  addedExercises: extras.filter(entry => entry !== extraFor(ep)),
                                  addedSets,
                                  lastExercise: '',
                                });
                                setSelection(null);
                              }}
                            >
                              Remove exercise
                            </button>
                          )}
                          {ep.isSessionSwap && (
                            <button
                              type="button"
                              onClick={() => onRevertSessionSwap(week, day, ep.exerciseId)}
                              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 text-xs font-semibold border border-violet-400/35 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                              Revert
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleFillExercisePlanned(ep)}
                            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/75 hover:bg-[var(--alpine-tint)] text-[var(--alpine-accent)] text-xs font-semibold border border-[var(--alpine-accent)]/40 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                            Fill Plan
                          </button>
                        </div>
                        <label className="flex flex-wrap gap-2 items-center text-sm text-[var(--alpine-muted)] mt-2">
                          Rest duration
                          <select
                            className="control-input px-3"
                            value={restOverride(ep) ?? ''}
                            onChange={(e) =>
                              saveRestOverride(ep, Number(e.target.value) || null)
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
                                restOverride(ep),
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
                      <div className="text-xs leading-snug text-[var(--alpine-muted)] space-y-0.5">
                        <p>{ep.decisionReason}</p>
                        {shouldShowNextTarget(ep) &&
                          ep.nextRegularTarget?.interveningPrescriptionLabel && (
                            <p className="font-tabular text-[#eaca9f]">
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
                      <div className="mt-1 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/60 border border-[var(--alpine-accent)]/35 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="px-1.5 py-0.5 rounded bg-[var(--alpine-accent)]/20 text-[var(--alpine-accent)] border border-[var(--alpine-accent)]/40 text-[9px] font-bold uppercase tracking-wider">
                            Provisional
                          </span>
                          <span className="text-[var(--alpine-text)] font-tabular">
                            {ep.liveFeedback.remainingPlannedSets}{' '}
                            {ep.liveFeedback.remainingPlannedSets === 1 ? 'set' : 'sets'} left
                            {ep.liveFeedback.nextSetLabel
                              ? ` · Next ${ep.liveFeedback.nextSetLabel}`
                              : ''}
                          </span>
                        </div>
                        {ep.liveFeedback.latestDeltaLabel && (
                          <span className="font-tabular text-[var(--alpine-accent)] font-semibold">
                            Last: {ep.liveFeedback.latestDeltaLabel}
                          </span>
                        )}
                      </div>
                    )}

                    {!inWorkout &&
                      !rest.running &&
                      !rest.ownerKey &&
                      ep === current &&
                      renderRestTimer(ep)}

                    {!ep.isAvailableAtGym && (
                      <div className="mt-1 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-amber-500/12 border border-[#eaca9f]/45 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#eaca9f]">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0" aria-hidden="true" />
                          Not available at <strong>{activeSession.gym}</strong> gym
                        </span>
                        <button
                          type="button"
                          hidden={isExtra}
                          onClick={() => onOpenSwapModal(ep.exerciseId, week, day)}
                          className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] font-bold border border-[#eaca9f]/45 cursor-pointer"
                        >
                          Swap for {activeSession.gym}
                        </button>
                      </div>
                    )}

                    {renderRpeConfirmBanner(ep, 'mt-1')}
                    {renderRepeatedDifficultyBanner(ep, 'mt-1')}
                    {renderPlateauBanner(ep, 'mt-1')}

                    {ep.noRackNote && (
                      <div className="mt-1 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/55 border border-[var(--alpine-accent)]/35 flex items-start gap-1.5 text-[11px] text-[var(--alpine-text)]">
                        <ShieldAlert className="w-3.5 h-3.5 text-[var(--alpine-accent)] shrink-0 mt-px" aria-hidden="true" />
                        <span>{ep.noRackNote}</span>
                      </div>
                    )}

                    {ep.noRackWarning && (
                      <div
                        role="status"
                        className="mt-1 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-amber-500/12 border border-[#eaca9f]/45 flex items-start gap-1.5 text-[11px] text-[#eaca9f]"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0 mt-px" aria-hidden="true" />
                        <span>{ep.noRackWarning}</span>
                      </div>
                    )}

                    {ep.dbRackWarning && (
                      <div className="mt-1 px-3 py-2 rounded-[var(--alpine-control-radius)] bg-amber-500/12 border border-[#eaca9f]/40 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#eaca9f]">
                        <span className="inline-flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-[#eaca9f] shrink-0" aria-hidden="true" />
                          {ep.dbRackWarning}
                        </span>
                        <button
                          type="button"
                          hidden={isExtra}
                          onClick={() => onOpenSwapModal(ep.exerciseId, week, day)}
                          className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] font-semibold border border-[#eaca9f]/40 cursor-pointer"
                        >
                          Swap
                        </button>
                      </div>
                    )}
                  </div>

                  {activeSet && (
                    <div className="px-4 py-3 bg-[var(--alpine-tint)]/65 text-sm text-[var(--alpine-text)]">
                      Current set {activeSet.setNumber} target · {ep.loadMode}
                      <strong className="block text-2xl font-bold font-tabular text-[var(--alpine-accent)]">
                        {formatTargetLabel(ep.loadMode, activeSet.planLb, activeSet.planReps ?? 0)}
                      </strong>
                      <div>
                        Final goal ·{' '}
                        {formatTargetLabel(ep.loadMode, ep.planTopLb, ep.targetFinalReps)}
                      </div>
                      <div className="text-[var(--alpine-muted)]">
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
                  <div className="divide-y divide-[var(--alpine-line)]/65">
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
                            setSelection(ep.key);

                            onUpdateSet(sl.key, patch);
                          }}
                          onLogSet={(rpe, confirmRpe) => handleQuickLogSet(ep, sl, rpe, confirmRpe)}
                          onTypedSetLogged={() => handleTypedSetLogged(ep, sl.rpe)}
                          onConfirmRpe={() => handleConfirmSetRpe(sl)}
                          onRemove={
                            sl.isAdded ? () => handleRemoveAddedSet(ep, sl.setNumber) : undefined
                          }
                        />
                      ))}
                    <div className="p-2.5">
                      {canAddSet ? (
                        <button
                          type="button"
                          onClick={() => handleAddSet(ep)}
                          aria-label={`Add set to ${ep.exerciseName}`}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-[var(--alpine-control-radius)] border border-dashed border-[var(--alpine-line)] hover:border-[var(--alpine-accent)]/60 text-xs font-semibold text-[var(--alpine-muted)] hover:text-[var(--alpine-accent)] cursor-pointer"
                        >
                          <Plus className="w-4 h-4" aria-hidden="true" />
                          Add set
                        </button>
                      ) : (
                        <p className="py-2 text-center text-[11px] text-[var(--alpine-muted)]">
                          {MAX_SETS_PER_EXERCISE} sets is the most for one exercise.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Exercise Note Footer */}
                  <div className="px-4 py-2.5 bg-[var(--alpine-input)]/35 border-t border-[var(--alpine-line)]/60">
                    <button
                      type="button"
                      onClick={() => setExpandedNotes((prev) => ({ ...prev, [ep.key]: !noteOpen }))}
                      className="flex items-center gap-1.5 text-xs text-[var(--alpine-muted)] hover:text-[var(--alpine-text)] cursor-pointer"
                    >
                      {noteOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      {ep.notes ? 'Exercise note' : 'Add exercise note'}
                    </button>
                    {noteOpen && (
                      <input
                        type="text"
                        placeholder="Tempo, machine setting, pain check, substitution..."
                        value={ep.notes}
                        onChange={(e) => onUpdateExerciseNote(ep.key, e.target.value)}
                        className="mt-2 w-full h-11 px-3 alpine-field"
                      />
                    )}
                  </div>
                </div>
              );
            })}
            {!unavailable && choices.size > 0 && (
              <label className="alpine-exercise-row relative justify-center text-[var(--alpine-accent)] font-semibold focus-within:ring-2">
                + Add Exercise
                <select
                  aria-label={`Add Exercise at ${activeSession.gym}`}
                  className="absolute inset-0 h-full w-full opacity-0 cursor-pointer text-base"
                  value=""
                  onChange={event => addExercise(event.target.value)}
                >
                  <option value="" disabled>Choose an exercise at {activeSession.gym}</option>
                  {groups.map(({ label, options }) => options.length > 0 && (
                    <optgroup key={label} label={label}>
                      {options.map(({ id, name }) => (
                        <option key={id} value={id}>{name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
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
          if (!cardioComplete && activeSession.planMin > 0) {
            setSelection('cardio');
            requestAnimationFrame(() =>
              document.querySelector<HTMLInputElement>('#cardio input')?.focus()
            );
          } else if (firstLift) jump(firstLift);
        }}
      />
    </div>
  );
}
