export type Phase = 'Vacation' | 'Warm-up' | 'Introduce' | 'Build' | 'Deload' | 'Reassess';
export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday';
/** A day a workout can land on once break days push it into the weekend. */
export type CalendarDay = DayOfWeek | 'Saturday' | 'Sunday';
export type GymLocation = 'Apartment' | 'Office';
export type LoadMode = 'Total' | 'Per hand' | 'Per side' | 'Bodyweight';
export type ExerciseCategory =
  | 'Main'
  | 'Compound'
  | 'Supplementary'
  | 'Isolation'
  | 'Core';
export type ProgressionAction =
  | ''
  | 'Warm-up'
  | 'Deload'
  | 'Log all sets'
  | 'Increase'
  | 'Maintain'
  | 'Repeat'
  | 'Reduce'
  | 'Build reps'
  | 'Reduce reps'
  | 'Session swap';

export type SwapScope = 'session' | 'remaining' | 'all-unlogged';

export interface ExerciseSwapSelection {
  variationId?: string;
  customName?: string;
  loadMode: LoadMode;
  incrementLb: number | null;
  topLoadLb?: number | null;
}

export interface SessionExerciseSwap extends ExerciseSwapSelection {
  kind: 'session' | 'history-lock';
  /** On a history lock, the lighter weight its no-rack days had reached. */
  limitedTopLoadLb?: number;
  /** True when created automatically by switching the session's gym location. */
  autoGymSwap?: boolean;
}

/**
 * What an exercise carries from one week into the next. Days held to a no-rack limit progress in
 * `limitedLb`, so a light day can raise the normal weight but never lower it.
 */
export interface CarriedLoad {
  normalLb: number | null;
  /** Null until a limited day, and again once a normal day has been logged. */
  limitedLb: number | null;
}

export interface ScheduledVariationChange extends ExerciseSwapSelection {
  fromWeek: number; // 0..12
}
export type RpeSource = 'confirmed' | 'estimated' | 'legacy';
export interface SetValidationErrors {
  actualLb: string | null;
  actualReps: string | null;
  rpe: string | null;
}
export type SetStatus = '' | 'Logged' | 'Incomplete' | 'Invalid' | 'Optional / off';
export type SessionStatus = '' | 'In progress' | 'Done' | 'Skipped';
export type HrZoneType = 'interval' | 'threshold' | 'conversational' | 'recovery';

export interface GlobalAssumptions {
  laterBlock?: boolean;
  week1Monday: string; // YYYY-MM-DD
  age: number;
  baselineRhr: number;
  maxHrOverride: number | null;
  aerobicLowerHrr: number;
  aerobicUpperHrr: number;
  intervalLowerPctMax: number;
  intervalUpperPctMax: number;
  progressionRpeCeiling: number;
  reduceLoadFraction: number;
  deloadLoadFactor: number;
  rhrAspiration: number;
  baselineVo2Max: number | null;
  treadmillSpeedMph: number;
  treadmillInclinePct: number;
  treadmillTestMinutes: number;
  benchBaselineWeight: number;
  benchBaselineReps: number;
  squatBaselineWeight: number;
  squatBaselineReps: number;
  deadliftBaselineWeight: number;
  deadliftBaselineReps: number;
  benchGoalLb: number;
  squatGoalLb: number;
  deadliftGoalLb: number;
  activeMacroPhase: 1 | 2 | 3 | 4;
  warmupLoadFactor: number;
  strengthMaintenanceMinReps: number;
  strengthMaintenanceMaxReps: number;
  longTermRhrTarget: number;
  longTermVo2Target: number;
  /** Heaviest total bar weight planned for floor presses where there is no rack. */
  noRackPressLimitLb: number;
  pulleyLimitLb: number;
  /** Heaviest total bar weight planned for front and Zercher squats where there is no rack. */
  noRackSquatLimitLb: number;
  /** Calendar slots (0 = Monday … 6 = Sunday) taken as breaks, by week key ("w3"). */
  breakDays: Record<string, number[]>;
  /** Training weeks (0..12) pushed back by a vacation; see schedule.ts for the timeline. */
  vacationWeeks: number[];
}

export interface ExerciseTemplate {
  id: string;
  index: number; // 0..28
  name: string;
  day: DayOfWeek;
  dayOffset: number; // 0..4 (Mon..Fri)
  gym: GymLocation;
  category: ExerciseCategory;
  loadMode: LoadMode;
  tracksE1rm: boolean;
  defaultTopLoadLb: number | null;
  defaultIncrementLb: number | null;
  defaultRatios: number[]; // length 3 or 4
  setsIntro: number;
  setsBuild: number;
  setsDeload: number;
  targetFinalReps: number;
  repsIntro: number[];
  repsBuild: number[];
  repsDeload: number[];
}

export interface ExerciseConfigOverride {
  loadMode: LoadMode;
  topLoadLb: number | null;
  incrementLb: number | null;
  ratios: number[];
  selectedVariationId?: string;
  customVariationName?: string;
  scheduledChanges?: ScheduledVariationChange[];
  /** Custom between-set rest; absent means the smart default applies. */
  restSecOverride?: number;
  /** Optional baseline final-set rep target carried from a prior block; absent uses the template default. */
  targetFinalReps?: number;
}

/** Which no-rack weight limit a barbell lift follows at the apartment. */
export type NoRackLift = 'press' | 'squat';

export type MuscleGroup =
  | 'quads'
  | 'hamstrings'
  | 'calves'
  | 'core'
  | 'chest'
  | 'shoulders'
  | 'rear-delts'
  | 'triceps'
  | 'lats'
  | 'back'
  | 'biceps'
  | 'forearms';

export interface ExerciseVariation {
  id: string;
  slotId: string;
  name: string;
  loadMode: LoadMode;
  incrementLb: number | null;
  equipment: string;
  gymFit: 'Apartment' | 'Office' | 'Both';
  cue: string;
  isDefault?: boolean;
  /**
   * Set on cross-category variations whose primary muscle group differs from the slot default.
   */
  muscleGroup?: MuscleGroup;
  /**
   * Set on barbell lifts that are weight-limited where there is no rack. At either gym they
   * are not a bench press or back squat, so they never count toward the Big 3 goals.
   */
  noRackLift?: NoRackLift;
  /**
   * Set on non-standard Total-load variations inside a Big 3 slot (e.g., Spoto bench,
   * deficit deadlift, RDL, pin squat, Smith/machine swaps) so permanent swaps do not
   * skew Big 3 e1RM trends, goal milestones, or goal forecasts.
   */
  excludeFromBig3?: boolean;
}

export interface VariationPreset {
  id: string;
  label: string;
  description: string;
  /** Limits the preset to this gym's days. Unmapped exercises it covers return to their default. */
  gym?: GymLocation;
  mapping: Record<string, string>;
}

export interface MacroPhaseBlueprint {
  phaseNumber: 1 | 2 | 3 | 4;
  name: string;
  subtitle: string;
  /** One line on the phase's cardio and strength focus, shown next to its RHR range. */
  focusSummary: string;
  weeksRange: string;
  rhrStartBpm: number;
  rhrTargetBpm: number;
  vo2DeltaLabel: string;
  vo2TargetOffset: number;
  vo2DefaultTarget: number;
  treadmillTargetDelta: string;
  weeklyCardioRange: string;
  cardioSplit: Array<{ label: string; pct: number; color: string }>;
  cardioProtocol: string[];
  strengthStrategy: string;
  maintenanceRule: string;
  graduationCriteria: string[];
}

export interface SessionTemplate {
  week: number; // 1..12
  day: DayOfWeek;
  dayOffset: number; // 0..4
  gym: GymLocation;
  trainingFocus: string;
  phase: Phase;
  plannedCardio: string;
  planMin: number;
  intensity: string;
  hrZoneType: HrZoneType;
}

export interface NextTargetOverride {
  loadLb: number | null;
  reps: number;
}

export interface DifficultySessionEvidence {
  blockId?: string;
  blockName?: string;
  week: number;
  weekLabel: string;
  dateIso: string;
  dateLabel: string;
  finalLb: number | null;
  finalReps: number;
  finalRpe: number;
  finalRpeSource: RpeSource;
  issues: string[];
  summary: string;
}

export interface EffortEfficiencyProgress {
  previousRpe: number;
  currentRpe: number;
  rpeDrop: number;
  loadLb: number | null;
  reps: number;
  previousDateLabel: string;
  previousWeekLabel: string;
  label: string;
}

export interface PlateauSessionEvidence {
  blockId?: string;
  blockName?: string;
  week: number;
  weekLabel: string;
  dateIso: string;
  dateLabel: string;
  finalLb: number | null;
  finalReps: number;
  finalRpe: number;
  finalRpeSource: RpeSource;
  summary: string;
}

export interface PlateauReview {
  sessions: [PlateauSessionEvidence, PlateauSessionEvidence, PlateauSessionEvidence];
  suggestedOverride: NextTargetOverride | null;
  suggestedLabel: string | null;
  targetWeek: number | null;
  targetWeekLabel: string | null;
  canAdjust: boolean;
  isApplied: boolean;
  reason: string;
}

export interface RepeatedDifficultyReview {
  sessions: [DifficultySessionEvidence, DifficultySessionEvidence];
  alreadyReduced: boolean;
  suggestedOverride: NextTargetOverride | null;
  suggestedLabel: string | null;
  targetWeek: number | null;
  targetWeekLabel: string | null;
  canApply: boolean;
  isApplied: boolean;
  reason: string;
}

export interface SessionLogInput {
  plannedCardio?: string;
  cardioSwap?: string;
  planMin?: number;
  actualMin: number | null;
  actualMode: string;
  avgHr: number | null;
  hardMin: number | null;
  status: SessionStatus;
  startedAt?: number;
  finishedAt?: number;
  lastExercise?: string;
  addedExercises?: { optionId: string; restSecOverride?: number }[];
  notes: string;
  gymOverride?: GymLocation;
  exerciseSwaps?: Record<string, SessionExerciseSwap>;
  /** Sets added on top of the plan for this workout, by exercise slot. */
  addedSets?: Record<string, number>;
  /** Manual target overrides applied to this workout's regular exercises, by slot id. */
  targetOverrides?: Record<string, NextTargetOverride>;
}

export interface SetLogInput {
  actualLb: number | null;
  actualReps: number | null;
  rpe: number | null;
  rpeSource?: Exclude<RpeSource, 'legacy'>;
  notes: string;
}

export type WellnessSyncStatus = 'never' | 'success' | 'no-change' | 'disabled' | 'error';

export interface WellnessSyncConfig {
  version: 1;
  enabled: boolean;
  mergeMode: 'overwrite-biometrics' | 'fill-empty';
  updatedAt: number;
  lastSyncAt: number | null;
  lastStatus: WellnessSyncStatus;
  lastSummary: string;
  lastError: string | null;
  lastDaysUpdated: number;
  lastFieldsUpdated: number;
}

export interface GarminDailyInput {
  rhr: number | null;
  hrv: number | null;
  vo2: number | null;
  sleepH: number | null;
  bodyWtLb: number | null;
  fatigue: number | null;
  notes: string;
}

export interface TreadmillTestInput {
  actualDate: string;
  final5mHr: number | null;
  rpe: number | null;
  actualSpeed: number | null;
  actualIncline: number | null;
  actualMin: number | null;
  notes: string;
}

export interface TrainingState {
  version: 1;
  assumptions: GlobalAssumptions;
  exerciseConfigs: Record<string, ExerciseConfigOverride>;
  sessionLogs: Record<string, SessionLogInput>; // key: "w1-Monday"
  setLogs: Record<string, SetLogInput>; // key: "w1-<exerciseId>-s1"
  exerciseNotes: Record<string, string>; // key: "w1-<exerciseId>"
  garminDaily: Record<number, GarminDailyInput>; // key: days from the Week 1 Monday, from -7
  treadmillTests: Record<number, TreadmillTestInput>; // key: week (1,2,4,6,8,10,12)
}

export interface TrainingBlock {
  id: string;
  blockNumber: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  state: TrainingState;
}

export interface MultiBlockWorkbookState {
  version: 2;
  activeBlockId: string;
  blocks: TrainingBlock[];
}

export interface ComputeWorkbookOptions {
  asOf?: Date;
  /** Prior blocks in chronological order used to seed comparable history, difficulty trends, and PR baselines. */
  priorBlocks?: TrainingBlock[];
  /** Identity of the block currently being computed (for cross-block evidence labels). */
  currentBlockId?: string;
  currentBlockName?: string;
}

/** One calendar week of the programme. */
export interface ProgramWeek {
  /**
   * Training weeks keep their number (0..12). A vacation taken before week N, and
   * the return week after it, get fractional ids just below N so weeks still sort.
   */
  id: number;
  kind: 'training' | 'vacation' | 'return';
  /** The training week this is, or the one it leads into. */
  trainingWeek: number;
  phase: Phase;
  /** Days from the "Week 1 Monday" setting to this week's Monday. */
  startOffset: number;
}

export interface ComputedHrZones {
  estimatedMaxHr: number;
  activeMaxHr: number;
  aerobicLow: number;
  aerobicHigh: number;
  thresholdLow: number;
  thresholdHigh: number;
  intervalLow: number;
  intervalHigh: number;
  recoveryLow: number;
  recoveryHigh: number;
}

export type PersonalRecordKind = 'weight' | 'reps' | 'volume' | 'e1rm';

export interface PersonalRecord {
  kind: PersonalRecordKind;
  exerciseId: string;
  exerciseName: string;
  setNumber: number | null;
  label: string;
  value: number;
  previousValue: number;
  unit: string;
  loadLb: number | null;
  reps: number | null;
  isAddedSet: boolean;
}

export interface SessionRecapExerciseSummary {
  recommendation: string;
  exerciseId: string;
  exerciseName: string;
  completedSets: number;
  plannedSets: number;
  totalSets: number;
  volumeLbReps: number | null;
  deltaSummary: string | null;
  hasImprovement: boolean;
  hasRegression: boolean;
  isIncomplete: boolean;
  unloggedSetNumbers: number[];
  nextTargetLabel: string | null;
  nextTargetWeekLabel: string | null;
  isTargetOverridden: boolean;
  interveningPrescriptionLabel: string | null;
  records: PersonalRecord[];
}

export interface ComputedSessionRecap {
  completedSets: number;
  plannedSets: number;
  totalSets: number;
  totalVolumeLbReps: number;
  records: PersonalRecord[];
  comparisons: SessionRecapExerciseSummary[];
  improvements: SessionRecapExerciseSummary[];
  incompleteExercises: SessionRecapExerciseSummary[];
  nextTargets: SessionRecapExerciseSummary[];
}

export interface RecoveryMetricSnapshot {
  key: 'sleep' | 'hrv' | 'rhr' | 'vo2';
  label: string;
  unit: string;
  value: number | null;
  baseline: number | null;
  delta: number | null;
  dateIso: string | null;
  dateLabel: string | null;
  daysAgo: number | null;
  isStale: boolean;
}

export interface HighFatigueAdjustmentOption {
  exerciseId: string;
  exerciseName: string;
  currentLabel: string;
  suggestedOverride: NextTargetOverride;
  suggestedLabel: string;
  isAlreadyApplied: boolean;
}

export interface SessionRecoveryContext {
  dayIndex: number | null;
  dateIso: string;
  sleep: RecoveryMetricSnapshot;
  hrv: RecoveryMetricSnapshot;
  rhr: RecoveryMetricSnapshot;
  vo2: RecoveryMetricSnapshot;
  todayFatigue: number | null;
  latestFatigue: {
    value: number;
    dateIso: string;
    dateLabel: string;
    daysAgo: number;
    isStale: boolean;
  } | null;
  isHighFatigue: boolean;
  suggestedAdjustments: HighFatigueAdjustmentOption[];
}

export interface ComputedSession {
  key: string;
  week: number;
  day: DayOfWeek; // identifies the workout; see calendarDay for when it happens
  /** Day the workout lands on after break days, or null when it was dropped. */
  calendarDay: CalendarDay | null;
  dateIso: string; // '' when dropped
  dateLabel: string; // e.g. "Mon 1/4"
  shortDate: string; // e.g. "1/4/27"
  gym: GymLocation;
  defaultGym: GymLocation;
  isGymOverridden: boolean;
  trainingFocus: string;
  phase: Phase;
  plannedCardio: string;
  originalCardio?: string;
  planMin: number;
  intensity: string;
  hrZoneType: HrZoneType;
  hrLow: number;
  hrHigh: number;
  actualMin: number | null;
  actualMode: string;
  avgHr: number | null;
  hardMin: number | null;
  status: SessionStatus;
  startedAt?: number;
  finishedAt?: number;
  lastExercise?: string;
  addedExercises?: SessionLogInput['addedExercises'];
  addedSets?: SessionLogInput['addedSets'];
  notes: string;
  recap: ComputedSessionRecap;
  recovery: SessionRecoveryContext;
}

export interface ComparableSetSnapshot {
  setNumber: number;
  isFinalPlannedSet: boolean;
  actualLb: number | null;
  actualReps: number;
  rpe: number;
  rpeSource: RpeSource;
}

export interface PreviousComparableExercise {
  blockId?: string;
  blockName?: string;
  exercisePlanKey: string;
  week: number;
  day: DayOfWeek;
  calendarDay: CalendarDay;
  dateIso: string;
  dateLabel: string;
  shortDate: string;
  exerciseName: string;
  loadMode: LoadMode;
  planSets: number;
  finalLb: number | null;
  finalReps: number;
  finalRpe: number;
  finalRpeSource: RpeSource;
  volumeLbReps: number | null;
  sets: ComparableSetSnapshot[];
}

export interface SetComparisonDelta {
  loadDeltaLb: number | null;
  repsDelta: number;
  rpeDelta: number | null;
  summary: string;
}

export interface ExerciseLiveFeedback {
  remainingPlannedSets: number;
  nextSetNumber: number | null;
  nextSetKey: string | null;
  nextSetLabel: string | null;
  isProvisional: boolean;
  latestDeltaLabel: string | null;
}

export interface ResumeSetTarget {
  week: number;
  day: DayOfWeek;
  exerciseId: string;
  exerciseName: string;
  setNumber: number;
  setKey: string;
  label: string;
  isCurrentSession: boolean;
}

export interface ComputedSetLog {
  key: string;
  exercisePlanKey: string;
  exerciseId: string;
  exerciseName: string;
  category: ExerciseCategory;
  week: number;
  day: DayOfWeek;
  calendarDay: CalendarDay | null;
  dateIso: string;
  shortDate: string;
  setNumber: number; // 1..8
  /** In use this week: planned, or added by the user. */
  planActive: boolean;
  /** Added by the user on top of the plan. */
  isAdded: boolean;
  planLb: number | null;
  planReps: number | null;
  actualLb: number | null;
  actualReps: number | null;
  rpe: number | null;
  rpeSource: RpeSource | null;
  isRpeEstimated: boolean;
  previousSet: ComparableSetSnapshot | null;
  comparisonDelta: SetComparisonDelta | null;
  validationErrors: SetValidationErrors;
  hasValidationError: boolean;
  isLogged: boolean;
  volumeLbReps: number | null;
  e1rmLb: number | null;
  tracksE1rm: boolean;
  loadMode: LoadMode;
  status: SetStatus;
  /** Set when the entered weight is over the no-rack limit. */
  noRackWarning: string | null;
  notes: string;
  setIndexGlobal: number;
}

export interface NextTargetSummary {
  week: number | null;
  weekLabel: string | null;
  loadLb: number | null;
  reps: number;
  label: string;
  calculatedLoadLb: number | null;
  calculatedReps: number;
  calculatedLabel: string;
  isOverridden: boolean;
  canAdjustNextTarget: boolean;
  interveningLightWeeks: string[];
  interveningPrescriptionLabel: string | null;
}

export interface ComputedExercisePlan {
  key: string;
  week: number;
  day: DayOfWeek;
  calendarDay: CalendarDay | null;
  gym: GymLocation;
  dateIso: string;
  shortDate: string;
  phase: Phase;
  exerciseId: string;
  exerciseName: string;
  baseExerciseName: string;
  plannedExerciseName: string;
  plannedVariationId: string;
  activeVariationId: string;
  isSwapped: boolean;
  isSessionSwap: boolean;
  isHistoryLocked: boolean;
  variationEquipment: string;
  variationCue: string;
  variationGymFit: 'Apartment' | 'Office' | 'Both';
  isAvailableAtGym: boolean;
  dbRackWarning: string | null;
  /** Safety reminder for a light barbell lift done without a rack. */
  noRackNote: string | null;
  /** The warning for the heaviest set entered over the no-rack limit. */
  noRackWarning: string | null;
  goalWeightLb: number | null;
  inMaintenanceMode: boolean;
  maintenanceRepRangeLabel: string | null;
  category: ExerciseCategory;
  loadMode: LoadMode;
  tracksE1rm: boolean;
  planSets: number;
  /** Sets the user added on top of the plan. */
  addedSets: number;
  totalSets: number;
  baseTopLb: number | null;
  calculatedBaseTopLb: number | null;
  /** The weights this week started from, before any limit or week-type adjustment. */
  carriedLoad: CarriedLoad;
  planTopLb: number | null;
  /** Logged sets, planned and added. */
  completedSets: number;
  finalLb: number | null;
  finalReps: number | null;
  finalRpe: number | null;
  finalRpeSource: RpeSource | null;
  needsRpeConfirmation: boolean;
  comparableTrackKey: string;
  previousComparable: PreviousComparableExercise | null;
  liveFeedback: ExerciseLiveFeedback;
  records: PersonalRecord[];
  volumeLbReps: number | null;
  finalE1rmLb: number | null;
  /** The best estimated max from the final planned set and any added sets. */
  bestE1rmLb: number | null;
  action: ProgressionAction;
  nextBaseLb: number | null;
  targetFinalReps: number;
  calculatedTargetFinalReps: number;
  isTargetOverridden: boolean;
  targetOverride: NextTargetOverride | null;
  nextTargetFinalReps: number;
  plannedTargetLabel: string;
  increaseThresholdLabel: string | null;
  nextRegularTarget: NextTargetSummary | null;
  decisionReason: string;
  earlierSetIssues: string[];
  heldByEarlierSet: boolean;
  repeatedDifficultyReview: RepeatedDifficultyReview | null;
  effortEfficiencyProgress: EffortEfficiencyProgress | null;
  plateauReview: PlateauReview | null;
  incrementLb: number | null;
  setRangeLabel: string;
  notes: string;
  sets: ComputedSetLog[];
}

export interface ComputedGarminDay {
  dayIndex: number; // days from the Week 1 Monday; -7 is the first day of Week 0
  week: number;
  dateIso: string;
  dateLabel: string; // e.g. "Mon 1/4"
  rhr: number | null;
  hrv: number | null;
  vo2: number | null;
  sleepH: number | null;
  bodyWtLb: number | null;
  fatigue: number | null;
  rhr7dAvg: number | null;
  rhr28dAvg: number | null;
  hrv7dAvg: number | null;
  hrv28dAvg: number | null;
  sleep7dAvg: number | null;
  sleep28dAvg: number | null;
  vo27dAvg: number | null;
  notes: string;
}

export interface ComputedTreadmillTest {
  week: number;
  plannedDateIso: string; // '' when its workout was dropped
  plannedDateLabel: string; // e.g. "Jan 7", or "Dropped"
  actualDate: string;
  speedMph: number;
  inclinePct: number;
  durationMin: number;
  final5mHr: number | null;
  rpe: number | null;
  matchedSettings: '' | 'Yes' | 'No';
  hrVsBaseline: number | null;
  actualSpeed: number | null;
  actualIncline: number | null;
  actualMin: number | null;
  notes: string;
}

export interface ComputedWeeklyMetric {
  week: number;
  weekStartIso: string;
  weekStartLabel: string; // e.g. "Jan 4"
  phase: Phase;
  sessionsDone: number;
  sessionsPlanned: number;
  /** Workouts pushed past Sunday by break days and not completed anyway. */
  sessionsDropped: number;
  planMin: number;
  actualMin: number | null;
  /** Weekly target before any extra exercises or sets were added. */
  setTarget: number;
  plannedSets: number;
  loggedSets: number;
  volumeLbReps: number | null;
  benchE1rm: number | null;
  squatE1rm: number | null;
  deadliftE1rm: number | null;
  rhrMean: number | null;
  rhr7dEnd: number | null;
  rhr28dEnd: number | null;
  hrvMean: number | null;
  sleepHAvg: number | null;
  vo2Mean: number | null;
  testHr: number | null;
  cardioCompletion: number | null;
}

export interface StrengthMilestone {
  qualifyingWeeks:number[];
  id: 'bench' | 'squat' | 'deadlift';
  label: string;
  plateLabel: string;
  maintenanceRepRange: string;
  reportedE1rm: number;
  bestLoggedE1rm: number | null;
  bestWorkingSetOverall: { weightLb: number; reps: number; rpe: number | null } | null;
  bestWorkingSetAtGoal: { weightLb: number; reps: number; rpe: number | null } | null;
  isMaintaining: boolean;
  goalLb: number;
  pctOfGoal: number | null;
  baselineWeight: number;
  baselineReps: number;
}

export interface RecoveryMilestone {
  id: 'rhr' | 'vo2' | 'treadmill';
  label: string;
  unit: string;
  baseline: number | null;
  latest: number | null;
  target: number | null;
  change: number | null;
}

export interface ComputedDashboard {
  strengthMilestones: StrengthMilestone[];
  recoveryMilestones: RecoveryMilestone[];
  adherence: {
    sessionsDone: number;
    sessionsPlanned: number; // includes dropped workouts
    sessionsDropped: number;
    sessionsPct: number;
    cardioMinDone: number;
    cardioMinPlanned: number;
    cardioPct: number;
    setsDone: number;
    setsPlanned: number;
    setsPct: number;
  };
}

export interface ReassessComparablePoint {
  week: number;
  weekLabel: string;
  dateIso: string;
  dateLabel: string;
  finalLb: number | null;
  finalReps: number;
  finalRpe: number;
  finalRpeSource: RpeSource;
}

export interface ReassessExerciseComparison {
  exerciseId: string;
  exerciseName: string;
  day: DayOfWeek;
  category: ExerciseCategory;
  loadMode: LoadMode;
  comparableTrackKey: string;
  sessionCount: number;
  hasMultipleSessions: boolean;
  first: ReassessComparablePoint;
  latest: ReassessComparablePoint;
  loadDeltaLb: number | null;
  repsDelta: number | null;
  rpeDelta: number | null;
  summary: string;
}

export interface ReassessBig3Progression {
  id: 'bench' | 'squat' | 'deadlift';
  exerciseId: 'bench-press' | 'back-squat' | 'deadlift';
  label: string;
  plateLabel: string;
  goalLb: number;
  loggedCount: number;
  firstE1rmLb: number | null;
  firstWeekLabel: string | null;
  latestE1rmLb: number | null;
  latestWeekLabel: string | null;
  bestE1rmLb: number | null;
  e1rmDeltaLb: number | null;
  pctOfGoal: number | null;
  isMaintaining: boolean;
  bestWorkingSetOverall: { weightLb: number; reps: number; rpe: number | null } | null;
  bestWorkingSetAtGoal: { weightLb: number; reps: number; rpe: number | null } | null;
}

export interface ReassessTreadmillSummary {
  protocolLabel: string;
  completedMatchedCount: number;
  unmatchedCount: number;
  totalScheduledCount: number;
  first: { week: number; weekLabel: string; dateLabel: string; final5mHr: number } | null;
  latest: { week: number; weekLabel: string; dateLabel: string; final5mHr: number } | null;
  hrDeltaBpm: number | null;
}

export interface ReassessCardioSummary {
  completedMin: number | null;
  plannedMin: number;
  completionPct: number | null;
  loggedSessionsCount: number;
  scheduledSessionsCount: number;
}

export interface ReassessConsistencySummary {
  completedWorkouts: number;
  scheduledWorkouts: number;
  droppedWorkouts: number;
  skippedWorkouts: number;
  remainingWorkouts: number;
  vacationWeeksExcluded: number;
  breakDaysExcluded: number;
  completionPct: number | null;
}

export interface ReassessFlaggedExercise {
  exerciseId: string;
  exerciseName: string;
  day: DayOfWeek;
  kind: 'repeated-difficulty' | 'plateau';
  week: number;
  weekLabel: string;
  alreadyReduced: boolean;
  isApplied: boolean;
  reason: string;
  evidenceSummaries: string[];
  suggestedOverride: NextTargetOverride | null;
  suggestedLabel: string | null;
}

export type GoalTrendForecastStatus =
  | 'projected'
  | 'goal-met'
  | 'insufficient-history'
  | 'no-projection';

export interface GoalTrendForecastSourceSession {
  blockId?: string;
  blockName?: string;
  week: number;
  weekLabel: string;
  dateIso: string;
  dateLabel: string;
  finalLb: number;
  finalReps: number;
  finalRpe: number;
}

export interface GoalTrendForecast {
  id: 'bench' | 'squat' | 'deadlift';
  exerciseId: 'bench-press' | 'back-squat' | 'deadlift';
  label: string;
  goalLb: number;
  status: GoalTrendForecastStatus;
  statusLabel: string;
  currentLoadLb: number | null;
  remainingLb: number | null;
  qualifyingCount: number;
  requiredCount: number;
  sourceSessions: GoalTrendForecastSourceSession[];
  deltasLb: number[];
  medianDeltaLb: number | null;
  estimatedSessions: number | null;
  assumptions: string[];
  reason: string;
}

export interface ComputedReassessReview {
  exerciseComparisons: ReassessExerciseComparison[];
  big3Progression: ReassessBig3Progression[];
  treadmill: ReassessTreadmillSummary;
  cardio: ReassessCardioSummary;
  consistency: ReassessConsistencySummary;
  flaggedExercises: ReassessFlaggedExercise[];
  goalForecasts: GoalTrendForecast[];
  roadmap: {
    activeMacroPhase: 1 | 2 | 3 | 4;
    phaseName: string;
    weeksRange: string;
    focusSummary: string;
    graduationCriteria: string[];
    strengthMilestones: StrengthMilestone[];
    recoveryMilestones: RecoveryMilestone[];
  };
}

export interface DraftExerciseSeed {
  exerciseId: string;
  exerciseName: string;
  baseExerciseName: string;
  day: DayOfWeek;
  gym: GymLocation;
  category: ExerciseCategory;
  activeVariationId: string;
  customVariationName?: string;
  loadMode: LoadMode;
  incrementLb: number | null;
  startingTopLoadLb: number | null;
  startingFinalReps: number;
  priorTargetLabel: string;
  hasUnresolvedDifficulty: boolean;
  hasUnresolvedPlateau: boolean;
  alreadyReduced: boolean;
  adjustmentNote: string | null;
}

export interface NextBlockDraft {
  draftBlockId: string;
  sourceBlockId: string;
  sourceBlockName: string;
  blockNumber: number;
  name: string;
  week1Monday: string;
  activeMacroPhase: 1 | 2 | 3 | 4;
  benchGoalLb: number;
  squatGoalLb: number;
  deadliftGoalLb: number;
  rhrAspiration: number;
  longTermVo2Target: number;
  noRackPressLimitLb: number;
  noRackSquatLimitLb: number;
  focusSuggestions: string[];
  exercises: DraftExerciseSeed[];
  alreadyGeneratedBlockId: string | null;
}

export interface ComputedWorkbook {
  progress: {
    week: number | null;
    due: number;
    done: number;
    adherence: number | null;
    completion: number;
    streak: number;
  };
  hrZones: ComputedHrZones;
  sessions: ComputedSession[];
  exercisePlans: ComputedExercisePlan[];
  setLogs: ComputedSetLog[];
  garminDays: ComputedGarminDay[];
  treadmillTests: ComputedTreadmillTest[];
  weeklyMetrics: ComputedWeeklyMetric[];
  dashboard: ComputedDashboard;
  reassess: ComputedReassessReview;
  /** Every calendar week of the programme in order, vacations and return weeks included. */
  timeline: ProgramWeek[];
}

export interface IntervalStep {
  label: string;
  kind: 'warmup' | 'hard' | 'recovery' | 'cooldown' | 'test-steady' | 'test-window';
  durationSec: number;
  targetHrLabel: string;
}

export interface IntervalProtocol {
  id: string;
  title: string;
  summary: string;
  weeksLabel: string;
  totalMinutes: number;
  steps: IntervalStep[];
}
