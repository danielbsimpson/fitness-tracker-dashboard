import { fmtLb, fmtNum } from './format';
import {
  BASELINE_EXERCISES,
  TRAINING_EXERCISES,
  REBUILD_EXERCISES,
  EXERCISE_TEMPLATES,
  TREADMILL_TEST_WEEKS,
} from '../data/templateData';
import { exerciseOptions, extraSlotId, getVariationsForSlot, resolveVariationSelection } from '../data/exerciseVariations';
import {
  getMacroPhase,
  getPhaseRhrRange,
  getPhaseTreadmillDropBpm,
  getPhaseVo2Target,
} from '../data/longTermRoadmap';
import {
  APT_DB_GAP_LOW_LB,
  APT_DB_MAX_LB,
  NO_EQUIPMENT_CAP,
  clampToEquipmentCap,
  getApartmentDbRackWarning,
  getNoRackLimitLb,
  getNoRackNote,
  getNoRackWarning,
  isVariationAvailableAtGym,
  resolveEquipmentCap,
  stepDownLoadable,
  stepUpLoadable,
  validateTargetOverride,
} from './gymRules';
import {
  CALENDAR_DAYS,
  FIRST_DAY_INDEX,
  describeWeek,
  getBreakSlots,
  getTimeline,
  getWeekSessionTemplates,
  isRebuildWeek,
  getWorkoutSlots,
  lastDayIndex,
  weekAtDayIndex,
  weekKey,
  weekLabel,
  weekName,
} from './schedule';
import type {
  CalendarDay,
  CarriedLoad,
  ComparableSetSnapshot,
  ComputeWorkbookOptions,
  ComputedDashboard,
  ComputedExercisePlan,
  ComputedGarminDay,
  ComputedHrZones,
  ComputedReassessReview,
  ComputedSession,
  ComputedSessionRecap,
  ComputedSetLog,
  ComputedTreadmillTest,
  ComputedWeeklyMetric,
  ComputedWorkbook,
  DayOfWeek,
  DifficultySessionEvidence,
  EffortEfficiencyProgress,
  ExerciseLiveFeedback,
  ExerciseTemplate,
  GlobalAssumptions,
  GoalTrendForecast,
  GoalTrendForecastSourceSession,
  HighFatigueAdjustmentOption,
  IntervalProtocol,
  IntervalStep,
  LoadMode,
  MultiBlockWorkbookState,
  NextTargetOverride,
  NextTargetSummary,
  PersonalRecord,
  Phase,
  PlateauReview,
  PlateauSessionEvidence,
  PreviousComparableExercise,
  ProgressionAction,
  ReassessBig3Progression,
  ReassessExerciseComparison,
  ReassessFlaggedExercise,
  RecoveryMetricSnapshot,
  RepeatedDifficultyReview,
  ResumeSetTarget,
  RpeSource,
  SessionRecapExerciseSummary,
  SessionRecoveryContext,
  SetComparisonDelta,
  SetStatus,
  SetValidationErrors,
  TrainingBlock,
  TrainingState,
} from './types';

export function excelRound(value: number, decimals = 0): number {
  const factor = Math.pow(10, decimals);
  const shifted = value * factor;
  // Match Excel half-away-from-zero behavior
  const rounded =
    shifted >= 0
      ? Math.floor(shifted + 0.5 + 1e-12)
      : -Math.floor(-shifted + 0.5 + 1e-12);
  return rounded / factor;
}

export function roundToIncrement(value: number, increment: number): number {
  return excelRound(value / increment, 0) * increment;
}

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseUtcDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt;
}

export function addUtcDays(iso: string, offsetDays: number): Date | null {
  const base = parseUtcDate(iso);
  if (!base) return null;
  return new Date(base.getTime() + offsetDays * 86_400_000);
}

export function formatIsoUtc(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDayMonthLabel(dt: Date | null): string {
  if (!dt) return '';
  return `${DAY_SHORT[dt.getUTCDay()]} ${dt.getUTCMonth() + 1}/${dt.getUTCDate()}`;
}

export function formatShortDate(dt: Date | null): string {
  if (!dt) return '';
  const yy = String(dt.getUTCFullYear()).slice(-2);
  return `${dt.getUTCMonth() + 1}/${dt.getUTCDate()}/${yy}`;
}

export function formatMonthDayLabel(dt: Date | null): string {
  if (!dt) return '';
  return `${MONTH_SHORT[dt.getUTCMonth()]} ${dt.getUTCDate()}`;
}

export function sessionKey(week: number, day: DayOfWeek): string {
  return `${weekKey(week)}-${day}`;
}

export function exercisePlanKey(week: number, exerciseId: string): string {
  return `${weekKey(week)}-${exerciseId}`;
}

export function setLogKey(
  week: number,
  exerciseId: string,
  setNumber: number
): string {
  return `${weekKey(week)}-${exerciseId}-s${setNumber}`;
}

export function computeHrZones(a: GlobalAssumptions): ComputedHrZones {
  const estimatedMaxHr = excelRound(208 - 0.7 * a.age, 0);
  const activeMaxHr =
    a.maxHrOverride !== null && Number.isFinite(a.maxHrOverride)
      ? a.maxHrOverride
      : estimatedMaxHr;
  const aerobicLow = excelRound(
    a.baselineRhr + (activeMaxHr - a.baselineRhr) * a.aerobicLowerHrr,
    0
  );
  const aerobicHigh = excelRound(
    a.baselineRhr + (activeMaxHr - a.baselineRhr) * a.aerobicUpperHrr,
    0
  );
  const thresholdLow = excelRound(activeMaxHr * 0.82, 0);
  const thresholdHigh = excelRound(activeMaxHr * 0.88, 0);
  const intervalLow = excelRound(activeMaxHr * a.intervalLowerPctMax, 0);
  const intervalHigh = excelRound(activeMaxHr * a.intervalUpperPctMax, 0);
  const rawRecoveryHigh = aerobicLow - 1;
  const rawRecoveryLow = excelRound(
    a.baselineRhr + (activeMaxHr - a.baselineRhr) * Math.max(0.4, a.aerobicLowerHrr - 0.1),
    0
  );
  const recoveryHigh = Math.max(a.baselineRhr + 10, rawRecoveryHigh);
  const recoveryLow = Math.max(a.baselineRhr + 5, Math.min(recoveryHigh - 5, rawRecoveryLow));
  return {
    estimatedMaxHr,
    activeMaxHr,
    aerobicLow,
    aerobicHigh,
    thresholdLow,
    thresholdHigh,
    intervalLow,
    intervalHigh,
    recoveryLow,
    recoveryHigh,
  };
}

function getPlanSetsAndReps(
  ex: ExerciseTemplate,
  phase: Phase
): { planSets: number; reps: number[] } {
  if (phase === 'Warm-up') {
    const reps =
      ex.category === 'Isolation' || ex.category === 'Core'
        ? [12, 12]
        : ex.id === 'deadlift'
          ? [8, 6]
          : [10, 8];
    return { planSets: 2, reps };
  }
  if (phase === 'Introduce') {
    return { planSets: ex.setsIntro, reps: ex.repsIntro };
  }
  if (phase === 'Deload' || phase === 'Reassess') {
    return { planSets: ex.setsDeload, reps: ex.repsDeload };
  }
  return { planSets: ex.setsBuild, reps: ex.repsBuild };
}

function maxOrNull(vals: Array<number | null>): number | null {
  const valid = vals.filter((v): v is number => v !== null && Number.isFinite(v));
  return valid.length === 0 ? null : Math.max(...valid);
}

/** The most sets, planned and added, an exercise can have in one workout. */
export const MAX_SETS_PER_EXERCISE = 8;
/** Maximum allowed baseline final-set rep target. */
export const MAX_TARGET_FINAL_REPS = 50;

export function normalizeTargetFinalReps(value: unknown): number | undefined {
  return typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_TARGET_FINAL_REPS
    ? value
    : undefined;
}

export function isAllPlannedLogged(ep: ComputedExercisePlan): boolean {
  const planned = ep.sets.slice(0, ep.planSets);
  return ep.planSets > 0 && planned.length === ep.planSets && planned.every((s) => s.isLogged);
}

/** Keeps a weight at or under a limit; a null limit means none applies. */
export function formatTargetLabel(loadMode: LoadMode, lb: number | null, reps: number): string {
  if (loadMode === 'Bodyweight') return `BW × ${reps}`;
  return lb !== null ? `${fmtLb(lb)} lb × ${reps}` : `${reps} reps`;
}

function getGoalWeightForExercise(
  exerciseId: string,
  assumptions: GlobalAssumptions
): number | null {
  if (exerciseId === 'bench-press') return assumptions.benchGoalLb;
  if (exerciseId === 'back-squat') return assumptions.squatGoalLb;
  if (exerciseId === 'deadlift') return assumptions.deadliftGoalLb;
  return null;
}

function meanOfNonNull(values: Array<number | null>): number | null {
  let sum = 0;
  let count = 0;
  for (const v of values) {
    if (v !== null && Number.isFinite(v)) {
      sum += v;
      count++;
    }
  }
  return count === 0 ? null : sum / count;
}

function lastNonNull<T>(arr: T[], picker: (item: T) => number | null): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    const val = picker(arr[i]);
    if (val !== null && Number.isFinite(val)) return val;
  }
  return null;
}

function getSourceWeekForBase(week: number): number {
  if (week === 5) return 3; // Skip Deload week 4
  if (week === 9) return 7; // Skip Deload week 8
  return week - 1;
}

function matchPreviousPlannedSet(
  setNumber: number,
  planSets: number,
  prevSets: ComparableSetSnapshot[]
): ComparableSetSnapshot | null {
  if (setNumber > planSets || prevSets.length === 0) return null;
  if (setNumber === planSets) return prevSets[prevSets.length - 1];
  return setNumber <= prevSets.length - 1 ? prevSets[setNumber - 1] : null;
}

interface ComparableDifficultyRecord {
  hasDifficulty: boolean;
  autoReduced: boolean;
  evidence: DifficultySessionEvidence;
}

function isSameTargetOverride(
  a: NextTargetOverride | null | undefined,
  b: NextTargetOverride | null | undefined
): boolean {
  if (!a || !b) return false;
  return (
    a.reps === b.reps &&
    ((a.loadLb === null && b.loadLb === null) ||
      (a.loadLb !== null && b.loadLb !== null && Math.abs(a.loadLb - b.loadLb) < 1e-6))
  );
}

function makeEmptyRecoveryMetric(
  key: 'sleep' | 'hrv' | 'rhr' | 'vo2',
  label: string,
  unit: string,
  baseline: number | null = null
): RecoveryMetricSnapshot {
  return {
    key,
    label,
    unit,
    value: null,
    baseline,
    delta: null,
    dateIso: null,
    dateLabel: null,
    daysAgo: null,
    isStale: false,
  };
}

function getVariationNoRackLift(exerciseId: string, activeVariationId: string) {
  return getVariationsForSlot(exerciseId).find((v) => v.id === activeVariationId)?.noRackLift;
}

function getVariationExcludeFromBig3(exerciseId: string, activeVariationId: string): boolean {
  return Boolean(
    getVariationsForSlot(exerciseId).find((v) => v.id === activeVariationId)?.excludeFromBig3
  );
}

export function computeSuggestedLighterOverride(params: {
  targetEp: ComputedExercisePlan;
  refLoadLb: number | null;
  refReps: number;
  assumptions: GlobalAssumptions;
}): NextTargetOverride | null {
  const { targetEp, refLoadLb, refReps, assumptions } = params;
  const noRackLift = getVariationNoRackLift(targetEp.exerciseId, targetEp.activeVariationId);
  const inc = targetEp.incrementLb;

  let candidate: NextTargetOverride | null = null;
  if (targetEp.loadMode === 'Bodyweight' || !inc || inc <= 0) {
    if (refReps > 1) {
      candidate = { loadLb: null, reps: refReps - 1 };
    }
  } else {
    const cap = resolveEquipmentCap({
      gym: targetEp.gym,
      loadMode: targetEp.loadMode,
      equipment: targetEp.variationEquipment,
      name: targetEp.exerciseName,
      noRackLift,
      incrementLb: inc,
      limits: assumptions,
      referenceLb: refLoadLb,
    });
    const stepDown =
      refLoadLb !== null
        ? stepDownLoadable(refLoadLb, inc, assumptions.reduceLoadFraction, cap, roundToIncrement)
        : null;
    if (stepDown !== null) {
      candidate = { loadLb: stepDown.loadLb, reps: refReps };
    } else if (refReps > 1) {
      candidate = { loadLb: refLoadLb, reps: refReps - 1 };
    }
  }

  if (!candidate) return null;
  const check = validateTargetOverride({
    loadMode: targetEp.loadMode,
    incrementLb: inc,
    loadLb: candidate.loadLb,
    reps: candidate.reps,
    gym: targetEp.gym,
    equipment: targetEp.variationEquipment,
    name: targetEp.exerciseName,
    noRackLift,
    limits: assumptions,
  });
  return check.valid ? check.normalized : null;
}

function buildComparableSessionEvidence(params: {
  blockId?: string;
  blockName?: string;
  week: number;
  dateIso: string;
  dateLabel: string;
  loadMode: LoadMode;
  finalLb: number | null;
  finalReps: number;
  finalRpe: number;
  finalRpeSource: RpeSource;
  issues: string[];
}): DifficultySessionEvidence {
  const {
    blockId,
    blockName,
    week,
    dateIso,
    dateLabel,
    loadMode,
    finalLb,
    finalReps,
    finalRpe,
    finalRpeSource,
    issues,
  } = params;
  const isBw = loadMode === 'Bodyweight';
  const wkLabel = blockName ? `${blockName} · ${weekLabel(week)}` : weekLabel(week);
  const finalSummaryLabel = formatTargetLabel(loadMode, isBw ? null : finalLb, finalReps);
  return {
    ...(blockId ? { blockId } : {}),
    ...(blockName ? { blockName } : {}),
    week,
    weekLabel: wkLabel,
    dateIso,
    dateLabel,
    finalLb: isBw ? null : finalLb,
    finalReps,
    finalRpe,
    finalRpeSource,
    issues,
    summary: `${wkLabel} (${dateLabel}): ${finalSummaryLabel} @ RPE ${finalRpe}${issues.length > 0 ? ` · ${issues.join(', ')}` : ''}`,
  };
}

function hasProgressBetween(
  prev: DifficultySessionEvidence,
  curr: DifficultySessionEvidence,
  isBodyweight: boolean
): boolean {
  const sameLoad =
    isBodyweight ||
    (prev.finalLb !== null &&
      curr.finalLb !== null &&
      Math.abs(curr.finalLb - prev.finalLb) < 1e-6);

  // 1. Higher load at equal or higher reps
  if (
    !isBodyweight &&
    prev.finalLb !== null &&
    curr.finalLb !== null &&
    curr.finalLb > prev.finalLb + 1e-6 &&
    curr.finalReps >= prev.finalReps
  ) {
    return true;
  }
  // 2. More reps at equal load
  if (sameLoad && curr.finalReps > prev.finalReps) {
    return true;
  }
  // 3. Lower confirmed RPE at equal load and >= reps
  if (
    sameLoad &&
    curr.finalReps >= prev.finalReps &&
    prev.finalRpeSource !== 'estimated' &&
    curr.finalRpeSource !== 'estimated' &&
    curr.finalRpe < prev.finalRpe - 1e-6
  ) {
    return true;
  }
  return false;
}

function deriveTargetAdjustment(
  targetEp: ComputedExercisePlan | undefined,
  assumptions: GlobalAssumptions
): {
  suggestedOverride: NextTargetOverride | null;
  suggestedLabel: string | null;
  isApplied: boolean;
  targetWeek: number | null;
  targetWeekLabel: string | null;
} {
  if (!targetEp) {
    return {
      suggestedOverride: null,
      suggestedLabel: null,
      isApplied: false,
      targetWeek: null,
      targetWeekLabel: null,
    };
  }
  const refLoadLb =
    targetEp.loadMode === 'Bodyweight'
      ? null
      : (targetEp.calculatedBaseTopLb ?? targetEp.baseTopLb);
  const refReps = targetEp.calculatedTargetFinalReps;
  const suggestedOverride = computeSuggestedLighterOverride({
    targetEp,
    refLoadLb,
    refReps,
    assumptions,
  });
  const suggestedLabel = suggestedOverride
    ? formatTargetLabel(targetEp.loadMode, suggestedOverride.loadLb, suggestedOverride.reps)
    : null;
  const isApplied = Boolean(
    targetEp.isTargetOverridden &&
      isSameTargetOverride(targetEp.targetOverride, suggestedOverride)
  );
  return {
    suggestedOverride,
    suggestedLabel,
    isApplied,
    targetWeek: targetEp.week,
    targetWeekLabel: weekLabel(targetEp.week),
  };
}

function buildPlateauReview(params: {
  history: ComparableDifficultyRecord[];
  isBodyweight: boolean;
  inMaintenanceMode: boolean;
  hasActiveRepeatedDifficulty: boolean;
  targetEp: ComputedExercisePlan | undefined;
  assumptions: GlobalAssumptions;
}): PlateauReview | null {
  const {
    history,
    isBodyweight,
    inMaintenanceMode,
    hasActiveRepeatedDifficulty,
    targetEp,
    assumptions,
  } = params;
  if (inMaintenanceMode || hasActiveRepeatedDifficulty || history.length < 3) {
    return null;
  }
  const last3 = [
    history[history.length - 3].evidence,
    history[history.length - 2].evidence,
    history[history.length - 1].evidence,
  ] as [DifficultySessionEvidence, DifficultySessionEvidence, DifficultySessionEvidence];

  // Missing evidence (estimated RPE or null load on weighted lift) suppresses plateau review
  if (
    last3.some(
      (s) => s.finalRpeSource === 'estimated' || (!isBodyweight && s.finalLb === null)
    )
  ) {
    return null;
  }

  // Any load, rep, or confirmed effort-efficiency improvement clears the plateau
  if (
    hasProgressBetween(last3[0], last3[1], isBodyweight) ||
    hasProgressBetween(last3[1], last3[2], isBodyweight) ||
    hasProgressBetween(last3[0], last3[2], isBodyweight)
  ) {
    return null;
  }

  const sessions = last3.map((s) => ({
    ...(s.blockId ? { blockId: s.blockId } : {}),
    ...(s.blockName ? { blockName: s.blockName } : {}),
    week: s.week,
    weekLabel: s.weekLabel,
    dateIso: s.dateIso,
    dateLabel: s.dateLabel,
    finalLb: s.finalLb,
    finalReps: s.finalReps,
    finalRpe: s.finalRpe,
    finalRpeSource: s.finalRpeSource,
    summary: s.summary,
  })) as [PlateauSessionEvidence, PlateauSessionEvidence, PlateauSessionEvidence];

  const adj = deriveTargetAdjustment(targetEp, assumptions);
  const canAdjust = Boolean(targetEp && targetEp.completedSets === 0);
  const reason = `No load, rep, or confirmed RPE improvement across ${sessions[0].weekLabel}, ${sessions[1].weekLabel}, and ${sessions[2].weekLabel} — consider adjusting your next target.`;

  return {
    sessions,
    suggestedOverride: adj.suggestedOverride,
    suggestedLabel: adj.suggestedLabel,
    targetWeek: adj.targetWeek,
    targetWeekLabel: adj.targetWeekLabel,
    canAdjust,
    isApplied: adj.isApplied,
    reason,
  };
}

function buildRepeatedDifficultyReview(params: {
  sessions: [DifficultySessionEvidence, DifficultySessionEvidence];
  alreadyReduced: boolean;
  targetEp: ComputedExercisePlan | undefined;
  assumptions: GlobalAssumptions;
}): RepeatedDifficultyReview {
  const { sessions, alreadyReduced, targetEp, assumptions } = params;
  const adj = alreadyReduced
    ? {
        suggestedOverride: null,
        suggestedLabel: null,
        isApplied: false,
        targetWeek: targetEp?.week ?? null,
        targetWeekLabel: targetEp ? weekLabel(targetEp.week) : null,
      }
    : deriveTargetAdjustment(targetEp, assumptions);
  const canApply = Boolean(
    !alreadyReduced && adj.suggestedOverride !== null && targetEp && targetEp.completedSets === 0
  );
  const pairLabel = `${sessions[0].weekLabel} & ${sessions[1].weekLabel}`;
  const reason = alreadyReduced
    ? `Repeated difficulty across ${pairLabel} — automatic reduction already applied; no extra reduction stacked.`
    : adj.suggestedLabel
      ? `Repeated difficulty across ${pairLabel} — review optional adjustment to ${adj.suggestedLabel}.`
      : `Repeated difficulty across ${pairLabel} — review before progressing.`;

  return {
    sessions,
    alreadyReduced,
    suggestedOverride: adj.suggestedOverride,
    suggestedLabel: adj.suggestedLabel,
    targetWeek: adj.targetWeek,
    targetWeekLabel: adj.targetWeekLabel,
    canApply,
    isApplied: adj.isApplied,
    reason,
  };
}

function computeSetComparisonDelta(params: {
  loadMode: LoadMode;
  isLogged: boolean;
  isAdded: boolean;
  hasValidationError: boolean;
  actualLb: number | null;
  actualReps: number | null;
  rpe: number | null;
  rpeSource: RpeSource | null;
  previousSet: ComparableSetSnapshot | null;
}): SetComparisonDelta | null {
  const {
    loadMode,
    isLogged,
    isAdded,
    hasValidationError,
    actualLb,
    actualReps,
    rpe,
    rpeSource,
    previousSet,
  } = params;
  if (!isLogged || isAdded || hasValidationError || !previousSet || actualReps === null) {
    return null;
  }

  const isBw = loadMode === 'Bodyweight';
  const loadDeltaLb =
    !isBw && actualLb !== null && previousSet.actualLb !== null
      ? actualLb - previousSet.actualLb
      : null;
  const repsDelta = actualReps - previousSet.actualReps;
  const rpeDelta =
    rpe !== null &&
    rpeSource !== null &&
    rpeSource !== 'estimated' &&
    previousSet.rpeSource !== 'estimated'
      ? rpe - previousSet.rpe
      : null;

  const parts: string[] = [];
  if (loadDeltaLb !== null && Math.abs(loadDeltaLb) > 1e-6) {
    parts.push(`${loadDeltaLb > 0 ? '+' : ''}${fmtLb(loadDeltaLb)} lb`);
  }
  if (repsDelta !== 0) {
    parts.push(`${repsDelta > 0 ? '+' : ''}${repsDelta} ${Math.abs(repsDelta) === 1 ? 'rep' : 'reps'}`);
  }
  if (rpeDelta !== null && Math.abs(rpeDelta) > 1e-6) {
    parts.push(`${rpeDelta > 0 ? '+' : ''}${fmtNum(rpeDelta, 2)} RPE`);
  }

  return {
    loadDeltaLb,
    repsDelta,
    rpeDelta,
    summary: parts.length > 0 ? parts.join(' · ') : 'Matched last',
  };
}

export function findResumeTarget(
  computed: ComputedWorkbook,
  currentWeek: number,
  currentDay: DayOfWeek
): ResumeSetTarget | null {
  const isResumableSession = (s: ComputedSession) =>
    s.calendarDay !== null && s.status !== 'Done' && s.status !== 'Skipped';

  const pickTarget = (
    session: ComputedSession,
    isCurrentSession: boolean
  ): ResumeSetTarget | null => {
    if (!isResumableSession(session)) return null;
    const sessionEps = computed.exercisePlans.filter(
      (ep) => ep.week === session.week && ep.day === session.day
    );
    const hasProgress =
      session.status === 'In progress' || sessionEps.some((ep) => ep.completedSets > 0);
    if (!hasProgress) return null;

    sessionEps.sort((a,b)=>Number(b.key===session.lastExercise)-Number(a.key===session.lastExercise));
    for (const ep of sessionEps) {
      if (ep.liveFeedback.nextSetKey && ep.liveFeedback.nextSetNumber !== null) {
        return {
          week: session.week,
          day: session.day,
          exerciseId: ep.exerciseId,
          exerciseName: ep.exerciseName,
          setNumber: ep.liveFeedback.nextSetNumber,
          setKey: ep.liveFeedback.nextSetKey,
          label: `${ep.exerciseName} · ${ep.liveFeedback.nextSetLabel ?? `Set ${ep.liveFeedback.nextSetNumber}`}`,
          isCurrentSession,
        };
      }
    }
    return null;
  };

  const currentSession = computed.sessions.find(
    (s) => s.week === currentWeek && s.day === currentDay
  );
  if (currentSession) {
    const currentTarget = pickTarget(currentSession, true);
    if (currentTarget) return currentTarget;
  }

  for (const session of computed.sessions) {
    if (session.week === currentWeek && session.day === currentDay) continue;
    const target = pickTarget(session, false);
    if (target) return target;
  }

  return null;
}

export function computeWorkbook(
  state: TrainingState,
  options?: ComputeWorkbookOptions
): ComputedWorkbook {
  const assumptions = options?.priorBlocks?.length
    ? { ...state.assumptions, laterBlock: true }
    : state.assumptions;
  const hrZones = computeHrZones(assumptions);
  const timeline = getTimeline(assumptions);
  const startOffsetByWeek = new Map(timeline.map((w) => [w.id, w.startOffset]));
  const weekDate = (week: number, slot: number): Date | null =>
    addUtcDays(assumptions.week1Monday, (startOffsetByWeek.get(week) ?? 0) + slot);

  // Where each workout lands once this week's break days have pushed it back
  const planDay = (
    week: number,
    workoutOffset: number
  ): { calendarDay: CalendarDay | null; date: Date | null } => {
    const slot = getWorkoutSlots(getBreakSlots(assumptions, week))[workoutOffset] ?? null;
    return slot === null
      ? { calendarDay: null, date: null }
      : { calendarDay: CALENDAR_DAYS[slot], date: weekDate(week, slot) };
  };

  // 1. Sessions
  const sessionByWeekDay = new Map<string, ComputedSession>();
  const sessionTemplates = timeline.flatMap((w) => getWeekSessionTemplates(w.id, assumptions));
  const sessions: ComputedSession[] = sessionTemplates.map((tpl) => {
    const key = sessionKey(tpl.week, tpl.day);
    const input = state.sessionLogs[key];
    const { calendarDay, date: dt } = planDay(tpl.week, tpl.dayOffset);
    const effectiveGym = input?.gymOverride ?? tpl.gym;
    const hrLow =
      tpl.hrZoneType === 'interval'
        ? hrZones.intervalLow
        : tpl.hrZoneType === 'threshold'
          ? hrZones.thresholdLow
          : tpl.hrZoneType === 'conversational'
            ? hrZones.aerobicLow
            : hrZones.recoveryLow;
    const hrHigh =
      tpl.hrZoneType === 'interval'
        ? hrZones.intervalHigh
        : tpl.hrZoneType === 'threshold'
          ? hrZones.thresholdHigh
          : tpl.hrZoneType === 'conversational'
            ? hrZones.aerobicHigh
            : hrZones.recoveryHigh;
    const row: ComputedSession = {
      key,
      week: tpl.week,
      day: tpl.day,
      calendarDay,
      dateIso: dt ? formatIsoUtc(dt) : '',
      dateLabel: formatDayMonthLabel(dt),
      shortDate: formatShortDate(dt),
      gym: effectiveGym,
      defaultGym: tpl.gym,
      isGymOverridden: effectiveGym !== tpl.gym,
      trainingFocus: tpl.trainingFocus,
      phase: tpl.phase,
      plannedCardio: input?.cardioSwap ?? input?.plannedCardio ?? tpl.plannedCardio,
      originalCardio: input?.cardioSwap ? (input.plannedCardio ?? tpl.plannedCardio) : undefined,
      planMin: input?.planMin ?? tpl.planMin,
      intensity: tpl.intensity,
      hrZoneType: tpl.hrZoneType,
      hrLow,
      hrHigh,
      actualMin: input?.actualMin ?? null,
      actualMode: input?.actualMode ?? '',
      avgHr: input?.avgHr ?? null,
      hardMin: input?.hardMin ?? null,
      status: input?.status ?? '',
      startedAt: input?.startedAt,
      finishedAt: input?.finishedAt,
      lastExercise: input?.lastExercise,
      addedExercises: input?.addedExercises,
      addedSets: input?.addedSets,
      notes: input?.notes ?? '',
      recap: {
        completedSets: 0,
        plannedSets: 0,
        totalSets: 0,
        totalVolumeLbReps: 0,
        records: [],
        comparisons: [],
        improvements: [],
        incompleteExercises: [],
        nextTargets: [],
      },
      recovery: {
        dayIndex: null,
        dateIso: dt ? formatIsoUtc(dt) : '',
        sleep: makeEmptyRecoveryMetric('sleep', 'Sleep', 'h'),
        hrv: makeEmptyRecoveryMetric('hrv', 'HRV', 'ms'),
        rhr: makeEmptyRecoveryMetric('rhr', 'RHR', 'bpm', assumptions.baselineRhr),
        vo2: makeEmptyRecoveryMetric('vo2', 'VO2 Max', 'ml/kg/min', assumptions.baselineVo2Max),
        todayFatigue: null,
        latestFatigue: null,
        isHighFatigue: false,
        suggestedAdjustments: [],
      },
    };
    sessionByWeekDay.set(key, row);
    return row;
  });

  // 2. Exercise Plan & Set Log for W0–W12, plus any return weeks
  const exercisePlans: ComputedExercisePlan[] = [];
  const setLogs: ComputedSetLog[] = [];
  const carriedByWeekEx = new Map<string, CarriedLoad>();
  const plannedTrackKeyByWeekEx = new Map<string, string>();
  const lastComparableByTrack = new Map<string, PreviousComparableExercise>();
  const comparableHistoryByTrack = new Map<string, ComparableDifficultyRecord[]>();
  const forecastHistoryByExTrack = new Map<string, GoalTrendForecastSourceSession[]>();
  const carriedRepTargetByTrack = new Map<string, number>();
  const weightBaselineByTrack = new Map<string, number>();
  const volumeBaselineByTrack = new Map<string, number>();
  const e1rmBaselineByTrack = new Map<string, number>();
  const repsBaselineByTrackLoad = new Map<string, number>();

  // Seed comparable history, difficulty records, and PR baselines from prior blocks in training order
  // without leaking prior blocks' carried loads or rep targets into this block's exerciseConfigs.
  if (options?.priorBlocks && options.priorBlocks.length > 0) {
    const orderedPrior = [...options.priorBlocks].sort((a, b) => a.blockNumber - b.blockNumber);
    for (let bi = 0; bi < orderedPrior.length; bi++) {
      const priorBlock = orderedPrior[bi];
      const priorComputed = computeWorkbook(priorBlock.state, {
        priorBlocks: orderedPrior.slice(0, bi),
      });
      for (const ep of priorComputed.exercisePlans) {
        if (ep.calendarDay === null) continue;
        const isBw = ep.loadMode === 'Bodyweight';
        const variationIdentity =
          ep.activeVariationId === 'custom'
            ? `custom:${ep.exerciseName.trim().toLowerCase().replace(/\s+/g, ' ')}`
            : ep.activeVariationId;
        const exerciseRecordTrackKey = `${ep.exerciseId}|${variationIdentity}|${ep.loadMode}`;
        const eligibleSets = ep.sets.filter(
          (s) =>
            s.isLogged &&
            !s.hasValidationError &&
            s.actualReps !== null &&
            s.actualReps > 0 &&
            (isBw || (s.actualLb !== null && s.actualLb > 0))
        );

        // Seed PR baselines from prior block's eligible sets
        if (eligibleSets.length > 0) {
          if (!isBw) {
            const maxWt = Math.max(...eligibleSets.map((s) => s.actualLb!));
            const prevWt = weightBaselineByTrack.get(exerciseRecordTrackKey);
            if (prevWt === undefined || maxWt > prevWt) {
              weightBaselineByTrack.set(exerciseRecordTrackKey, maxWt);
            }
            const eligibleVol = eligibleSets.reduce((acc, s) => acc + (s.volumeLbReps ?? 0), 0);
            if (eligibleVol > 0) {
              const prevVol = volumeBaselineByTrack.get(exerciseRecordTrackKey);
              if (prevVol === undefined || eligibleVol > prevVol) {
                volumeBaselineByTrack.set(exerciseRecordTrackKey, eligibleVol);
              }
            }
          }
          for (const s of eligibleSets) {
            const loadToken = isBw ? 'BW' : String(s.actualLb);
            const repKey = `${exerciseRecordTrackKey}|${loadToken}`;
            const prevReps = repsBaselineByTrackLoad.get(repKey);
            if (prevReps === undefined || s.actualReps! > prevReps) {
              repsBaselineByTrackLoad.set(repKey, s.actualReps!);
            }
            if (ep.tracksE1rm && s.e1rmLb !== null) {
              const prevE1rm = e1rmBaselineByTrack.get(exerciseRecordTrackKey);
              if (prevE1rm === undefined || s.e1rmLb > prevE1rm) {
                e1rmBaselineByTrack.set(exerciseRecordTrackKey, s.e1rmLb);
              }
            }
          }
        }

        // Seed comparable regular history & repeated-difficulty records
        const isPriorRegular = ep.phase === 'Introduce' || ep.phase === 'Build';
        const plannedSets = ep.sets.slice(0, ep.planSets);
        const allPlannedLogged =
          ep.planSets > 0 && plannedSets.length === ep.planSets && plannedSets.every((s) => s.isLogged);
        if (
          isPriorRegular &&
          !ep.isSessionSwap &&
          allPlannedLogged &&
          ep.finalReps !== null &&
          ep.finalRpe !== null &&
          ep.finalRpeSource !== null
        ) {
          const snapshots: ComparableSetSnapshot[] = plannedSets.map((ps, idx) => ({
            setNumber: ps.setNumber,
            isFinalPlannedSet: idx === ep.planSets - 1,
            actualLb: ps.loadMode === 'Bodyweight' ? null : ps.actualLb,
            actualReps: ps.actualReps!,
            rpe: ps.rpe!,
            rpeSource: ps.rpeSource!,
          }));
          lastComparableByTrack.set(ep.comparableTrackKey, {
            blockId: priorBlock.id,
            blockName: priorBlock.name,
            exercisePlanKey: ep.key,
            week: ep.week,
            day: ep.day,
            calendarDay: ep.calendarDay,
            dateIso: ep.dateIso,
            dateLabel: formatDayMonthLabel(parseUtcDate(ep.dateIso)),
            shortDate: ep.shortDate,
            exerciseName: ep.exerciseName,
            loadMode: ep.loadMode,
            planSets: ep.planSets,
            finalLb: isBw ? null : ep.finalLb,
            finalReps: ep.finalReps,
            finalRpe: ep.finalRpe,
            finalRpeSource: ep.finalRpeSource,
            volumeLbReps: ep.volumeLbReps,
            sets: snapshots,
          });

          const sessionIssues: string[] = [...ep.earlierSetIssues];
          if (ep.finalReps < ep.targetFinalReps) {
            sessionIssues.push(`Final: ${ep.finalReps}/${ep.targetFinalReps} reps`);
          }
          if (ep.finalRpe >= 9 && ep.finalRpeSource !== 'estimated') {
            sessionIssues.push(`Final RPE ${ep.finalRpe}`);
          }
          const dateLabel = formatDayMonthLabel(parseUtcDate(ep.dateIso));
          const evidence = buildComparableSessionEvidence({
            blockId: priorBlock.id,
            blockName: priorBlock.name,
            week: ep.week,
            dateIso: ep.dateIso,
            dateLabel,
            loadMode: ep.loadMode,
            finalLb: isBw ? null : ep.finalLb,
            finalReps: ep.finalReps,
            finalRpe: ep.finalRpe,
            finalRpeSource: ep.finalRpeSource,
            issues: sessionIssues,
          });
          const history = comparableHistoryByTrack.get(ep.comparableTrackKey) ?? [];
          history.push({
            hasDifficulty: sessionIssues.length > 0,
            autoReduced: ep.action === 'Reduce' || ep.action === 'Reduce reps',
            evidence,
          });
          comparableHistoryByTrack.set(ep.comparableTrackKey, history);

          if (
            ep.tracksE1rm &&
            ep.loadMode === 'Total' &&
            ep.finalLb !== null &&
            ep.finalLb > 0
          ) {
            const fKey = `${ep.exerciseId}|${ep.comparableTrackKey}`;
            const fList = forecastHistoryByExTrack.get(fKey) ?? [];
            fList.push({
              blockId: priorBlock.id,
              blockName: priorBlock.name,
              week: ep.week,
              weekLabel: weekLabel(ep.week),
              dateIso: ep.dateIso,
              dateLabel,
              finalLb: ep.finalLb,
              finalReps: ep.finalReps,
              finalRpe: ep.finalRpe,
            });
            forecastHistoryByExTrack.set(fKey, fList);
          }
        }
      }
    }
  }
  const epByWeekEx = new Map<string, ComputedExercisePlan>();
  const maintenanceReachedByEx = new Set<string>();
  let globalSetCounter = 0;

  for (const { id: week, kind, trainingWeek, phase } of timeline) {
    if (kind === 'vacation') continue;
    const exercises = isRebuildWeek(week, assumptions)
      ? REBUILD_EXERCISES
      : week === 0 ? BASELINE_EXERCISES : TRAINING_EXERCISES;
    const extras: ExerciseTemplate[] = [];
    for (const session of getWeekSessionTemplates(week, assumptions)) {
      const key = sessionKey(week, session.day);
      for (const { optionId } of state.sessionLogs[key]?.addedExercises ?? []) {
        const option = exerciseOptions.get(optionId);
        const source = EXERCISE_TEMPLATES.find(t => t.id === option?.slotId);
        if (!option || !source) continue;
        extras.push({
          ...source,
          id: extraSlotId(key, optionId),
          name: option.name,
          day: session.day,
          dayOffset: session.dayOffset,
          gym: session.gym,
          loadMode: option.loadMode,
          defaultIncrementLb: option.incrementLb,
          defaultTopLoadLb: null,
          tracksE1rm: false,
        });
      }
    }
    for (const ex of [...exercises, ...extras]) {
      const config = state.exerciseConfigs[ex.id] ?? {
        loadMode: ex.loadMode,
        topLoadLb: ex.defaultTopLoadLb,
        incrementLb: ex.defaultIncrementLb,
        ratios: ex.defaultRatios,
      };
      const sk = sessionKey(week, ex.day);
      const sessionGym = sessionByWeekDay.get(sk)?.gym ?? ex.gym;

      // Resolve week-effective scheduled variation (latest entry with fromWeek <= week)
      const scheduledChanges = config.scheduledChanges ?? [];
      let activeScheduled = null as (typeof scheduledChanges)[number] | null;
      for (const ch of scheduledChanges) {
        if (ch.fromWeek <= week && (!activeScheduled || ch.fromWeek >= activeScheduled.fromWeek)) {
          activeScheduled = ch;
        }
      }

      const plannedSelection = activeScheduled
        ? { variationId: activeScheduled.variationId, customName: activeScheduled.customName }
        : { variationId: config.selectedVariationId, customName: config.customVariationName };
      const plannedVar = resolveVariationSelection(ex, plannedSelection);
      const plannedLoadMode = activeScheduled ? activeScheduled.loadMode : config.loadMode;
      const plannedInc = activeScheduled ? activeScheduled.incrementLb : config.incrementLb;
      const plannedStartingTopLb = activeScheduled
        ? (activeScheduled.topLoadLb ?? null)
        : (config.topLoadLb !== null && Number.isFinite(config.topLoadLb)
            ? config.topLoadLb
            : null);

      const sessionSwap = state.sessionLogs[sk]?.exerciseSwaps?.[ex.id];
      const isSessionSwap = sessionSwap?.kind === 'session';
      const isHistoryLocked = sessionSwap?.kind === 'history-lock';

      const resolvedVar = sessionSwap
        ? resolveVariationSelection(ex, {
            variationId: sessionSwap.variationId,
            customName: sessionSwap.customName,
          })
        : plannedVar;

      const loadMode = sessionSwap ? sessionSwap.loadMode : plannedLoadMode;
      const isBodyweight = loadMode === 'Bodyweight';
      const inc = sessionSwap ? sessionSwap.incrementLb : plannedInc;
      const ratios =
        config.ratios.length >= 3 ? config.ratios : ex.defaultRatios;
      // Floor presses, front squats, Zercher squats, and specialty swaps never count toward the goals
      const isExcludedFromBig3 = Boolean(resolvedVar.noRackLift || resolvedVar.excludeFromBig3);
      const goalWeightLb = isExcludedFromBig3
        ? null
        : getGoalWeightForExercise(ex.id, assumptions);

      const plannedTrackKey = isHistoryLocked
        ? `${resolvedVar.activeVariationId}|${loadMode}`
        : `${plannedVar.activeVariationId}|${plannedLoadMode}`;
      const trackStartTopLb = isHistoryLocked
        ? (sessionSwap?.topLoadLb ?? null)
        : plannedStartingTopLb;

      const { planSets, reps } = ex.id.startsWith('extra:')
        ? { planSets: 1, reps: [ex.targetFinalReps] }
        : getPlanSetsAndReps(ex, phase);
      const { calendarDay, date: dt } = planDay(week, ex.dayOffset);
      const dateIso = dt ? formatIsoUtc(dt) : '';
      const shortDate = formatShortDate(dt);
      const epKey = exercisePlanKey(week, ex.id);

      const noRackLimitLb = getNoRackLimitLb(resolvedVar.noRackLift, sessionGym, assumptions);

      // Compute incoming base top load along the matching variation track
      const freshStart: CarriedLoad = {
        normalLb:
          trackStartTopLb !== null && Number.isFinite(trackStartTopLb) ? trackStartTopLb : null,
        limitedLb: isHistoryLocked ? (sessionSwap?.limitedTopLoadLb ?? null) : null,
      };
      let incoming: CarriedLoad;
      const trackIsBw = isHistoryLocked ? isBodyweight : plannedLoadMode === 'Bodyweight';
      if (trackIsBw) {
        incoming = { normalLb: null, limitedLb: null };
      } else if (trainingWeek === 0 || trainingWeek === 1) {
        incoming = freshStart;
      } else {
        // A return week previews the week it leads into, which ignores it and reads the same source
        const srcWeek = getSourceWeekForBase(trainingWeek);
        const srcKey = exercisePlanKey(srcWeek, ex.id);
        // Track changed (e.g., remaining-week swap or history lock) -> start fresh
        incoming =
          plannedTrackKeyByWeekEx.get(srcKey) === plannedTrackKey
            ? (carriedByWeekEx.get(srcKey) ?? freshStart)
            : freshStart;
      }

      const activeCapBase = {
        gym: sessionGym,
        loadMode,
        equipment: resolvedVar.equipment,
        name: resolvedVar.name,
        noRackLift: resolvedVar.noRackLift,
        incrementLb: inc,
        limits: assumptions,
      };
      const activeEquipmentCap = resolveEquipmentCap({
        ...activeCapBase,
        referenceLb: isSessionSwap
          ? (sessionSwap?.topLoadLb ?? null)
          : (incoming.limitedLb ?? incoming.normalLb),
      });
      // A single-session swap carries the planned lift's weight, not its own
      const baseEquipmentCap = isSessionSwap
        ? resolveEquipmentCap({
            gym: sessionGym,
            loadMode: plannedLoadMode,
            equipment: plannedVar.equipment,
            name: plannedVar.name,
            noRackLift: plannedVar.noRackLift,
            incrementLb: plannedInc,
            limits: assumptions,
            referenceLb: incoming.limitedLb ?? incoming.normalLb,
          })
        : activeEquipmentCap;
      const isEquipmentLimited = baseEquipmentCap.kind !== 'none';
      const noRackTrackLimit = activeEquipmentCap.kind === 'no-rack' ? activeEquipmentCap.limitLb : null;

      const variationIdentity =
        resolvedVar.activeVariationId === 'custom'
          ? `custom:${resolvedVar.name.trim().toLowerCase().replace(/\s+/g, ' ')}`
          : resolvedVar.activeVariationId;
      const comparableTrackKey = `${ex.id}|${variationIdentity}|${loadMode}|${activeEquipmentCap.trackToken}`;
      const previousComparable = isSessionSwap
        ? null
        : (lastComparableByTrack.get(comparableTrackKey) ?? null);

      const isRegularWeek = kind === 'training' && (phase === 'Introduce' || phase === 'Build');
      const configBaseFinalReps =
        normalizeTargetFinalReps(config.targetFinalReps) ?? ex.targetFinalReps;
      const carriedRepTarget = isSessionSwap
        ? ex.targetFinalReps
        : (carriedRepTargetByTrack.get(comparableTrackKey) ?? configBaseFinalReps);
      const calculatedTargetFinalReps =
        isRegularWeek && !isSessionSwap
          ? carriedRepTarget
          : (reps[planSets - 1] ?? configBaseFinalReps);

      const calculatedBaseTopLb: number | null =
        isBodyweight
          ? null
          : !isEquipmentLimited
            ? incoming.normalLb
            : clampToEquipmentCap(incoming.limitedLb ?? incoming.normalLb, baseEquipmentCap);

      const rawTargetOverride =
        isRegularWeek && !isSessionSwap
          ? (state.sessionLogs[sk]?.targetOverrides?.[ex.id] ?? null)
          : null;
      const overrideValidation =
        rawTargetOverride !== null
          ? validateTargetOverride({
              loadMode,
              incrementLb: inc,
              loadLb: rawTargetOverride.loadLb,
              reps: rawTargetOverride.reps,
              gym: sessionGym,
              equipment: resolvedVar.equipment,
              name: resolvedVar.name,
              noRackLift: resolvedVar.noRackLift,
              limits: assumptions,
            })
          : null;
      const targetOverride =
        overrideValidation && overrideValidation.valid ? overrideValidation.normalized : null;
      const isTargetOverridden = targetOverride !== null;

      const baseTopLb: number | null = targetOverride
        ? targetOverride.loadLb
        : calculatedBaseTopLb;
      const effectiveTargetFinalReps = targetOverride
        ? targetOverride.reps
        : calculatedTargetFinalReps;

      const effectiveEquipmentCap =
        targetOverride && !isBodyweight
          ? resolveEquipmentCap({ ...activeCapBase, referenceLb: targetOverride.loadLb })
          : activeEquipmentCap;

      // Plan top lb (explicit single-session swap topLoadLb applies directly even on Deload)
      let planTopLb: number | null = null;
      if (isSessionSwap) {
        planTopLb =
          !isBodyweight &&
          sessionSwap?.topLoadLb !== undefined &&
          sessionSwap?.topLoadLb !== null &&
          Number.isFinite(sessionSwap.topLoadLb)
            ? sessionSwap.topLoadLb
            : null;
      } else if (!isBodyweight && baseTopLb !== null) {
        if (phase === 'Warm-up' && inc && inc > 0) {
          planTopLb = roundToIncrement(
            baseTopLb * assumptions.warmupLoadFactor,
            inc
          );
        } else if ((phase === 'Deload' || phase === 'Reassess') && inc && inc > 0) {
          planTopLb = roundToIncrement(
            baseTopLb * assumptions.deloadLoadFactor,
            inc
          );
        } else {
          planTopLb = baseTopLb;
        }
      }
      planTopLb = clampToEquipmentCap(planTopLb, effectiveEquipmentCap);

      // Single-session swaps, no-rack lifts, and specialty variations do not count toward Big 3 e1RM / milestones
      const effectiveTracksE1rm =
        !isSessionSwap && !isExcludedFromBig3 && ex.tracksE1rm && loadMode === 'Total';

      const addedSets = Math.min(
        state.sessionLogs[sk]?.addedSets?.[ex.id] ?? 0,
        MAX_SETS_PER_EXERCISE - planSets
      );
      const totalSets = planSets + addedSets;
      // 3 or 4 rows per exercise in Set Log, or more once sets are added
      const numSlots = Math.max(ex.defaultRatios.length, totalSets);
      const firstGlobalSet = globalSetCounter + 1;
      const epSets: ComputedSetLog[] = [];
      let completedSets = 0;
      let volumeSum = 0;

      // Denominator matches Excel: ratio at planSets (1-indexed); Warm-up uses [0.85, 1.0]
      const warmupRatios = [0.85, 1.0];
      const denomRatio = phase === 'Warm-up' ? 1 : (ratios[planSets - 1] ?? 1);

      for (let s = 1; s <= numSlots; s++) {
        globalSetCounter++;
        const isPlanned = s <= planSets;
        const planActive = s <= totalSets;
        const isAdded = planActive && !isPlanned;
        // An added set starts from the last planned one: as entered, or as planned until then
        const lastPlanned = epSets[planSets - 1];
        const planReps = isPlanned
          ? isRegularWeek && !isSessionSwap && s === planSets
            ? effectiveTargetFinalReps
            : (reps[s - 1] ?? null)
          : isAdded
            ? (lastPlanned.actualReps ?? lastPlanned.planReps)
            : null;
        const ratio =
          phase === 'Warm-up'
            ? (warmupRatios[s - 1] ?? 1)
            : (ratios[s - 1] ?? 1);

        let planLb: number | null = null;
        if (isAdded && !isBodyweight) {
          planLb = clampToEquipmentCap(
            lastPlanned.actualLb ?? lastPlanned.planLb,
            effectiveEquipmentCap.kind === 'no-rack' || effectiveEquipmentCap.kind === 'apt-pulley'
              ? effectiveEquipmentCap
              : NO_EQUIPMENT_CAP
          );
        } else if (
          isPlanned &&
          !isBodyweight &&
          planTopLb !== null &&
          inc &&
          inc > 0 &&
          denomRatio > 0
        ) {
          const rounded = roundToIncrement((planTopLb * ratio) / denomRatio, inc);
          planLb =
            effectiveEquipmentCap.kind === 'apt-db'
              ? clampToEquipmentCap(
                  rounded,
                  resolveEquipmentCap({ ...activeCapBase, referenceLb: rounded })
                )
              : clampToEquipmentCap(rounded, effectiveEquipmentCap);
        }

        const slKey = setLogKey(week, ex.id, s);
        const rawSet = state.setLogs[slKey];
        const actualLb = rawSet?.actualLb ?? null;
        const actualReps = rawSet?.actualReps ?? null;
        const rpe = rawSet?.rpe ?? null;
        const notes = rawSet?.notes ?? '';

        const validationErrors: SetValidationErrors = {
          actualLb: null,
          actualReps: null,
          rpe: null,
        };
        if (planActive) {
          if (!isBodyweight && actualLb !== null) {
            if (!Number.isFinite(actualLb) || actualLb <= 0) {
              validationErrors.actualLb = 'Enter a weight above 0 lb';
            }
          }
          if (actualReps !== null) {
            if (!Number.isFinite(actualReps) || actualReps < 0) {
              validationErrors.actualReps = 'Reps must be 0 or more';
            } else if (!Number.isInteger(actualReps)) {
              validationErrors.actualReps = 'Enter whole reps';
            }
          }
          if (rpe !== null) {
            if (!Number.isFinite(rpe) || rpe < 1 || rpe > 10) {
              validationErrors.rpe = 'RPE must be 1–10';
            }
          }
        }
        const hasValidationError = Boolean(
          validationErrors.actualLb || validationErrors.actualReps || validationErrors.rpe
        );

        const isValidLb =
          isBodyweight || (actualLb !== null && validationErrors.actualLb === null);
        const isValidReps = actualReps !== null && validationErrors.actualReps === null;
        const isValidRpe = rpe !== null && validationErrors.rpe === null;
        const rpeSource: RpeSource | null = !isValidRpe
          ? null
          : rawSet?.rpeSource === 'confirmed' || rawSet?.rpeSource === 'estimated'
            ? rawSet.rpeSource
            : 'legacy';
        const isRpeEstimated = rpeSource === 'estimated';

        const isLogged = planActive && !hasValidationError && isValidLb && isValidReps && isValidRpe;

        const hasAnyInput =
          actualLb !== null || actualReps !== null || rpe !== null;

        const status: SetStatus = !planActive
          ? 'Optional / off'
          : hasValidationError
            ? 'Invalid'
            : isLogged
              ? 'Logged'
              : hasAnyInput
                ? 'Incomplete'
                : '';

        const volumeLbReps =
          isLogged && !isBodyweight && actualLb !== null && actualReps !== null
            ? actualLb * actualReps
            : null;
        if (volumeLbReps !== null) {
          volumeSum += volumeLbReps;
        }
        if (isLogged) {
          completedSets++;
        }

        const e1rmLb =
          effectiveTracksE1rm &&
          isLogged &&
          actualLb !== null &&
          actualReps !== null &&
          actualReps > 0
            ? actualLb * (1 + actualReps / 30)
            : null;

        const previousSet = previousComparable
          ? matchPreviousPlannedSet(s, planSets, previousComparable.sets)
          : null;
        const comparisonDelta = computeSetComparisonDelta({
          loadMode,
          isLogged,
          isAdded,
          hasValidationError,
          actualLb,
          actualReps,
          rpe,
          rpeSource,
          previousSet,
        });

        const computedSet: ComputedSetLog = {
          key: slKey,
          exercisePlanKey: epKey,
          exerciseId: ex.id,
          exerciseName: resolvedVar.name,
          category: ex.category,
          week,
          day: ex.day,
          calendarDay,
          dateIso,
          shortDate,
          setNumber: s,
          planActive,
          isAdded,
          planLb,
          planReps,
          actualLb,
          actualReps,
          rpe,
          rpeSource,
          isRpeEstimated,
          previousSet,
          comparisonDelta,
          validationErrors,
          hasValidationError,
          isLogged,
          volumeLbReps,
          e1rmLb,
          tracksE1rm: effectiveTracksE1rm,
          loadMode,
          status,
          noRackWarning: getNoRackWarning(noRackLimitLb, loadMode, actualLb),
          notes,
          setIndexGlobal: globalSetCounter,
        };
        epSets.push(computedSet);
        setLogs.push(computedSet);
      }

      const lastGlobalSet = globalSetCounter;
      // Added sets never decide the next weight, so progression only reads the planned ones
      const plannedSetLogs = epSets.slice(0, planSets);
      const completedPlannedSets = plannedSetLogs.filter((s) => s.isLogged).length;
      const finalActiveSet = plannedSetLogs[planSets - 1];
      const finalLb =
        finalActiveSet && finalActiveSet.isLogged ? finalActiveSet.actualLb : null;
      const finalReps =
        finalActiveSet && finalActiveSet.isLogged
          ? finalActiveSet.actualReps
          : null;
      const finalRpe =
        finalActiveSet && finalActiveSet.isLogged ? finalActiveSet.rpe : null;
      const finalRpeSource =
        finalActiveSet && finalActiveSet.isLogged ? finalActiveSet.rpeSource : null;
      const finalE1rmLb =
        effectiveTracksE1rm && finalActiveSet && finalActiveSet.isLogged
          ? finalActiveSet.e1rmLb
          : null;
      const bestE1rmLb = maxOrNull([
        finalE1rmLb,
        ...epSets.filter((s) => s.isAdded).map((s) => s.e1rmLb),
      ]);

      const missedTarget =
        finalReps !== null &&
        finalRpe !== null &&
        (finalReps < effectiveTargetFinalReps || (finalRpe >= 10 && finalRpeSource !== 'estimated'));

      const earlierSetIssues: string[] = [];
      if (isRegularWeek && !isSessionSwap && completedPlannedSets === planSets) {
        for (const ps of plannedSetLogs.slice(0, Math.max(0, planSets - 1))) {
          if (ps.planReps !== null && ps.actualReps !== null && ps.actualReps < ps.planReps) {
            earlierSetIssues.push(`Set ${ps.setNumber}: ${ps.actualReps}/${ps.planReps} reps`);
          } else if (ps.rpe !== null && ps.rpe >= 10 && ps.rpeSource !== 'estimated') {
            earlierSetIssues.push(`Set ${ps.setNumber}: RPE ${ps.rpe}`);
          }
        }
      }

      const meetsMaintenance =
        effectiveTracksE1rm &&
        goalWeightLb !== null &&
        finalLb !== null &&
        finalReps !== null &&
        finalLb >= goalWeightLb &&
        finalReps >= assumptions.strengthMaintenanceMinReps;

      const finalEquipmentCap =
        !isSessionSwap && !isBodyweight
          ? resolveEquipmentCap({ ...activeCapBase, referenceLb: finalLb ?? planTopLb })
          : activeEquipmentCap;

      let needsRpeConfirmation = false;
      let heldByEarlierSet = false;
      let action: ProgressionAction = '';
      let nextBaseLb: number | null = isBodyweight ? null : baseTopLb;
      let nextTargetFinalReps =
        isRegularWeek && !isSessionSwap ? effectiveTargetFinalReps : carriedRepTarget;
      let decisionReason = '';
      const ceiling = assumptions.progressionRpeCeiling;

      if (isSessionSwap) {
        action = 'Session swap';
        nextBaseLb = baseTopLb;
        decisionReason = 'One-day swap — planned progression target stays unchanged.';
      } else if (phase === 'Warm-up') {
        action = 'Warm-up';
        nextBaseLb = baseTopLb;
        decisionReason = 'Warm-up week — working load and rep target stay unchanged.';
      } else if (phase === 'Deload' || phase === 'Reassess') {
        action = 'Deload';
        nextBaseLb = baseTopLb;
        decisionReason = `${phase} week — working load and rep target stay unchanged.`;
      } else if (completedPlannedSets === 0) {
        action = '';
        nextBaseLb = baseTopLb;
      } else if (completedPlannedSets < planSets) {
        action = 'Log all sets';
        nextBaseLb = baseTopLb;
        decisionReason = `Log remaining planned sets (${completedPlannedSets}/${planSets} done) for final recommendation.`;
      } else if (missedTarget) {
        if (isBodyweight || !inc || inc <= 0) {
          if (effectiveTargetFinalReps > 1) {
            action = 'Reduce reps';
            nextTargetFinalReps = effectiveTargetFinalReps - 1;
            decisionReason =
              finalReps! < effectiveTargetFinalReps
                ? `Missed ${effectiveTargetFinalReps}-rep target (${finalReps} reps) — lowering target to ${nextTargetFinalReps} reps.`
                : `Hit confirmed RPE ${finalRpe} — lowering target to ${nextTargetFinalReps} reps.`;
          } else {
            action = 'Repeat';
            nextTargetFinalReps = 1;
            decisionReason = 'At minimum 1-rep target — repeat 1 rep cleanly.';
          }
        } else {
          const stepDown =
            finalLb !== null
              ? stepDownLoadable(
                  finalLb,
                  inc,
                  assumptions.reduceLoadFraction,
                  finalEquipmentCap,
                  roundToIncrement
                )
              : null;
          if (stepDown !== null) {
            action = 'Reduce';
            nextBaseLb = stepDown.loadLb;
            nextTargetFinalReps = effectiveTargetFinalReps;
            const pct = Math.round(assumptions.reduceLoadFraction * 100);
            if (stepDown.roundedToSame) {
              decisionReason = `${pct}% rounded to ${fmtLb(finalLb)} lb — stepping down to loadable ${fmtLb(stepDown.loadLb)} lb.`;
            } else if (
              finalEquipmentCap.kind === 'apt-db' &&
              finalLb === APT_DB_MAX_LB &&
              stepDown.loadLb === APT_DB_GAP_LOW_LB
            ) {
              decisionReason = `55–70 lb DBs unavailable — stepping down to ${fmtLb(stepDown.loadLb)} lb.`;
            } else {
              decisionReason =
                finalReps! < effectiveTargetFinalReps
                  ? `Missed ${effectiveTargetFinalReps}-rep target (${finalReps} reps) — reducing to ${fmtLb(stepDown.loadLb)} lb.`
                  : `Hit confirmed RPE ${finalRpe} — reducing to ${fmtLb(stepDown.loadLb)} lb.`;
            }
          } else if (effectiveTargetFinalReps > 1) {
            action = 'Reduce reps';
            nextBaseLb = finalLb;
            nextTargetFinalReps = effectiveTargetFinalReps - 1;
            decisionReason = `At minimum ${fmtLb(inc)} lb load — reducing target to ${nextTargetFinalReps} reps.`;
          } else {
            action = 'Repeat';
            nextBaseLb = finalLb;
            nextTargetFinalReps = 1;
            decisionReason = `At minimum ${fmtLb(inc)} lb load and 1-rep floor — repeat ${fmtLb(finalLb)} lb × 1.`;
          }
        }
      } else if (meetsMaintenance) {
        action = 'Maintain';
        nextBaseLb = goalWeightLb;
        nextTargetFinalReps = effectiveTargetFinalReps;
        maintenanceReachedByEx.add(ex.id);
        decisionReason = `Maintaining goal (${fmtLb(goalWeightLb)} lb × ${assumptions.strengthMaintenanceMinReps}–${assumptions.strengthMaintenanceMaxReps} reps).`;
      } else if (
        finalReps !== null &&
        finalRpe !== null &&
        finalReps >= effectiveTargetFinalReps + 1 &&
        finalRpe <= ceiling &&
        earlierSetIssues.length > 0
      ) {
        heldByEarlierSet = true;
        action = 'Repeat';
        nextBaseLb = isBodyweight ? null : finalLb;
        nextTargetFinalReps = effectiveTargetFinalReps;
        decisionReason = `Held — earlier set issue (${earlierSetIssues.join(', ')}) blocked an increase; repeat ${formatTargetLabel(loadMode, nextBaseLb, nextTargetFinalReps)}.`;
      } else if (
        finalReps !== null &&
        finalRpe !== null &&
        finalReps >= effectiveTargetFinalReps + 1 &&
        finalRpe <= ceiling
      ) {
        if (finalRpeSource === 'estimated') {
          action = 'Repeat';
          needsRpeConfirmation = true;
          nextBaseLb = isBodyweight ? null : finalLb;
          decisionReason = `Hit ${finalReps} reps, but final RPE ${finalRpe} is estimated — confirm RPE ≤ ${ceiling} to progress.`;
        } else if (isBodyweight) {
          action = 'Build reps';
          nextTargetFinalReps = effectiveTargetFinalReps + 1;
          decisionReason = `Hit ${finalReps} reps @ RPE ${finalRpe} — building target to BW × ${nextTargetFinalReps}.`;
        } else {
          const goalCap = effectiveTracksE1rm ? goalWeightLb : null;
          const raised =
            finalLb !== null && inc && inc > 0
              ? stepUpLoadable(finalLb, inc, finalEquipmentCap, goalCap)
              : null;
          if (raised !== null) {
            action = 'Increase';
            nextBaseLb = raised;
            decisionReason = `Hit ${finalReps} reps @ RPE ${finalRpe} (≤ ${ceiling}) — earning ${fmtLb(raised)} lb.`;
          } else {
            action = 'Build reps';
            nextBaseLb = clampToEquipmentCap(finalLb, finalEquipmentCap);
            nextTargetFinalReps = effectiveTargetFinalReps + 1;
            const capLabel = finalEquipmentCap.reason ?? 'equipment limit';
            decisionReason = `At ${capLabel} — building to ${nextTargetFinalReps} reps at ${fmtLb(nextBaseLb)} lb.`;
          }
        }
      } else {
        action = 'Repeat';
        nextBaseLb = isBodyweight ? null : finalLb;
        if (
          finalRpeSource === 'estimated' &&
          finalReps !== null &&
          finalRpe !== null &&
          (finalReps >= effectiveTargetFinalReps + 1 || finalRpe >= 10)
        ) {
          needsRpeConfirmation = true;
          decisionReason =
            finalRpe >= 10
              ? `Final RPE ${finalRpe} is estimated — confirm effort to apply RPE-10 check.`
              : `Hit ${finalReps} reps, but final RPE ${finalRpe} is estimated — confirm RPE ≤ ${ceiling} to progress.`;
        } else if (finalReps !== null && finalReps >= effectiveTargetFinalReps + 1 && finalRpe !== null && finalRpe > ceiling) {
          decisionReason = `Hit ${finalReps} reps, but RPE ${finalRpe} exceeds ceiling ${ceiling} — repeating.`;
        } else {
          decisionReason = `Met ${effectiveTargetFinalReps}-rep target; need ${effectiveTargetFinalReps + 1}+ reps @ confirmed RPE ≤ ${ceiling} to progress.`;
        }
      }

      if (!isSessionSwap && !isBodyweight && baseEquipmentCap.kind !== 'apt-db') {
        nextBaseLb = clampToEquipmentCap(nextBaseLb, baseEquipmentCap);
      }

      plannedTrackKeyByWeekEx.set(epKey, plannedTrackKey);
      if (isSessionSwap) {
        carriedByWeekEx.set(epKey, incoming);
      } else if (!isEquipmentLimited) {
        carriedByWeekEx.set(epKey, {
          normalLb: nextBaseLb,
          limitedLb: completedPlannedSets === 0 ? incoming.limitedLb : null,
        });
      } else {
        const raisesNormal =
          incoming.normalLb === null || (nextBaseLb !== null && nextBaseLb > incoming.normalLb);
        carriedByWeekEx.set(epKey, {
          normalLb: raisesNormal ? nextBaseLb : incoming.normalLb,
          limitedLb: nextBaseLb,
        });
      }

      const inMaintenanceMode = Boolean(
        !isSessionSwap &&
          effectiveTracksE1rm &&
          goalWeightLb !== null &&
          (action === 'Maintain' ||
            maintenanceReachedByEx.has(ex.id) ||
            (baseTopLb !== null && baseTopLb >= goalWeightLb))
      );

      const plannedTargetLabel =
        phase === 'Warm-up'
          ? `${formatTargetLabel(loadMode, planTopLb, effectiveTargetFinalReps)} @ RPE 5–6`
          : formatTargetLabel(loadMode, planTopLb, effectiveTargetFinalReps);

      let increaseThresholdLabel: string | null = null;
      if (!isSessionSwap && isRegularWeek) {
        if (inMaintenanceMode && goalWeightLb !== null) {
          increaseThresholdLabel = `Maintenance goal (${assumptions.strengthMaintenanceMinReps}–${assumptions.strengthMaintenanceMaxReps} reps @ ${fmtLb(goalWeightLb)} lb)`;
        } else if (isBodyweight) {
          increaseThresholdLabel = `Earn BW × ${effectiveTargetFinalReps + 1}: ${effectiveTargetFinalReps + 1}+ reps @ confirmed RPE ≤ ${ceiling}`;
        } else if (planTopLb !== null && inc && inc > 0) {
          const previewUp = stepUpLoadable(
            planTopLb,
            inc,
            effectiveEquipmentCap,
            effectiveTracksE1rm ? goalWeightLb : null
          );
          if (previewUp !== null) {
            increaseThresholdLabel = `Earn ${fmtLb(previewUp)} lb: ${effectiveTargetFinalReps + 1}+ reps @ confirmed RPE ≤ ${ceiling}`;
          } else {
            increaseThresholdLabel = `At ${effectiveEquipmentCap.reason ?? 'equipment limit'} — earn ${effectiveTargetFinalReps + 1} reps: ${effectiveTargetFinalReps + 1}+ reps @ confirmed RPE ≤ ${ceiling}`;
          }
        } else {
          increaseThresholdLabel = `Earn +${fmtLb(inc)} lb: ${effectiveTargetFinalReps + 1}+ reps @ confirmed RPE ≤ ${ceiling}`;
        }
      }

      const isAvailableAtGym = isVariationAvailableAtGym(resolvedVar.gymFit, sessionGym);
      const dbRackWarning = getApartmentDbRackWarning(
        sessionGym,
        loadMode,
        resolvedVar.equipment,
        resolvedVar.name,
        planTopLb,
        plannedSetLogs,
        assumptions.pulleyLimitLb
      );

      const firstUnfinishedPlanned = plannedSetLogs.find((s) => !s.isLogged) ?? null;
      const latestDeltaLabel =
        [...plannedSetLogs].reverse().find((s) => s.comparisonDelta !== null)?.comparisonDelta
          ?.summary ?? null;
      const liveFeedback: ExerciseLiveFeedback = {
        remainingPlannedSets: Math.max(0, planSets - completedPlannedSets),
        nextSetNumber: firstUnfinishedPlanned?.setNumber ?? null,
        nextSetKey: firstUnfinishedPlanned?.key ?? null,
        nextSetLabel: firstUnfinishedPlanned
          ? `Set ${firstUnfinishedPlanned.setNumber}: ${
              isBodyweight
                ? `BW × ${firstUnfinishedPlanned.planReps ?? '?'}`
                : `${
                    firstUnfinishedPlanned.planLb !== null
                      ? `${fmtLb(firstUnfinishedPlanned.planLb)} lb`
                      : 'Set load'
                  } × ${firstUnfinishedPlanned.planReps ?? '?'}`
            }`
          : null,
        isProvisional: completedPlannedSets > 0 && completedPlannedSets < planSets,
        latestDeltaLabel,
      };

      const records: PersonalRecord[] = [];
      if (calendarDay !== null) {
        // PR tracks span gym caps for the same exercise variation and load mode
        const exerciseRecordTrackKey = `${ex.id}|${variationIdentity}|${loadMode}`;
        const eligibleSets = epSets.filter(
          (s) =>
            s.isLogged &&
            !s.hasValidationError &&
            s.actualReps !== null &&
            s.actualReps > 0 &&
            (isBodyweight || (s.actualLb !== null && s.actualLb > 0))
        );

        if (eligibleSets.length > 0) {
          // 1. Heaviest successful load (weighted only)
          if (!isBodyweight) {
            let bestWtSet: ComputedSetLog | null = null;
            for (const s of eligibleSets) {
              if (s.actualLb === null) continue;
              if (
                !bestWtSet ||
                s.actualLb > bestWtSet.actualLb! ||
                (s.actualLb === bestWtSet.actualLb && (s.actualReps ?? 0) > (bestWtSet.actualReps ?? 0))
              ) {
                bestWtSet = s;
              }
            }
            if (bestWtSet && bestWtSet.actualLb !== null) {
              const prevWt = weightBaselineByTrack.get(exerciseRecordTrackKey);
              if (prevWt !== undefined && bestWtSet.actualLb > prevWt) {
                records.push({
                  kind: 'weight',
                  exerciseId: ex.id,
                  exerciseName: resolvedVar.name,
                  setNumber: bestWtSet.setNumber,
                  label: `PR Weight: ${fmtLb(bestWtSet.actualLb)} lb`,
                  value: bestWtSet.actualLb,
                  previousValue: prevWt,
                  unit: 'lb',
                  loadLb: bestWtSet.actualLb,
                  reps: bestWtSet.actualReps,
                  isAddedSet: bestWtSet.isAdded,
                });
              }
              if (prevWt === undefined || bestWtSet.actualLb > prevWt) {
                weightBaselineByTrack.set(exerciseRecordTrackKey, bestWtSet.actualLb);
              }
            }
          }

          // 2. Most reps at equal load (or BW), deduplicated to heaviest load
          const bestRepsByLoad = new Map<
            string,
            { loadLb: number | null; reps: number; setNumber: number; isAdded: boolean }
          >();
          for (const s of eligibleSets) {
            const loadToken = isBodyweight ? 'BW' : String(s.actualLb);
            const cur = bestRepsByLoad.get(loadToken);
            if (!cur || (s.actualReps ?? 0) > cur.reps) {
              bestRepsByLoad.set(loadToken, {
                loadLb: isBodyweight ? null : s.actualLb,
                reps: s.actualReps!,
                setNumber: s.setNumber,
                isAdded: s.isAdded,
              });
            }
          }
          let bestRepPr: {
            loadLb: number | null;
            reps: number;
            prevReps: number;
            setNumber: number;
            isAdded: boolean;
          } | null = null;
          for (const [loadToken, cand] of bestRepsByLoad.entries()) {
            const repKey = `${exerciseRecordTrackKey}|${loadToken}`;
            const prevReps = repsBaselineByTrackLoad.get(repKey);
            if (prevReps !== undefined && cand.reps > prevReps) {
              if (
                !bestRepPr ||
                (cand.loadLb ?? 0) > (bestRepPr.loadLb ?? 0) ||
                ((cand.loadLb ?? 0) === (bestRepPr.loadLb ?? 0) && cand.reps > bestRepPr.reps)
              ) {
                bestRepPr = { ...cand, prevReps };
              }
            }
            if (prevReps === undefined || cand.reps > prevReps) {
              repsBaselineByTrackLoad.set(repKey, cand.reps);
            }
          }
          if (bestRepPr) {
            const loadDesc =
              bestRepPr.loadLb !== null ? ` @ ${fmtLb(bestRepPr.loadLb)} lb` : ' (BW)';
            records.push({
              kind: 'reps',
              exerciseId: ex.id,
              exerciseName: resolvedVar.name,
              setNumber: bestRepPr.setNumber,
              label: `PR Reps: ${bestRepPr.reps}${loadDesc}`,
              value: bestRepPr.reps,
              previousValue: bestRepPr.prevReps,
              unit: 'reps',
              loadLb: bestRepPr.loadLb,
              reps: bestRepPr.reps,
              isAddedSet: bestRepPr.isAdded,
            });
          }

          // 3. Exercise-session volume (weighted only, includes added sets)
          if (!isBodyweight) {
            const eligibleVolume = eligibleSets.reduce(
              (acc, s) => acc + (s.volumeLbReps ?? 0),
              0
            );
            if (eligibleVolume > 0) {
              const prevVol = volumeBaselineByTrack.get(exerciseRecordTrackKey);
              if (prevVol !== undefined && eligibleVolume > prevVol) {
                records.push({
                  kind: 'volume',
                  exerciseId: ex.id,
                  exerciseName: resolvedVar.name,
                  setNumber: null,
                  label: `PR Volume: ${Math.round(eligibleVolume).toLocaleString()} lb`,
                  value: eligibleVolume,
                  previousValue: prevVol,
                  unit: 'lb-reps',
                  loadLb: null,
                  reps: null,
                  isAddedSet: eligibleSets.some((s) => s.isAdded),
                });
              }
              if (prevVol === undefined || eligibleVolume > prevVol) {
                volumeBaselineByTrack.set(exerciseRecordTrackKey, eligibleVolume);
              }
            }
          }

          // 4. Eligible Big 3 e1RM (excludes swaps, no-rack, non-Big-3)
          if (effectiveTracksE1rm) {
            let bestE1rmSet: ComputedSetLog | null = null;
            for (const s of eligibleSets) {
              if (s.e1rmLb === null) continue;
              if (!bestE1rmSet || s.e1rmLb > bestE1rmSet.e1rmLb!) {
                bestE1rmSet = s;
              }
            }
            if (bestE1rmSet && bestE1rmSet.e1rmLb !== null) {
              const prevE1rm = e1rmBaselineByTrack.get(exerciseRecordTrackKey);
              if (prevE1rm !== undefined && bestE1rmSet.e1rmLb > prevE1rm + 1e-9) {
                records.push({
                  kind: 'e1rm',
                  exerciseId: ex.id,
                  exerciseName: resolvedVar.name,
                  setNumber: bestE1rmSet.setNumber,
                  label: `PR e1RM: ${excelRound(bestE1rmSet.e1rmLb, 1)} lb`,
                  value: bestE1rmSet.e1rmLb,
                  previousValue: prevE1rm,
                  unit: 'lb',
                  loadLb: bestE1rmSet.actualLb,
                  reps: bestE1rmSet.actualReps,
                  isAddedSet: bestE1rmSet.isAdded,
                });
              }
              if (prevE1rm === undefined || bestE1rmSet.e1rmLb > prevE1rm) {
                e1rmBaselineByTrack.set(exerciseRecordTrackKey, bestE1rmSet.e1rmLb);
              }
            }
          }
        }
      }

      const computedEp: ComputedExercisePlan = {
        key: epKey,
        week,
        day: ex.day,
        calendarDay,
        gym: sessionGym,
        dateIso,
        shortDate,
        phase,
        exerciseId: ex.id,
        exerciseName: resolvedVar.name,
        baseExerciseName: ex.name,
        plannedExerciseName: plannedVar.name,
        plannedVariationId: plannedVar.activeVariationId,
        activeVariationId: resolvedVar.activeVariationId,
        isSwapped: resolvedVar.isSwapped,
        isSessionSwap,
        isHistoryLocked,
        variationEquipment: resolvedVar.equipment,
        variationCue: resolvedVar.cue,
        variationGymFit: resolvedVar.gymFit,
        isAvailableAtGym,
        dbRackWarning,
        noRackNote:
          noRackTrackLimit === null
            ? null
            : getNoRackNote(planTopLb !== null && planTopLb >= noRackTrackLimit && !missedTarget),
        noRackWarning: getNoRackWarning(
          noRackLimitLb,
          loadMode,
          Math.max(...epSets.map((s) => s.actualLb ?? 0))
        ),
        goalWeightLb,
        inMaintenanceMode,
        maintenanceRepRangeLabel:
          goalWeightLb !== null
            ? `${assumptions.strengthMaintenanceMinReps}–${assumptions.strengthMaintenanceMaxReps} reps @ ${goalWeightLb} lb`
            : null,
        category: ex.category,
        loadMode,
        tracksE1rm: effectiveTracksE1rm,
        planSets,
        addedSets,
        totalSets,
        baseTopLb,
        calculatedBaseTopLb,
        carriedLoad: incoming,
        planTopLb,
        completedSets,
        finalLb,
        finalReps,
        finalRpe,
        finalRpeSource,
        needsRpeConfirmation,
        comparableTrackKey,
        previousComparable,
        liveFeedback,
        records,
        volumeLbReps: completedSets === 0 ? null : volumeSum,
        finalE1rmLb,
        bestE1rmLb,
        action,
        nextBaseLb,
        targetFinalReps: effectiveTargetFinalReps,
        calculatedTargetFinalReps,
        isTargetOverridden,
        targetOverride,
        nextTargetFinalReps,
        plannedTargetLabel,
        increaseThresholdLabel,
        nextRegularTarget: null,
        decisionReason,
        earlierSetIssues,
        heldByEarlierSet,
        repeatedDifficultyReview: null,
        effortEfficiencyProgress: null,
        plateauReview: null,
        incrementLb: inc,
        setRangeLabel: `${firstGlobalSet}–${lastGlobalSet}`,
        notes: state.exerciseNotes[epKey] ?? '',
        sets: epSets,
      };
      exercisePlans.push(computedEp);
      epByWeekEx.set(epKey, computedEp);

      const isComparableRegularSession =
        isRegularWeek &&
        !isSessionSwap &&
        calendarDay !== null &&
        planSets > 0 &&
        completedPlannedSets === planSets &&
        finalReps !== null &&
        finalRpe !== null &&
        finalRpeSource !== null;
      if (isComparableRegularSession) {
        carriedRepTargetByTrack.set(comparableTrackKey, nextTargetFinalReps);
        const snapshots: ComparableSetSnapshot[] = plannedSetLogs.map((ps, idx) => ({
          setNumber: ps.setNumber,
          isFinalPlannedSet: idx === planSets - 1,
          actualLb: ps.loadMode === 'Bodyweight' ? null : ps.actualLb,
          actualReps: ps.actualReps!,
          rpe: ps.rpe!,
          rpeSource: ps.rpeSource!,
        }));
        lastComparableByTrack.set(comparableTrackKey, {
          exercisePlanKey: epKey,
          week,
          day: ex.day,
          calendarDay,
          dateIso,
          dateLabel: formatDayMonthLabel(dt),
          shortDate,
          exerciseName: resolvedVar.name,
          loadMode,
          planSets,
          finalLb: isBodyweight ? null : finalLb,
          finalReps,
          finalRpe,
          finalRpeSource,
          volumeLbReps: completedSets === 0 ? null : volumeSum,
          sets: snapshots,
        });

        // Effort-efficiency progress: lower confirmed RPE at equal load and >= reps
        if (
          previousComparable &&
          finalRpeSource !== 'estimated' &&
          previousComparable.finalRpeSource !== 'estimated' &&
          finalReps >= previousComparable.finalReps &&
          finalRpe < previousComparable.finalRpe - 1e-6 &&
          (isBodyweight ||
            (finalLb !== null &&
              previousComparable.finalLb !== null &&
              Math.abs(finalLb - previousComparable.finalLb) < 1e-6))
        ) {
          const rpeDrop = excelRound(previousComparable.finalRpe - finalRpe, 1);
          const prevWk = previousComparable.blockName
            ? `${previousComparable.blockName} · ${weekLabel(previousComparable.week)}`
            : weekLabel(previousComparable.week);
          const loadLabel = isBodyweight ? 'BW' : `${fmtLb(finalLb)} lb`;
          const eff: EffortEfficiencyProgress = {
            previousRpe: previousComparable.finalRpe,
            currentRpe: finalRpe,
            rpeDrop,
            loadLb: isBodyweight ? null : finalLb,
            reps: finalReps,
            previousDateLabel: previousComparable.dateLabel,
            previousWeekLabel: prevWk,
            label: `Easier effort: ${loadLabel} × ${finalReps} @ RPE ${finalRpe} (-${rpeDrop} RPE vs ${prevWk})`,
          };
          computedEp.effortEfficiencyProgress = eff;
        }

        const sessionIssues: string[] = [...earlierSetIssues];
        if (finalReps < effectiveTargetFinalReps) {
          sessionIssues.push(`Final: ${finalReps}/${effectiveTargetFinalReps} reps`);
        }
        if (finalRpe >= 9 && finalRpeSource !== 'estimated') {
          sessionIssues.push(`Final RPE ${finalRpe}`);
        }
        const hasDifficulty = sessionIssues.length > 0;
        const autoReduced = action === 'Reduce' || action === 'Reduce reps';
        const evidence = buildComparableSessionEvidence({
          blockId: options?.currentBlockId,
          blockName: options?.currentBlockName,
          week,
          dateIso,
          dateLabel: formatDayMonthLabel(dt),
          loadMode,
          finalLb: isBodyweight ? null : finalLb,
          finalReps,
          finalRpe,
          finalRpeSource,
          issues: sessionIssues,
        });
        const history = comparableHistoryByTrack.get(comparableTrackKey) ?? [];
        const prevRecord = history.length > 0 ? history[history.length - 1] : null;
        history.push({ hasDifficulty, autoReduced, evidence });
        comparableHistoryByTrack.set(comparableTrackKey, history);

        if (
          effectiveTracksE1rm &&
          loadMode === 'Total' &&
          finalLb !== null &&
          finalLb > 0
        ) {
          const fKey = `${ex.id}|${comparableTrackKey}`;
          const fList = forecastHistoryByExTrack.get(fKey) ?? [];
          fList.push({
            ...(options?.currentBlockId ? { blockId: options.currentBlockId } : {}),
            ...(options?.currentBlockName ? { blockName: options.currentBlockName } : {}),
            week,
            weekLabel: weekLabel(week),
            dateIso,
            dateLabel: formatDayMonthLabel(dt),
            finalLb,
            finalReps,
            finalRpe,
          });
          forecastHistoryByExTrack.set(fKey, fList);
        }

        if (hasDifficulty && prevRecord?.hasDifficulty) {
          computedEp.repeatedDifficultyReview = buildRepeatedDifficultyReview({
            sessions: [prevRecord.evidence, evidence],
            alreadyReduced: autoReduced,
            targetEp: undefined,
            assumptions,
          });
        }

        computedEp.plateauReview = buildPlateauReview({
          history,
          isBodyweight,
          inMaintenanceMode,
          hasActiveRepeatedDifficulty: Boolean(computedEp.repeatedDifficultyReview),
          targetEp: undefined,
          assumptions,
        });
      } else if (isRegularWeek && !isSessionSwap && completedPlannedSets < planSets) {
        const history = comparableHistoryByTrack.get(comparableTrackKey) ?? [];
        if (history.length >= 2) {
          const prev2 = history[history.length - 2];
          const prev1 = history[history.length - 1];
          if (prev2.hasDifficulty && prev1.hasDifficulty) {
            computedEp.repeatedDifficultyReview = buildRepeatedDifficultyReview({
              sessions: [prev2.evidence, prev1.evidence],
              alreadyReduced: prev1.autoReduced,
              targetEp: computedEp,
              assumptions,
            });
          }
        }
        computedEp.plateauReview = buildPlateauReview({
          history,
          isBodyweight,
          inMaintenanceMode,
          hasActiveRepeatedDifficulty: Boolean(computedEp.repeatedDifficultyReview),
          targetEp: computedEp,
          assumptions,
        });
      }
    }
  }

  // Pass 2: Populate nextRegularTarget separately from any intervening lighter weeks
  for (const ep of exercisePlans) {
    const curIdx = timeline.findIndex((w) => w.id === ep.week);
    if (curIdx === -1) continue;

    const interveningLightWeeks: string[] = [];
    let firstInterveningEp: ComputedExercisePlan | undefined;
    let nextRegularWeek: (typeof timeline)[number] | null = null;

    for (let i = curIdx + 1; i < timeline.length; i++) {
      const candidate = timeline[i];
      if (candidate.phase === 'Introduce' || candidate.phase === 'Build') {
        nextRegularWeek = candidate;
        break;
      }
      const shortPhase =
        candidate.kind === 'return'
          ? 'Return Warm-up'
          : candidate.phase;
      interveningLightWeeks.push(`${weekLabel(candidate.id)} ${shortPhase}`);
      if (!firstInterveningEp && candidate.kind !== 'vacation') {
        firstInterveningEp = epByWeekEx.get(exercisePlanKey(candidate.id, ep.exerciseId));
      }
    }

    const nextRegularEp = nextRegularWeek
      ? epByWeekEx.get(exercisePlanKey(nextRegularWeek.id, ep.exerciseId))
      : undefined;
    const matchedNextWeek =
      nextRegularWeek &&
      nextRegularEp &&
      !ep.isSessionSwap &&
      nextRegularEp.comparableTrackKey === ep.comparableTrackKey
        ? nextRegularWeek
        : null;

    let interveningPrescriptionLabel: string | null = null;
    if (firstInterveningEp) {
      const wkTag =
        describeWeek(firstInterveningEp.week).kind === 'return'
          ? `${weekLabel(firstInterveningEp.week)} Return`
          : `${weekLabel(firstInterveningEp.week)} ${firstInterveningEp.phase}`;
      const rx = formatTargetLabel(
        firstInterveningEp.loadMode,
        firstInterveningEp.planTopLb,
        firstInterveningEp.targetFinalReps
      );
      interveningPrescriptionLabel = `${wkTag}: ${rx}`;
    }

    const calculatedLoadLb = ep.loadMode === 'Bodyweight' ? null : ep.nextBaseLb;
    const calculatedReps = ep.nextTargetFinalReps;
    const calculatedLabel = formatTargetLabel(ep.loadMode, calculatedLoadLb, calculatedReps);
    const activeTargetOverride =
      matchedNextWeek && nextRegularEp ? nextRegularEp.targetOverride : null;
    const isOverridden = activeTargetOverride !== null;
    const nextLoadLb = activeTargetOverride
      ? (ep.loadMode === 'Bodyweight' ? null : activeTargetOverride.loadLb)
      : calculatedLoadLb;
    const nextReps = activeTargetOverride ? activeTargetOverride.reps : calculatedReps;

    const nextSummary: NextTargetSummary = {
      week: matchedNextWeek ? matchedNextWeek.id : null,
      weekLabel: matchedNextWeek ? weekLabel(matchedNextWeek.id) : null,
      loadLb: nextLoadLb,
      reps: nextReps,
      label: formatTargetLabel(ep.loadMode, nextLoadLb, nextReps),
      calculatedLoadLb,
      calculatedReps,
      calculatedLabel,
      isOverridden,
      canAdjustNextTarget: Boolean(
        matchedNextWeek && nextRegularEp && nextRegularEp.completedSets === 0
      ),
      interveningLightWeeks,
      interveningPrescriptionLabel,
    };
    ep.nextRegularTarget = nextSummary;

    if (
      ep.repeatedDifficultyReview &&
      ep.completedSets >= ep.planSets &&
      ep.nextRegularTarget.week !== null &&
      nextRegularEp &&
      matchedNextWeek
    ) {
      ep.repeatedDifficultyReview = buildRepeatedDifficultyReview({
        sessions: ep.repeatedDifficultyReview.sessions,
        alreadyReduced: ep.repeatedDifficultyReview.alreadyReduced,
        targetEp: nextRegularEp,
        assumptions,
      });
    }

    if (
      ep.plateauReview &&
      ep.completedSets >= ep.planSets &&
      ep.nextRegularTarget.week !== null &&
      nextRegularEp &&
      matchedNextWeek
    ) {
      const adj = deriveTargetAdjustment(nextRegularEp, assumptions);
      ep.plateauReview = {
        ...ep.plateauReview,
        suggestedOverride: adj.suggestedOverride,
        suggestedLabel: adj.suggestedLabel,
        targetWeek: adj.targetWeek,
        targetWeekLabel: adj.targetWeekLabel,
        canAdjust: nextRegularEp.completedSets === 0,
        isApplied: adj.isApplied,
      };
    }
  }

  // Build session recaps after Pass 2 so nextRegularTarget and overrides are finalized
  for (const session of sessions) {
    const sEps = exercisePlans.filter(
      (ep) => ep.week === session.week && ep.day === session.day
    );
    const completedSets = sEps.reduce((acc, ep) => acc + ep.completedSets, 0);
    const plannedSets = sEps.reduce((acc, ep) => acc + ep.planSets, 0);
    const totalSets = sEps.reduce((acc, ep) => acc + ep.totalSets, 0);
    const totalVolumeLbReps = sEps.reduce((acc, ep) => acc + (ep.volumeLbReps ?? 0), 0);

    const seenRecordKeys = new Set<string>();
    const dedupedRecords: PersonalRecord[] = [];
    for (const ep of sEps) {
      for (const r of ep.records) {
        const key = `${r.exerciseId}:${r.kind}`;
        if (!seenRecordKeys.has(key)) {
          seenRecordKeys.add(key);
          dedupedRecords.push(r);
        }
      }
    }

    const toSummary = (ep: ComputedExercisePlan): SessionRecapExerciseSummary => {
      const next = ep.nextRegularTarget;
      const unloggedSetNumbers = ep.sets
        .filter((sl) => sl.planActive && !sl.isLogged)
        .map((sl) => sl.setNumber);
      const comparedSets = ep.sets.filter((sl) => !sl.isAdded && sl.comparisonDelta !== null);
      const hasImprovement = comparedSets.some(
        (sl) =>
          (sl.comparisonDelta!.loadDeltaLb ?? 0) > 0 ||
          sl.comparisonDelta!.repsDelta > 0 ||
          (sl.comparisonDelta!.rpeDelta ?? 0) < 0
      );
      const hasRegression = comparedSets.some(
        (sl) =>
          (sl.comparisonDelta!.loadDeltaLb ?? 0) < 0 ||
          sl.comparisonDelta!.repsDelta < 0 ||
          (sl.comparisonDelta!.rpeDelta ?? 0) > 0
      );

      let deltaSummary: string | null = null;
      if (comparedSets.length > 0) {
        const nonMatched = comparedSets.filter(
          (sl) => sl.comparisonDelta!.summary !== 'Matched last'
        );
        if (nonMatched.length === 0) {
          deltaSummary = 'Matched last';
        } else if (nonMatched.length === 1) {
          const only = nonMatched[0];
          deltaSummary =
            only.setNumber === ep.planSets || comparedSets.length === 1
              ? only.comparisonDelta!.summary
              : `S${only.setNumber}: ${only.comparisonDelta!.summary}`;
        } else {
          deltaSummary = nonMatched
            .map((sl) => `S${sl.setNumber}: ${sl.comparisonDelta!.summary}`)
            .join(' · ');
        }
      }

      return {
        exerciseId: ep.exerciseId,
        exerciseName: ep.exerciseName,
        completedSets: ep.completedSets,
        plannedSets: ep.planSets,
        totalSets: ep.totalSets,
        volumeLbReps: ep.volumeLbReps,
        deltaSummary,
        hasImprovement,
        hasRegression,
        isIncomplete: ep.completedSets < ep.totalSets,
        unloggedSetNumbers,
        recommendation: ep.decisionReason,
        nextTargetLabel: next?.label ?? null,
        nextTargetWeekLabel: next?.weekLabel ?? null,
        isTargetOverridden: Boolean(next?.isOverridden),
        interveningPrescriptionLabel: next?.interveningPrescriptionLabel ?? null,
        records: ep.records,
      };
    };

    const summaries = sEps.map(toSummary);
    const comparisons = summaries.filter((s) => s.deltaSummary !== null || s.records.length > 0);
    const improvements = summaries.filter((s) => s.hasImprovement || s.records.length > 0);
    const incompleteExercises = summaries.filter((s) => s.isIncomplete);
    const nextTargets = summaries.filter((s) => s.nextTargetLabel !== null);

    const recap: ComputedSessionRecap = {
      completedSets,
      plannedSets,
      totalSets,
      totalVolumeLbReps,
      records: dedupedRecords,
      comparisons,
      improvements,
      incompleteExercises,
      nextTargets,
    };
    session.recap = recap;
  }

  // 3. Garmin Daily (one row per calendar day: offsets -7..83, plus 14 days per vacation)
  const garminDays: ComputedGarminDay[] = [];
  for (let i = FIRST_DAY_INDEX; i <= lastDayIndex(timeline); i++) {
    const dt = addUtcDays(assumptions.week1Monday, i);
    const input = state.garminDaily[i];
    const rhr = input?.rhr ?? null;
    const hrv = input?.hrv ?? null;
    const vo2 = input?.vo2 ?? null;
    const sleepH = input?.sleepH ?? null;
    const bodyWtLb = input?.bodyWtLb ?? null;
    const fatigue = input?.fatigue ?? null;
    const notes = input?.notes ?? '';

    const arrLen = garminDays.length;
    const rhrWindow7 = [...garminDays.slice(Math.max(0, arrLen - 6)).map((d) => d.rhr), rhr];
    const rhrWindow28 = [...garminDays.slice(Math.max(0, arrLen - 27)).map((d) => d.rhr), rhr];
    const hrvWindow7 = [...garminDays.slice(Math.max(0, arrLen - 6)).map((d) => d.hrv), hrv];
    const hrvWindow28 = [...garminDays.slice(Math.max(0, arrLen - 27)).map((d) => d.hrv), hrv];
    const sleepWindow7 = [...garminDays.slice(Math.max(0, arrLen - 6)).map((d) => d.sleepH), sleepH];
    const sleepWindow28 = [...garminDays.slice(Math.max(0, arrLen - 27)).map((d) => d.sleepH), sleepH];
    const vo2Window7 = [...garminDays.slice(Math.max(0, arrLen - 6)).map((d) => d.vo2), vo2];

    garminDays.push({
      dayIndex: i,
      week: weekAtDayIndex(timeline, i).id,
      dateIso: dt ? formatIsoUtc(dt) : '',
      dateLabel: formatDayMonthLabel(dt),
      rhr,
      hrv,
      vo2,
      sleepH,
      bodyWtLb,
      fatigue,
      rhr7dAvg: meanOfNonNull(rhrWindow7),
      rhr28dAvg: meanOfNonNull(rhrWindow28),
      hrv7dAvg: meanOfNonNull(hrvWindow7),
      hrv28dAvg: meanOfNonNull(hrvWindow28),
      sleep7dAvg: meanOfNonNull(sleepWindow7),
      sleep28dAvg: meanOfNonNull(sleepWindow28),
      vo27dAvg: meanOfNonNull(vo2Window7),
      notes,
    });
  }

  // Build dated offline recovery context and high-fatigue review options for every session
  const garminByDateIso = new Map<string, { idx: number; row: ComputedGarminDay }>();
  garminDays.forEach((row, idx) => {
    if (row.dateIso) garminByDateIso.set(row.dateIso, { idx, row });
  });

  const buildMetricSnapshot = (
    key: 'sleep' | 'hrv' | 'rhr',
    label: string,
    unit: string,
    sessionIdx: number,
    picker: (d: ComputedGarminDay) => number | null,
    avgPicker: (d: ComputedGarminDay) => number | null,
    fallbackBaseline: number | null
  ): RecoveryMetricSnapshot => {
    let latestIdx = -1;
    for (let i = sessionIdx; i >= 0; i--) {
      if (picker(garminDays[i]) !== null) {
        latestIdx = i;
        break;
      }
    }
    if (latestIdx === -1) {
      return makeEmptyRecoveryMetric(key, label, unit, fallbackBaseline);
    }
    const latestRow = garminDays[latestIdx];
    const value = picker(latestRow)!;
    const daysAgo = garminDays[sessionIdx].dayIndex - latestRow.dayIndex;
    let nonNullInWindow = 0;
    const winStart = Math.max(0, latestIdx - 27);
    for (let i = winStart; i <= latestIdx; i++) {
      if (picker(garminDays[i]) !== null) nonNullInWindow++;
    }
    const rolling = avgPicker(latestRow);
    const baseline =
      nonNullInWindow > 1 && rolling !== null
        ? rolling
        : fallbackBaseline;
    const delta = baseline !== null ? value - baseline : null;
    return {
      key,
      label,
      unit,
      value,
      baseline,
      delta,
      dateIso: latestRow.dateIso,
      dateLabel: latestRow.dateLabel,
      daysAgo,
      isStale: daysAgo > 2,
    };
  };

  for (const session of sessions) {
    if (!session.dateIso) continue;
    const hit = garminByDateIso.get(session.dateIso);
    if (!hit) continue;
    const { idx: sIdx, row: todayRow } = hit;

    const sleep = buildMetricSnapshot(
      'sleep',
      'Sleep',
      'h',
      sIdx,
      (d) => d.sleepH,
      (d) => d.sleep28dAvg,
      null
    );
    const hrv = buildMetricSnapshot(
      'hrv',
      'HRV',
      'ms',
      sIdx,
      (d) => d.hrv,
      (d) => d.hrv28dAvg,
      null
    );
    const rhr = buildMetricSnapshot(
      'rhr',
      'RHR',
      'bpm',
      sIdx,
      (d) => d.rhr,
      (d) => d.rhr28dAvg,
      assumptions.baselineRhr
    );

    let latestVo2Idx = -1;
    let firstVo2Idx = -1;
    for (let i = 0; i <= sIdx; i++) {
      if (garminDays[i].vo2 !== null) {
        if (firstVo2Idx === -1) firstVo2Idx = i;
        latestVo2Idx = i;
      }
    }
    const vo2: RecoveryMetricSnapshot =
      latestVo2Idx === -1
        ? makeEmptyRecoveryMetric('vo2', 'VO2 Max', 'ml/kg/min', assumptions.baselineVo2Max)
        : (() => {
            const latestRow = garminDays[latestVo2Idx];
            const value = latestRow.vo2!;
            const daysAgo = garminDays[sIdx].dayIndex - latestRow.dayIndex;
            const baseline =
              assumptions.baselineVo2Max ??
              (firstVo2Idx !== -1 && firstVo2Idx < latestVo2Idx
                ? garminDays[firstVo2Idx].vo2!
                : null);
            return {
              key: 'vo2',
              label: 'VO2 Max',
              unit: 'ml/kg/min',
              value,
              baseline,
              delta: baseline !== null ? value - baseline : null,
              dateIso: latestRow.dateIso,
              dateLabel: latestRow.dateLabel,
              daysAgo,
              isStale: daysAgo > 14,
            };
          })();

    const todayFatigue =
      todayRow.fatigue !== null && Number.isFinite(todayRow.fatigue) ? todayRow.fatigue : null;
    let latestFatigue: SessionRecoveryContext['latestFatigue'] = null;
    for (let i = sIdx; i >= 0; i--) {
      const f = garminDays[i].fatigue;
      if (f !== null && Number.isFinite(f)) {
        const daysAgo = todayRow.dayIndex - garminDays[i].dayIndex;
        latestFatigue = {
          value: f,
          dateIso: garminDays[i].dateIso,
          dateLabel: garminDays[i].dateLabel,
          daysAgo,
          isStale: daysAgo > 2,
        };
        break;
      }
    }

    const isHighFatigue = todayFatigue !== null && todayFatigue >= 4 && todayFatigue <= 5;
    const suggestedAdjustments: HighFatigueAdjustmentOption[] = [];
    if (isHighFatigue && (session.phase === 'Introduce' || session.phase === 'Build')) {
      const sEps = exercisePlans.filter(
        (ep) => ep.week === session.week && ep.day === session.day
      );
      for (const ep of sEps) {
        if (ep.isSessionSwap || ep.completedSets > 0) continue;
        const refLoadLb =
          ep.loadMode === 'Bodyweight' ? null : (ep.calculatedBaseTopLb ?? ep.baseTopLb);
        const refReps = ep.calculatedTargetFinalReps;
        const suggestedOverride = computeSuggestedLighterOverride({
          targetEp: ep,
          refLoadLb,
          refReps,
          assumptions,
        });
        if (!suggestedOverride) continue;
        const isAlreadyApplied = Boolean(
          ep.isTargetOverridden &&
            isSameTargetOverride(ep.targetOverride, suggestedOverride)
        );
        suggestedAdjustments.push({
          exerciseId: ep.exerciseId,
          exerciseName: ep.exerciseName,
          currentLabel: formatTargetLabel(ep.loadMode, refLoadLb, refReps),
          suggestedOverride,
          suggestedLabel: formatTargetLabel(
            ep.loadMode,
            suggestedOverride.loadLb,
            suggestedOverride.reps
          ),
          isAlreadyApplied,
        });
      }
    }

    session.recovery = {
      dayIndex: todayRow.dayIndex,
      dateIso: session.dateIso,
      sleep,
      hrv,
      rhr,
      vo2,
      todayFatigue,
      latestFatigue,
      isHighFatigue,
      suggestedAdjustments,
    };
  }

  // 4. Treadmill Tests (7 scheduled Thursdays)
  const treadmillTests: ComputedTreadmillTest[] = [];
  let baselineTest: ComputedTreadmillTest | null = null;
  for (const week of TREADMILL_TEST_WEEKS) {
    const { calendarDay, date: dt } = planDay(week, 3); // Part of Thursday's workout
    const input = state.treadmillTests[week];
    const final5mHr = input?.final5mHr ?? null;
    const actualSpeed = input?.actualSpeed ?? null;
    const actualIncline = input?.actualIncline ?? null;
    const actualMin = input?.actualMin ?? null;

    const allFilled =
      final5mHr !== null &&
      actualSpeed !== null &&
      actualIncline !== null &&
      actualMin !== null;
    const matchedSettings: '' | 'Yes' | 'No' = !allFilled
      ? ''
      : actualSpeed === assumptions.treadmillSpeedMph &&
          actualIncline === assumptions.treadmillInclinePct &&
          actualMin === assumptions.treadmillTestMinutes
        ? 'Yes'
        : 'No';

    const row: ComputedTreadmillTest = {
      week,
      plannedDateIso: dt ? formatIsoUtc(dt) : '',
      plannedDateLabel: calendarDay === null ? 'Dropped' : formatMonthDayLabel(dt),
      actualDate: input?.actualDate ?? '',
      speedMph: assumptions.treadmillSpeedMph,
      inclinePct: assumptions.treadmillInclinePct,
      durationMin: assumptions.treadmillTestMinutes,
      final5mHr,
      rpe: input?.rpe ?? null,
      matchedSettings,
      hrVsBaseline: null,
      actualSpeed,
      actualIncline,
      actualMin,
      notes: input?.notes ?? '',
    };

    if (week === 1) {
      baselineTest = row;
    }
    if (
      matchedSettings === 'Yes' &&
      baselineTest &&
      baselineTest.matchedSettings === 'Yes' &&
      final5mHr !== null &&
      baselineTest.final5mHr !== null
    ) {
      row.hrVsBaseline = final5mHr - baselineTest.final5mHr;
    }
    treadmillTests.push(row);
  }

  const treadmillByWeek = new Map<number, ComputedTreadmillTest>();
  for (const t of treadmillTests) treadmillByWeek.set(t.week, t);

  // 5. Weekly Metrics (one row per calendar week: W0–W12 plus vacation and return weeks)
  const weeklyMetrics: ComputedWeeklyMetric[] = [];
  for (const { id: week, phase } of timeline) {
    const wSessions = sessions.filter((s) => s.week === week);
    const wEps = exercisePlans.filter((ep) => ep.week === week);
    const wGarmin = garminDays.filter((d) => d.week === week);
    const sundayGarmin = wGarmin[6];

    const sessionsDone = wSessions.filter((s) => s.status === 'Done').length;
    const sessionsDropped = wSessions.filter(
      (s) => s.calendarDay === null && s.status !== 'Done'
    ).length;
    const planMin = wSessions.reduce((acc, s) => acc + s.planMin, 0);
    const actualMins = wSessions
      .map((s) => s.actualMin)
      .filter((v): v is number => v !== null && Number.isFinite(v));
    const actualMin =
      actualMins.length === 0 ? null : actualMins.reduce((a, b) => a + b, 0);

    const setTarget = wEps.reduce(
      (sum, ep) => sum + (ep.exerciseId.startsWith('extra:') ? 0 : ep.planSets),
      0
    );
    const plannedSets = wEps.reduce((acc, ep) => acc + ep.totalSets, 0);
    const loggedSets = wEps.reduce((acc, ep) => acc + ep.completedSets, 0);
    const volumeLbReps =
      loggedSets === 0
        ? null
        : wEps.reduce((acc, ep) => acc + (ep.volumeLbReps ?? 0), 0);

    const benchE1rm = epByWeekEx.get(exercisePlanKey(week, 'bench-press'))?.bestE1rmLb ?? null;
    const squatE1rm = epByWeekEx.get(exercisePlanKey(week, 'back-squat'))?.bestE1rmLb ?? null;
    const deadliftE1rm = epByWeekEx.get(exercisePlanKey(week, 'deadlift'))?.bestE1rmLb ?? null;

    const rhrVals = wGarmin.map((d) => d.rhr);
    const rhrMean = meanOfNonNull(rhrVals);
    const rhr7dEnd = rhrMean === null ? null : sundayGarmin.rhr7dAvg;
    const rhr28dEnd = rhrMean === null ? null : sundayGarmin.rhr28dAvg;
    const hrvMean = meanOfNonNull(wGarmin.map((d) => d.hrv));
    const sleepHAvg = meanOfNonNull(wGarmin.map((d) => d.sleepH));
    const vo2Mean = meanOfNonNull(wGarmin.map((d) => d.vo2));

    const tTest = treadmillByWeek.get(week);
    const testHr =
      tTest && tTest.matchedSettings === 'Yes' ? tTest.final5mHr : null;
    const cardioCompletion =
      actualMin === null || planMin === 0 ? null : actualMin / planMin;

    const monDt = weekDate(week, 0);
    weeklyMetrics.push({
      week,
      weekStartIso: monDt ? formatIsoUtc(monDt) : '',
      weekStartLabel: formatMonthDayLabel(monDt),
      phase,
      sessionsDone,
      sessionsPlanned: wSessions.length,
      sessionsDropped,
      planMin,
      actualMin,
      setTarget,
      plannedSets,
      loggedSets,
      volumeLbReps,
      benchE1rm,
      squatE1rm,
      deadliftE1rm,
      rhrMean,
      rhr7dEnd,
      rhr28dEnd,
      hrvMean,
      sleepHAvg,
      vo2Mean,
      testHr,
      cardioCompletion,
    });
  }

  // 6. Dashboard KPIs
  const benchReported = excelRound(
    assumptions.benchBaselineWeight * (1 + assumptions.benchBaselineReps / 30),
    1
  );
  const squatReported = excelRound(
    assumptions.squatBaselineWeight * (1 + assumptions.squatBaselineReps / 30),
    1
  );
  const deadliftReported = excelRound(
    assumptions.deadliftBaselineWeight *
      (1 + assumptions.deadliftBaselineReps / 30),
    1
  );

  const benchBest = maxOrNull(weeklyMetrics.map((w) => w.benchE1rm));
  const squatBest = maxOrNull(weeklyMetrics.map((w) => w.squatE1rm));
  const deadliftBest = maxOrNull(weeklyMetrics.map((w) => w.deadliftE1rm));

  // Match Excel: LOOKUP(2, 1/('Garmin Daily'!D6:D89<>""), 'Garmin Daily'!J6:J89)
  let latestRhr7d: number | null = null;
  for (let i = garminDays.length - 1; i >= 0; i--) {
    if (garminDays[i].rhr !== null) {
      latestRhr7d = garminDays[i].rhr7dAvg;
      break;
    }
  }
  let firstLoggedVo2: number | null = null;
  let vo2ReadingCount = 0;
  for (const d of garminDays) {
    if (d.vo2 !== null && Number.isFinite(d.vo2)) {
      if (firstLoggedVo2 === null) firstLoggedVo2 = d.vo2;
      vo2ReadingCount++;
    }
  }
  const latestVo2 = lastNonNull(garminDays, (d) => d.vo2);
  const effectiveBaselineVo2 = assumptions.baselineVo2Max ?? firstLoggedVo2;
  const activeMacroBlueprint = getMacroPhase(assumptions.activeMacroPhase);
  const w1Test = treadmillByWeek.get(1);
  const baselineTreadmillHr =
    w1Test && w1Test.matchedSettings === 'Yes' ? w1Test.final5mHr : null;
  const latestTreadmillHr = lastNonNull(weeklyMetrics, (w) => w.testHr);

  const sessionsDoneTotal = weeklyMetrics.reduce((a, w) => a + w.sessionsDone, 0);
  const cardioMinDoneTotal = weeklyMetrics.reduce(
    (a, w) => a + (w.actualMin ?? 0),
    0
  );
  const cardioMinPlannedTotal = weeklyMetrics.reduce((a, w) => a + w.planMin, 0);
  const setsDoneTotal = weeklyMetrics.reduce((a, w) => a + w.loggedSets, 0);
  const setsPlannedTotal = weeklyMetrics.reduce((a, w) => a + w.plannedSets, 0);

  const qualifyingWeeks = new Map<string,Set<number>>();
  const findBestWorkingSet = (
    exerciseId: string,
    minGoalLb?: number
  ): { weightLb: number; reps: number; rpe: number | null } | null => {
    let best: { weightLb: number; reps: number; rpe: number | null } | null = null;
    for (const sl of setLogs) {
      if (
        sl.exerciseId !== exerciseId ||
        !sl.tracksE1rm ||
        !sl.isLogged ||
        sl.actualLb === null ||
        sl.actualReps === null ||
        sl.actualReps <= 0
      ) {
        continue;
      }
      if (minGoalLb !== undefined) {
        if (
          sl.actualLb < minGoalLb ||
          sl.actualReps < assumptions.strengthMaintenanceMinReps ||
          (sl.rpe !== null && sl.rpe >= 10)
        ) {
          continue;
        }
        if (!qualifyingWeeks.has(exerciseId)) qualifyingWeeks.set(exerciseId,new Set());
        qualifyingWeeks.get(exerciseId)!.add(sl.week);
      }
      if (
        !best ||
        sl.actualLb > best.weightLb ||
        (sl.actualLb === best.weightLb && sl.actualReps > best.reps)
      ) {
        best = { weightLb: sl.actualLb, reps: sl.actualReps, rpe: sl.rpe };
      }
    }
    return best;
  };

  const maintenanceRepRange = `${assumptions.strengthMaintenanceMinReps}–${assumptions.strengthMaintenanceMaxReps} reps`;
  const benchBestOverall = findBestWorkingSet('bench-press');
  const benchBestAtGoal = findBestWorkingSet('bench-press', assumptions.benchGoalLb);
  const squatBestOverall = findBestWorkingSet('back-squat');
  const squatBestAtGoal = findBestWorkingSet('back-squat', assumptions.squatGoalLb);
  const deadliftBestOverall = findBestWorkingSet('deadlift');
  const deadliftBestAtGoal = findBestWorkingSet('deadlift', assumptions.deadliftGoalLb);

  const dashboard: ComputedDashboard = {
    strengthMilestones: [
      {
        id: 'bench',
        label: 'Bench press',
        plateLabel: '2 plates',
        maintenanceRepRange,
        reportedE1rm: benchReported,
        bestLoggedE1rm: benchBest,
        bestWorkingSetOverall: benchBestOverall,
        qualifyingWeeks:Array.from(qualifyingWeeks.get('bench-press') ?? []),
        bestWorkingSetAtGoal: benchBestAtGoal,
        isMaintaining: benchBestAtGoal !== null,
        goalLb: assumptions.benchGoalLb,
        pctOfGoal:
          benchBest !== null && assumptions.benchGoalLb > 0
            ? benchBest / assumptions.benchGoalLb
            : null,
        baselineWeight: assumptions.benchBaselineWeight,
        baselineReps: assumptions.benchBaselineReps,
      },
      {
        id: 'squat',
        label: 'Squat',
        plateLabel: '3 plates',
        maintenanceRepRange,
        reportedE1rm: squatReported,
        bestLoggedE1rm: squatBest,
        bestWorkingSetOverall: squatBestOverall,
        qualifyingWeeks:Array.from(qualifyingWeeks.get('back-squat') ?? []),
        bestWorkingSetAtGoal: squatBestAtGoal,
        isMaintaining: squatBestAtGoal !== null,
        goalLb: assumptions.squatGoalLb,
        pctOfGoal:
          squatBest !== null && assumptions.squatGoalLb > 0
            ? squatBest / assumptions.squatGoalLb
            : null,
        baselineWeight: assumptions.squatBaselineWeight,
        baselineReps: assumptions.squatBaselineReps,
      },
      {
        id: 'deadlift',
        label: 'Deadlift',
        plateLabel: '3 plates',
        maintenanceRepRange,
        reportedE1rm: deadliftReported,
        bestLoggedE1rm: deadliftBest,
        bestWorkingSetOverall: deadliftBestOverall,
        qualifyingWeeks:Array.from(qualifyingWeeks.get('deadlift') ?? []),
        bestWorkingSetAtGoal: deadliftBestAtGoal,
        isMaintaining: deadliftBestAtGoal !== null,
        goalLb: assumptions.deadliftGoalLb,
        pctOfGoal:
          deadliftBest !== null && assumptions.deadliftGoalLb > 0
            ? deadliftBest / assumptions.deadliftGoalLb
            : null,
        baselineWeight: assumptions.deadliftBaselineWeight,
        baselineReps: assumptions.deadliftBaselineReps,
      },
    ],
    recoveryMilestones: [
      {
        id: 'vo2',
        label: 'VO2 max',
        unit: 'ml/kg/min',
        baseline: effectiveBaselineVo2,
        latest: latestVo2,
        target: getPhaseVo2Target(activeMacroBlueprint, assumptions, effectiveBaselineVo2),
        change:
          latestVo2 !== null &&
          (assumptions.baselineVo2Max !== null || vo2ReadingCount >= 2) &&
          effectiveBaselineVo2 !== null
            ? latestVo2 - effectiveBaselineVo2
            : null,
      },
      {
        id: 'rhr',
        label: 'Resting HR (7d mean)',
        unit: 'bpm',
        baseline: assumptions.baselineRhr,
        latest: latestRhr7d,
        target: getPhaseRhrRange(activeMacroBlueprint, assumptions).targetBpm,
        change:
          latestRhr7d !== null ? latestRhr7d - assumptions.baselineRhr : null,
      },
      {
        id: 'treadmill',
        label: 'Treadmill HR',
        unit: 'bpm',
        baseline: baselineTreadmillHr,
        latest: latestTreadmillHr,
        target:
          baselineTreadmillHr !== null
            ? baselineTreadmillHr - getPhaseTreadmillDropBpm(activeMacroBlueprint.phaseNumber)
            : null,
        change:
          latestTreadmillHr !== null && baselineTreadmillHr !== null
            ? latestTreadmillHr - baselineTreadmillHr
            : null,
      },
    ],
    adherence: {
      sessionsDone: sessionsDoneTotal,
      sessionsPlanned: sessions.length,
      sessionsDropped: weeklyMetrics.reduce((a, w) => a + w.sessionsDropped, 0),
      sessionsPct:
        sessions.length > 0 ? sessionsDoneTotal / sessions.length : 0,
      cardioMinDone: cardioMinDoneTotal,
      cardioMinPlanned: cardioMinPlannedTotal,
      cardioPct:
        cardioMinPlannedTotal > 0
          ? cardioMinDoneTotal / cardioMinPlannedTotal
          : 0,
      setsDone: setsDoneTotal,
      setsPlanned: setsPlannedTotal,
      setsPct: setsPlannedTotal > 0 ? setsDoneTotal / setsPlannedTotal : 0,
    },
  };

  // 7. Reassess Block Review & Goal Trend Forecast (#30)
  const isLoggedComparablePlan = (ep: ComputedExercisePlan): boolean => {
    const isReg = ep.phase === 'Introduce' || ep.phase === 'Build';
    const isBw = ep.loadMode === 'Bodyweight';
    return (
      isReg &&
      !ep.isSessionSwap &&
      ep.calendarDay !== null &&
      isAllPlannedLogged(ep) &&
      ep.finalReps !== null &&
      ep.finalRpe !== null &&
      ep.finalRpeSource !== null &&
      (isBw || ep.finalLb !== null)
    );
  };

  const exerciseComparisons: ReassessExerciseComparison[] = [];
  const flaggedExercises: ReassessFlaggedExercise[] = [];

  for (const ex of EXERCISE_TEMPLATES) {
    const exPlans = exercisePlans.filter((ep) => ep.exerciseId === ex.id);
    const comparableEps = exPlans.filter(isLoggedComparablePlan);
    if (comparableEps.length > 0) {
      const latestTrack = comparableEps[comparableEps.length - 1].comparableTrackKey;
      const trackEps = comparableEps.filter((ep) => ep.comparableTrackKey === latestTrack);
      const firstEp = trackEps[0];
      const latestEp = trackEps[trackEps.length - 1];
      const isBw = latestEp.loadMode === 'Bodyweight';
      const firstLoad = isBw ? null : firstEp.finalLb;
      const latestLoad = isBw ? null : latestEp.finalLb;
      const loadDeltaLb =
        !isBw && firstLoad !== null && latestLoad !== null ? latestLoad - firstLoad : null;
      const repsDelta =
        trackEps.length >= 2 ? latestEp.finalReps! - firstEp.finalReps! : null;
      const rpeDelta =
        trackEps.length >= 2 &&
        firstEp.finalRpeSource !== 'estimated' &&
        latestEp.finalRpeSource !== 'estimated'
          ? excelRound(latestEp.finalRpe! - firstEp.finalRpe!, 1)
          : null;

      const deltaParts: string[] = [];
      if (loadDeltaLb !== null && Math.abs(loadDeltaLb) > 1e-6) {
        deltaParts.push(`${loadDeltaLb > 0 ? '+' : ''}${fmtLb(loadDeltaLb)} lb`);
      }
      if (repsDelta !== null && repsDelta !== 0) {
        deltaParts.push(
          `${repsDelta > 0 ? '+' : ''}${repsDelta} ${Math.abs(repsDelta) === 1 ? 'rep' : 'reps'}`
        );
      }
      if (rpeDelta !== null && Math.abs(rpeDelta) > 1e-6) {
        deltaParts.push(`${rpeDelta > 0 ? '+' : ''}${fmtNum(rpeDelta, 2)} RPE`);
      }

      exerciseComparisons.push({
        exerciseId: ex.id,
        exerciseName: latestEp.exerciseName,
        day: ex.day,
        category: ex.category,
        loadMode: latestEp.loadMode,
        comparableTrackKey: latestTrack,
        sessionCount: trackEps.length,
        hasMultipleSessions: trackEps.length >= 2,
        first: {
          week: firstEp.week,
          weekLabel: weekLabel(firstEp.week),
          dateIso: firstEp.dateIso,
          dateLabel: formatDayMonthLabel(parseUtcDate(firstEp.dateIso)),
          finalLb: firstLoad,
          finalReps: firstEp.finalReps!,
          finalRpe: firstEp.finalRpe!,
          finalRpeSource: firstEp.finalRpeSource!,
        },
        latest: {
          week: latestEp.week,
          weekLabel: weekLabel(latestEp.week),
          dateIso: latestEp.dateIso,
          dateLabel: formatDayMonthLabel(parseUtcDate(latestEp.dateIso)),
          finalLb: latestLoad,
          finalReps: latestEp.finalReps!,
          finalRpe: latestEp.finalRpe!,
          finalRpeSource: latestEp.finalRpeSource!,
        },
        loadDeltaLb,
        repsDelta,
        rpeDelta,
        summary:
          trackEps.length < 2
            ? 'Baseline logged'
            : deltaParts.length > 0
              ? deltaParts.join(' · ')
              : 'Matched first session',
      });
    }

    // Only surface currently unresolved flags from the latest completed comparable regular plan
    // (or latest regular non-swap plan carrying an active cross-block flag if none logged yet).
    const regularNonSwap = exPlans.filter(
      (ep) =>
        (ep.phase === 'Introduce' || ep.phase === 'Build') &&
        !ep.isSessionSwap &&
        ep.calendarDay !== null
    );
    let lastLoggedIdx = -1;
    for (let i = regularNonSwap.length - 1; i >= 0; i--) {
      if (isLoggedComparablePlan(regularNonSwap[i])) {
        lastLoggedIdx = i;
        break;
      }
    }
    const flagCandidate =
      lastLoggedIdx !== -1
        ? regularNonSwap[lastLoggedIdx]
        : regularNonSwap.length > 0
          ? regularNonSwap[regularNonSwap.length - 1]
          : undefined;
    if (flagCandidate?.repeatedDifficultyReview) {
      const r = flagCandidate.repeatedDifficultyReview;
      flaggedExercises.push({
        exerciseId: ex.id,
        exerciseName: flagCandidate.exerciseName,
        day: ex.day,
        kind: 'repeated-difficulty',
        week: flagCandidate.week,
        weekLabel: weekLabel(flagCandidate.week),
        alreadyReduced: r.alreadyReduced,
        isApplied: r.isApplied,
        reason: r.reason,
        evidenceSummaries: r.sessions.map((s) => s.summary),
        suggestedOverride: r.suggestedOverride,
        suggestedLabel: r.suggestedLabel,
      });
    } else if (flagCandidate?.plateauReview) {
      const p = flagCandidate.plateauReview;
      flaggedExercises.push({
        exerciseId: ex.id,
        exerciseName: flagCandidate.exerciseName,
        day: ex.day,
        kind: 'plateau',
        week: flagCandidate.week,
        weekLabel: weekLabel(flagCandidate.week),
        alreadyReduced: false,
        isApplied: p.isApplied,
        reason: p.reason,
        evidenceSummaries: p.sessions.map((s) => s.summary),
        suggestedOverride: p.suggestedOverride,
        suggestedLabel: p.suggestedLabel,
      });
    }
  }

  const big3Specs: Array<{
    id: 'bench' | 'squat' | 'deadlift';
    exerciseId: 'bench-press' | 'back-squat' | 'deadlift';
  }> = [
    { id: 'bench', exerciseId: 'bench-press' },
    { id: 'squat', exerciseId: 'back-squat' },
    { id: 'deadlift', exerciseId: 'deadlift' },
  ];

  const big3Progression: ReassessBig3Progression[] = big3Specs.map(({ id, exerciseId }) => {
    const ms = dashboard.strengthMilestones.find((m) => m.id === id)!;
    const e1rmEntries = exercisePlans.filter(
      (ep) =>
        ep.exerciseId === exerciseId &&
        ep.tracksE1rm &&
        ep.calendarDay !== null &&
        ep.bestE1rmLb !== null
    );
    const first = e1rmEntries.length > 0 ? e1rmEntries[0] : null;
    const latest = e1rmEntries.length > 0 ? e1rmEntries[e1rmEntries.length - 1] : null;
    const firstE1rmLb = first?.bestE1rmLb != null ? excelRound(first.bestE1rmLb, 1) : null;
    const latestE1rmLb = latest?.bestE1rmLb != null ? excelRound(latest.bestE1rmLb, 1) : null;
    const rawBestE1rm = maxOrNull(e1rmEntries.map((ep) => ep.bestE1rmLb));
    const bestE1rmLb = rawBestE1rm !== null ? excelRound(rawBestE1rm, 1) : null;
    return {
      id,
      exerciseId,
      label: ms.label,
      plateLabel: ms.plateLabel,
      goalLb: ms.goalLb,
      loggedCount: e1rmEntries.length,
      firstE1rmLb,
      firstWeekLabel: first ? weekLabel(first.week) : null,
      latestE1rmLb,
      latestWeekLabel: latest ? weekLabel(latest.week) : null,
      bestE1rmLb,
      e1rmDeltaLb:
        e1rmEntries.length >= 2 && firstE1rmLb !== null && latestE1rmLb !== null
          ? excelRound(latestE1rmLb - firstE1rmLb, 1)
          : null,
      pctOfGoal: bestE1rmLb !== null && ms.goalLb > 0 ? bestE1rmLb / ms.goalLb : null,
      isMaintaining: ms.isMaintaining,
      bestWorkingSetOverall: ms.bestWorkingSetOverall,
      bestWorkingSetAtGoal: ms.bestWorkingSetAtGoal,
    };
  });

  const matchedTreadmill = treadmillTests.filter(
    (t) => t.matchedSettings === 'Yes' && t.final5mHr !== null
  );
  const firstTm = matchedTreadmill.length > 0 ? matchedTreadmill[0] : null;
  const latestTm =
    matchedTreadmill.length > 0 ? matchedTreadmill[matchedTreadmill.length - 1] : null;
  const treadmillSummary = {
    protocolLabel: `${assumptions.treadmillSpeedMph} mph · ${assumptions.treadmillInclinePct}% · ${assumptions.treadmillTestMinutes} min`,
    completedMatchedCount: matchedTreadmill.length,
    unmatchedCount: treadmillTests.filter((t) => t.matchedSettings === 'No').length,
    totalScheduledCount: treadmillTests.filter((t) => t.plannedDateLabel !== 'Dropped').length,
    first: firstTm
      ? {
          week: firstTm.week,
          weekLabel: weekLabel(firstTm.week),
          dateLabel: firstTm.actualDate || firstTm.plannedDateLabel,
          final5mHr: firstTm.final5mHr!,
        }
      : null,
    latest: latestTm
      ? {
          week: latestTm.week,
          weekLabel: weekLabel(latestTm.week),
          dateLabel: latestTm.actualDate || latestTm.plannedDateLabel,
          final5mHr: latestTm.final5mHr!,
        }
      : null,
    hrDeltaBpm:
      matchedTreadmill.length >= 2 && firstTm && latestTm
        ? latestTm.final5mHr! - firstTm.final5mHr!
        : null,
  };

  const loggedCardioSessions = sessions.filter(
    (s) => s.actualMin !== null && Number.isFinite(s.actualMin)
  );
  const cardioCompletedMin =
    loggedCardioSessions.length > 0
      ? loggedCardioSessions.reduce((acc, s) => acc + s.actualMin!, 0)
      : null;
  const cardioPlannedMin = sessions.reduce((acc, s) => acc + s.planMin, 0);
  const cardioSummary = {
    completedMin: cardioCompletedMin,
    plannedMin: cardioPlannedMin,
    completionPct:
      cardioCompletedMin !== null && cardioPlannedMin > 0
        ? cardioCompletedMin / cardioPlannedMin
        : null,
    loggedSessionsCount: loggedCardioSessions.length,
    scheduledSessionsCount: sessions.length,
  };

  const completedWorkouts = sessions.filter((s) => s.status === 'Done').length;
  const scheduledWorkouts = sessions.length;
  const droppedWorkouts = sessions.filter(
    (s) => s.calendarDay === null && s.status !== 'Done'
  ).length;
  const skippedWorkouts = sessions.filter(
    (s) => s.calendarDay !== null && s.status === 'Skipped'
  ).length;
  const remainingWorkouts = Math.max(
    0,
    scheduledWorkouts - completedWorkouts - droppedWorkouts - skippedWorkouts
  );
  const breakDaysExcluded = Object.values(assumptions.breakDays).reduce(
    (acc, slots) => acc + slots.length,
    0
  );
  const consistencySummary = {
    completedWorkouts,
    scheduledWorkouts,
    droppedWorkouts,
    skippedWorkouts,
    remainingWorkouts,
    vacationWeeksExcluded: assumptions.vacationWeeks.length,
    breakDaysExcluded,
    completionPct:
      scheduledWorkouts > 0 ? completedWorkouts / scheduledWorkouts : null,
  };

  const REQUIRED_FORECAST_SESSIONS = 4;
  const goalForecasts: GoalTrendForecast[] = big3Specs.map(({ id, exerciseId }) => {
    const ms = dashboard.strengthMilestones.find((m) => m.id === id)!;
    const goalLb = ms.goalLb;
    const baseAssumptions = [
      'Uses the median load change between consecutive final sets across the last 4 qualifying regular workouts (Introduce/Build, all planned sets logged).',
      'Excludes Warm-up, Deload, Reassess, Return weeks, one-day swaps, no-rack lifts, and non-Big-3 specialty variations.',
      'Assumes steady progress continues at that pace; actual gains vary with fatigue, recovery, and programming.',
    ];

    const nonSwapPlans = exercisePlans.filter(
      (ep) => ep.exerciseId === exerciseId && !ep.isSessionSwap
    );
    const activeEp = nonSwapPlans[nonSwapPlans.length - 1];
    const activeTrackKey = activeEp
      ? `${exerciseId}|${activeEp.comparableTrackKey}`
      : '';
    const qualifying = activeTrackKey
      ? (forecastHistoryByExTrack.get(activeTrackKey) ?? [])
      : [];

    if (ms.isMaintaining) {
      return {
        id,
        exerciseId,
        label: ms.label,
        goalLb,
        status: 'goal-met',
        statusLabel: 'Goal met',
        currentLoadLb: qualifying.length > 0 ? qualifying[qualifying.length - 1].finalLb : (ms.bestWorkingSetAtGoal?.weightLb ?? null),
        remainingLb: 0,
        qualifyingCount: qualifying.length,
        requiredCount: REQUIRED_FORECAST_SESSIONS,
        sourceSessions: qualifying.slice(-REQUIRED_FORECAST_SESSIONS),
        deltasLb: [],
        medianDeltaLb: null,
        estimatedSessions: null,
        assumptions: baseAssumptions,
        reason: `Maintaining ${fmtLb(goalLb)} lb goal (${ms.maintenanceRepRange}).`,
      };
    }

    const activeVarNoRack = activeEp
      ? getVariationNoRackLift(exerciseId, activeEp.activeVariationId)
      : undefined;
    const activeVarExcludedFromBig3 = activeEp
      ? getVariationExcludeFromBig3(exerciseId, activeEp.activeVariationId)
      : false;
    const activeCap = activeEp
      ? resolveEquipmentCap({
          gym: activeEp.gym,
          loadMode: activeEp.loadMode,
          equipment: activeEp.variationEquipment,
          name: activeEp.exerciseName,
          noRackLift: activeVarNoRack,
          incrementLb: activeEp.incrementLb,
          limits: assumptions,
          referenceLb: activeEp.baseTopLb ?? goalLb,
        })
      : NO_EQUIPMENT_CAP;
    const cappedBelowGoal =
      activeCap.kind !== 'none' &&
      activeCap.limitLb !== null &&
      goalLb > activeCap.limitLb;
    const isUnattainable =
      goalLb <= 0 ||
      !activeEp ||
      !activeEp.tracksE1rm ||
      activeEp.loadMode !== 'Total' ||
      Boolean(activeVarNoRack) ||
      activeVarExcludedFromBig3 ||
      cappedBelowGoal;

    if (isUnattainable) {
      return {
        id,
        exerciseId,
        label: ms.label,
        goalLb,
        status: 'no-projection',
        statusLabel: 'No current projection',
        currentLoadLb: null,
        remainingLb: null,
        qualifyingCount: 0,
        requiredCount: REQUIRED_FORECAST_SESSIONS,
        sourceSessions: [],
        deltasLb: [],
        medianDeltaLb: null,
        estimatedSessions: null,
        assumptions: baseAssumptions,
        reason: activeVarNoRack
          ? `Current variation (${activeEp?.exerciseName}) is a no-rack lift and does not track toward the ${fmtLb(goalLb)} lb goal.`
          : activeVarExcludedFromBig3
            ? `Current variation (${activeEp?.exerciseName}) is a specialty lift excluded from the ${fmtLb(goalLb)} lb Big 3 goal.`
            : cappedBelowGoal
              ? `Active equipment limit (${activeCap.reason ?? `${fmtLb(activeCap.limitLb)} lb cap`}) is below the ${fmtLb(goalLb)} lb goal.`
              : goalLb <= 0
                ? 'Set a positive goal weight to enable trend forecasting.'
                : `Current variation does not track toward the ${fmtLb(goalLb)} lb barbell goal.`,
      };
    }

    if (qualifying.length < REQUIRED_FORECAST_SESSIONS) {
      return {
        id,
        exerciseId,
        label: ms.label,
        goalLb,
        status: 'insufficient-history',
        statusLabel: 'Insufficient history',
        currentLoadLb: qualifying.length > 0 ? qualifying[qualifying.length - 1].finalLb : null,
        remainingLb:
          qualifying.length > 0
            ? Math.max(0, excelRound(goalLb - qualifying[qualifying.length - 1].finalLb, 1))
            : null,
        qualifyingCount: qualifying.length,
        requiredCount: REQUIRED_FORECAST_SESSIONS,
        sourceSessions: qualifying,
        deltasLb: [],
        medianDeltaLb: null,
        estimatedSessions: null,
        assumptions: baseAssumptions,
        reason: `Need ${REQUIRED_FORECAST_SESSIONS} qualifying comparable workouts to project (${qualifying.length}/${REQUIRED_FORECAST_SESSIONS} logged).`,
      };
    }

    const last4 = qualifying.slice(-REQUIRED_FORECAST_SESSIONS);
    const deltasLb = [
      excelRound(last4[1].finalLb - last4[0].finalLb, 2),
      excelRound(last4[2].finalLb - last4[1].finalLb, 2),
      excelRound(last4[3].finalLb - last4[2].finalLb, 2),
    ];
    const sortedDeltas = [...deltasLb].sort((a, b) => a - b);
    const medianDeltaLb = sortedDeltas[1];
    const currentLoadLb = last4[3].finalLb;
    const remainingLb = excelRound(goalLb - currentLoadLb, 2);

    if (remainingLb <= 0) {
      return {
        id,
        exerciseId,
        label: ms.label,
        goalLb,
        status: 'no-projection',
        statusLabel: 'No current projection',
        currentLoadLb,
        remainingLb,
        qualifyingCount: qualifying.length,
        requiredCount: REQUIRED_FORECAST_SESSIONS,
        sourceSessions: last4,
        deltasLb,
        medianDeltaLb,
        estimatedSessions: null,
        assumptions: baseAssumptions,
        reason: `Latest load (${fmtLb(currentLoadLb)} lb) meets or exceeds ${fmtLb(goalLb)} lb, but needs ${assumptions.strengthMaintenanceMinReps}+ reps (RPE < 10) to mark Goal met.`,
      };
    }

    if (medianDeltaLb <= 0) {
      return {
        id,
        exerciseId,
        label: ms.label,
        goalLb,
        status: 'no-projection',
        statusLabel: 'No current projection',
        currentLoadLb,
        remainingLb,
        qualifyingCount: qualifying.length,
        requiredCount: REQUIRED_FORECAST_SESSIONS,
        sourceSessions: last4,
        deltasLb,
        medianDeltaLb,
        estimatedSessions: null,
        assumptions: baseAssumptions,
        reason:
          medianDeltaLb === 0
            ? 'Median consecutive change is flat (0 lb/session) across the last 4 qualifying workouts.'
            : `Median consecutive change is negative (${fmtLb(medianDeltaLb)} lb/session) across the last 4 qualifying workouts.`,
      };
    }

    const estimatedSessions = Math.max(1, Math.ceil((remainingLb - 1e-9) / medianDeltaLb));
    return {
      id,
      exerciseId,
      label: ms.label,
      goalLb,
      status: 'projected',
      statusLabel: `~${estimatedSessions} ${estimatedSessions === 1 ? 'session' : 'sessions'}`,
      currentLoadLb,
      remainingLb,
      qualifyingCount: qualifying.length,
      requiredCount: REQUIRED_FORECAST_SESSIONS,
      sourceSessions: last4,
      deltasLb,
      medianDeltaLb,
      estimatedSessions,
      assumptions: [
        `Assumes steady median gain of +${fmtLb(medianDeltaLb)} lb per comparable session toward ${fmtLb(goalLb)} lb.`,
        ...baseAssumptions,
      ],
      reason: `${fmtLb(remainingLb)} lb remaining at median +${fmtLb(medianDeltaLb)} lb/session.`,
    };
  });

  const reassess: ComputedReassessReview = {
    exerciseComparisons,
    big3Progression,
    treadmill: treadmillSummary,
    cardio: cardioSummary,
    consistency: consistencySummary,
    flaggedExercises,
    goalForecasts,
    roadmap: {
      activeMacroPhase: activeMacroBlueprint.phaseNumber,
      phaseName: activeMacroBlueprint.name,
      weeksRange: activeMacroBlueprint.weeksRange,
      focusSummary: activeMacroBlueprint.focusSummary,
      graduationCriteria: activeMacroBlueprint.graduationCriteria,
      strengthMilestones: dashboard.strengthMilestones,
      recoveryMilestones: dashboard.recoveryMilestones,
    },
  };

  const today = daysSinceWeek1Monday(assumptions,options?.asOf ?? new Date());
  const week = timeline.find(w=>today!==null && w.startOffset<=today && today<w.startOffset+7);
  let due=0, done=0, streak=0;
  // Sessions are in schedule order. Drops follow Sunday and precede the next Monday.
  for (const session of sessions) {
    const start=startOffsetByWeek.get(session.week);
    if(today===null || start===undefined) continue;
    const offset=start+(session.calendarDay ? CALENDAR_DAYS.indexOf(session.calendarDay) : 7);
    if(offset>today) continue;
    due++;
    if(session.calendarDay && session.status==='Done') {
      done++;
      streak++;
    } else if(!session.calendarDay || offset<today || session.status==='Skipped') streak=0;
  }
  return {
    progress:{week:week?.id ?? null,due,done,streak,
      adherence:due ? Math.round(100*done/due) : null,
      completion:Math.round(100*dashboard.adherence.sessionsPct)},
    hrZones,
    sessions,
    exercisePlans,
    setLogs,
    garminDays,
    treadmillTests,
    weeklyMetrics,
    dashboard,
    reassess,
    timeline,
  };
}

export function buildIntervalProtocolForWeek(
  week: number,
  hrZones: ComputedHrZones,
  day?: DayOfWeek
): IntervalProtocol {
  const { kind } = describeWeek(week);
  const intervalLabel = `${hrZones.intervalLow}–${hrZones.intervalHigh} bpm`;
  const thresholdLabel = `${hrZones.thresholdLow}–${hrZones.thresholdHigh} bpm`;
  const easyLabel = `${hrZones.aerobicLow}–${hrZones.aerobicHigh} bpm`;

  if (week === 5 && day === 'Thursday') {
    return {
      id: 'threshold-w5',
      title: 'Threshold Tempo (2 × 8 min)',
      summary: '7m warm-up · 2×8m threshold / 3m easy · 4m cooldown',
      weeksLabel: 'Week 5 · Thu',
      totalMinutes: 30,
      steps: [
        { label: 'Warm-up', kind: 'warmup', durationSec: 7 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 1/2', kind: 'hard', durationSec: 8 * 60, targetHrLabel: thresholdLabel },
        { label: 'Easy Recovery', kind: 'recovery', durationSec: 3 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 2/2', kind: 'hard', durationSec: 8 * 60, targetHrLabel: thresholdLabel },
        { label: 'Cooldown', kind: 'cooldown', durationSec: 4 * 60, targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm` },
      ],
    };
  }

  if (week === 6 && day === 'Friday') {
    return {
      id: 'threshold-w6',
      title: 'Threshold Tempo (2 × 8 min)',
      summary: '4m warm-up · 2×8m threshold / 3m easy · 2m cooldown',
      weeksLabel: 'Week 6 · Fri',
      totalMinutes: 25,
      steps: [
        { label: 'Warm-up', kind: 'warmup', durationSec: 4 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 1/2', kind: 'hard', durationSec: 8 * 60, targetHrLabel: thresholdLabel },
        { label: 'Easy Recovery', kind: 'recovery', durationSec: 3 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 2/2', kind: 'hard', durationSec: 8 * 60, targetHrLabel: thresholdLabel },
        { label: 'Cooldown', kind: 'cooldown', durationSec: 2 * 60, targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm` },
      ],
    };
  }

  if (week === 7 && day === 'Thursday') {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 4; i++) {
      steps.push({
        label: `VO2 Booster ${i}/4`,
        kind: 'hard',
        durationSec: 2 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 4) {
        steps.push({
          label: `Recovery ${i}/3`,
          kind: 'recovery',
          durationSec: 2 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 6 * 60,
      targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm`,
    });
    return {
      id: 'vo2-booster-w7',
      title: 'VO2 Booster (4 × 2 min)',
      summary: '10m warm-up · 4×2m hard / 3×2m recovery · 6m cooldown',
      weeksLabel: 'Week 7 · Thu',
      totalMinutes: 30,
      steps,
    };
  }

  if (week === 9 && day === 'Thursday') {
    return {
      id: 'threshold-w9',
      title: 'Threshold Tempo (2 × 10 min)',
      summary: '7m warm-up · 2×10m threshold / 4m easy · 4m cooldown',
      weeksLabel: 'Week 9 · Thu',
      totalMinutes: 35,
      steps: [
        { label: 'Warm-up', kind: 'warmup', durationSec: 7 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 1/2', kind: 'hard', durationSec: 10 * 60, targetHrLabel: thresholdLabel },
        { label: 'Easy Recovery', kind: 'recovery', durationSec: 4 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 2/2', kind: 'hard', durationSec: 10 * 60, targetHrLabel: thresholdLabel },
        { label: 'Cooldown', kind: 'cooldown', durationSec: 4 * 60, targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm` },
      ],
    };
  }

  if (week === 10 && day === 'Friday') {
    return {
      id: 'threshold-w10',
      title: 'Threshold Tempo (2 × 10 min)',
      summary: '4m warm-up · 2×10m threshold / 3m easy · 3m cooldown',
      weeksLabel: 'Week 10 · Fri',
      totalMinutes: 30,
      steps: [
        { label: 'Warm-up', kind: 'warmup', durationSec: 4 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 1/2', kind: 'hard', durationSec: 10 * 60, targetHrLabel: thresholdLabel },
        { label: 'Easy Recovery', kind: 'recovery', durationSec: 3 * 60, targetHrLabel: easyLabel },
        { label: 'Threshold 2/2', kind: 'hard', durationSec: 10 * 60, targetHrLabel: thresholdLabel },
        { label: 'Cooldown', kind: 'cooldown', durationSec: 3 * 60, targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm` },
      ],
    };
  }

  if (week === 11 && day === 'Thursday') {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 4; i++) {
      steps.push({
        label: `VO2 Booster ${i}/4`,
        kind: 'hard',
        durationSec: 3 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 4) {
        steps.push({
          label: `Recovery ${i}/3`,
          kind: 'recovery',
          durationSec: 2 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 7 * 60,
      targetHrLabel: `Easy < ${hrZones.aerobicLow} bpm`,
    });
    return {
      id: 'vo2-booster-w11',
      title: 'VO2 Booster (4 × 3 min)',
      summary: '10m warm-up · 4×3m hard / 3×2m recovery · 7m cooldown',
      weeksLabel: 'Week 11 · Thu',
      totalMinutes: 35,
      steps,
    };
  }

  // Return weeks ease back in with Week 0's primer, which also stands in during a vacation
  if (week === 0 || kind !== 'training') {
    return {
      id: 'w0-warmup',
      title: 'Warm-up Primer (2 × 1 min)',
      summary: '8m easy warm-up · 2×1m brisk pickups / 2m easy recovery · 7m cooldown',
      weeksLabel: weekName(week),
      totalMinutes: 20,
      steps: [
        { label: 'Easy Warm-up', kind: 'warmup', durationSec: 8 * 60, targetHrLabel: easyLabel },
        { label: 'Brisk Pickup 1/2', kind: 'hard', durationSec: 1 * 60, targetHrLabel: 'Moderate-hard (~85%)' },
        { label: 'Easy Recovery 1/1', kind: 'recovery', durationSec: 2 * 60, targetHrLabel: easyLabel },
        { label: 'Brisk Pickup 2/2', kind: 'hard', durationSec: 1 * 60, targetHrLabel: 'Moderate-hard (~85%)' },
        { label: 'Easy Recovery', kind: 'recovery', durationSec: 1 * 60, targetHrLabel: easyLabel },
        { label: 'Cooldown', kind: 'cooldown', durationSec: 7 * 60, targetHrLabel: 'Easy < 130 bpm' },
      ],
    };
  }

  if (week === 4 || week === 8) {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 3; i++) {
      steps.push({
        label: `Hard Interval ${i}/3`,
        kind: 'hard',
        durationSec: 2 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 3) {
        steps.push({
          label: `Recovery ${i}/2`,
          kind: 'recovery',
          durationSec: 2 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 5 * 60,
      targetHrLabel: 'Easy < 130 bpm',
    });
    return {
      id: `deload-w${week}`,
      title: `Deload Intervals (3 × 2 min)`,
      summary: '10m warm-up · 3×2m hard / 2×2m recovery · 5m cooldown',
      weeksLabel: `Week ${week}`,
      totalMinutes: 25,
      steps,
    };
  }

  if (week >= 1 && week <= 3) {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 4; i++) {
      steps.push({
        label: `Hard Interval ${i}/4`,
        kind: 'hard',
        durationSec: 2 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 4) {
        steps.push({
          label: `Recovery ${i}/3`,
          kind: 'recovery',
          durationSec: 2 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 6 * 60,
      targetHrLabel: 'Easy < 130 bpm',
    });
    return {
      id: `w1-3`,
      title: `VO2 Intervals (4 × 2 min)`,
      summary: '10m warm-up · 4×2m hard / 3×2m recovery · 6m cooldown',
      weeksLabel: 'Weeks 1–3',
      totalMinutes: 30,
      steps,
    };
  }

  if (week >= 5 && week <= 7) {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 4; i++) {
      steps.push({
        label: `Hard Interval ${i}/4`,
        kind: 'hard',
        durationSec: 3 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 4) {
        steps.push({
          label: `Recovery ${i}/3`,
          kind: 'recovery',
          durationSec: 2 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 7 * 60,
      targetHrLabel: 'Easy < 130 bpm',
    });
    return {
      id: `w5-7`,
      title: `VO2 Intervals (4 × 3 min)`,
      summary: '10m warm-up · 4×3m hard / 3×2m recovery · 7m cooldown',
      weeksLabel: 'Weeks 5–7',
      totalMinutes: 35,
      steps,
    };
  }

  if (week >= 9 && week <= 11) {
    const steps: IntervalStep[] = [
      { label: 'Warm-up', kind: 'warmup', durationSec: 10 * 60, targetHrLabel: easyLabel },
    ];
    for (let i = 1; i <= 4; i++) {
      steps.push({
        label: `Hard Interval ${i}/4`,
        kind: 'hard',
        durationSec: 4 * 60,
        targetHrLabel: intervalLabel,
      });
      if (i < 4) {
        steps.push({
          label: `Recovery ${i}/3`,
          kind: 'recovery',
          durationSec: 3 * 60,
          targetHrLabel: easyLabel,
        });
      }
    }
    steps.push({
      label: 'Cooldown',
      kind: 'cooldown',
      durationSec: 5 * 60,
      targetHrLabel: 'Easy < 130 bpm',
    });
    return {
      id: `w9-11`,
      title: `VO2 Intervals (4 × 4 min)`,
      summary: '10m warm-up · 4×4m hard / 3×3m recovery · 5m cooldown',
      weeksLabel: 'Weeks 9–11',
      totalMinutes: 40,
      steps,
    };
  }

  // Week 12 easy conversational
  return {
    id: 'w12-easy',
    title: 'Reassess Easy Cardio (20 min)',
    summary: 'Steady conversational aerobic effort',
    weeksLabel: 'Week 12',
    totalMinutes: 20,
    steps: [
      {
        label: 'Steady Aerobic',
        kind: 'recovery',
        durationSec: 20 * 60,
        targetHrLabel: easyLabel,
      },
    ],
  };
}

export function buildTreadmillTestProtocol(
  assumptions: GlobalAssumptions
): IntervalProtocol {
  const steadyMin = Math.max(1, assumptions.treadmillTestMinutes - 5);
  const label = `${assumptions.treadmillSpeedMph} mph · ${assumptions.treadmillInclinePct}% incline`;
  return {
    id: 'treadmill-test',
    title: 'Standardized Treadmill Test',
    summary: `5m warm-up · ${assumptions.treadmillTestMinutes}m fixed workload (${label})`,
    weeksLabel: 'Test Day',
    totalMinutes: 5 + assumptions.treadmillTestMinutes,
    steps: [
      {
        label: 'Warm-up',
        kind: 'warmup',
        durationSec: 5 * 60,
        targetHrLabel: 'Build to pace',
      },
      {
        label: 'Steady Test',
        kind: 'test-steady',
        durationSec: steadyMin * 60,
        targetHrLabel: label,
      },
      {
        label: 'Final 5m HR Window',
        kind: 'test-window',
        durationSec: 5 * 60,
        targetHrLabel: 'Record mean HR!',
      },
    ],
  };
}

function daysSinceWeek1Monday(assumptions: GlobalAssumptions, now: Date): number | null {
  const start = parseUtcDate(assumptions.week1Monday);
  if (!start) return null;
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.floor((todayUtc - start.getTime()) / 86_400_000);
}

/** A vacation can replace the current or an upcoming training week, once each. */
export function canTakeVacation(
  assumptions: GlobalAssumptions,
  week: number,
  now: Date = new Date()
): boolean {
  const today = daysSinceWeek1Monday(assumptions, now);
  const target = getTimeline(assumptions).find((w) => w.id === week && w.kind === 'training');
  if (today === null || !target || assumptions.vacationWeeks.includes(week)) return false;
  return today <= target.startOffset + 6;
}

/**
 * The workout to show when the app opens: today's, or on a break or rest day the
 * next one left in the week, or the week's last one when none remain.
 */
export function detectTodayWeekAndDay(
  assumptions: GlobalAssumptions,
  now: Date = new Date()
): { week: number; day: DayOfWeek; dayIndex: number } {
  const diffDays = daysSinceWeek1Monday(assumptions, now);
  if (diffDays === null) return { week: 1, day: 'Monday', dayIndex: 0 };

  const timeline = getTimeline(assumptions);
  const dayIndex = Math.max(FIRST_DAY_INDEX, Math.min(lastDayIndex(timeline), diffDays));
  const { id: week, startOffset } = weekAtDayIndex(timeline, dayIndex);
  const todaySlot = dayIndex - startOffset;

  const slots = getWorkoutSlots(getBreakSlots(assumptions, week));
  const planned = getWeekSessionTemplates(week, assumptions)
    .filter((tpl) => slots[tpl.dayOffset] !== null);
  const upcoming = planned.find((tpl) => slots[tpl.dayOffset]! >= todaySlot);
  const fallback = planned[planned.length - 1] ?? getWeekSessionTemplates(week, assumptions)[0];
  return { week, day: upcoming?.day ?? fallback?.day ?? 'Monday', dayIndex };
}

export function computeMultiBlockWorkbook(
  store: MultiBlockWorkbookState,
  selectedBlockId: string = store.activeBlockId,
  asOf: Date = new Date()
): ComputedWorkbook {
  const ordered = [...store.blocks].sort((a, b) => a.blockNumber - b.blockNumber);
  const targetIdx = ordered.findIndex((b) => b.id === selectedBlockId);
  const idx = targetIdx !== -1 ? targetIdx : ordered.length - 1;
  const targetBlock: TrainingBlock = ordered[idx];
  const priorBlocks = ordered.slice(0, idx);
  return computeWorkbook(targetBlock.state, {
    asOf,
    priorBlocks,
    currentBlockId: targetBlock.id,
    currentBlockName: targetBlock.name,
  });
}
