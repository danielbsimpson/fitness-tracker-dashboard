import {
  getDefaultVo2BaselineReference,
  getMacroPhase,
  getPhaseRhrRange,
  getPhaseTreadmillDropBpm,
  getPhaseVo2Target,
} from '../data/longTermRoadmap';
import { detectTodayWeekAndDay } from './calculations';
import { weekLabel, weekName } from './schedule';
import type {
  CalendarDay,
  ComputedWorkbook,
  DayOfWeek,
  GlobalAssumptions,
  HrZoneType,
  MacroPhaseBlueprint,
  Phase,
  ProgramWeek,
  SessionStatus,
  StrengthMilestone,
} from './types';

export type DashboardScope = 'week' | 'month' | 'phase';

export interface AdherenceSlice {
  sessionsDone: number;
  sessionsPlanned: number;
  sessionsDropped: number;
  sessionsPct: number;
  cardioMinDone: number;
  cardioMinPlanned: number;
  cardioPct: number;
  setsDone: number;
  setsPlanned: number;
  setsPct: number;
  qualitySessionsDone: number;
  qualitySessionsPlanned: number;
  overallPct: number;
}

export interface WeekDayProgressItem {
  day: DayOfWeek;
  calendarDay: CalendarDay | null;
  dateLabel: string;
  trainingFocus: string;
  status: SessionStatus;
  cardioDoneMin: number;
  cardioPlanMin: number;
  setsDone: number;
  setsPlanned: number;
  hrZoneType: HrZoneType;
  isDropped: boolean;
}

export interface WeekStripItem {
  weekId: number;
  label: string;
  phase: Phase;
  kind: ProgramWeek['kind'];
  isCurrent: boolean;
  sessionsDone: number;
  sessionsPlanned: number;
  setsDone: number;
  setsPlanned: number;
  cardioDone: number;
  cardioPlanned: number;
  completionPct: number;
  status: 'completed' | 'in-progress' | 'upcoming' | 'vacation';
}

export interface TimeHorizonProgress {
  focusWeekInfo: {
    weekId: number;
    label: string;
    name: string;
    phase: Phase;
    kind: ProgramWeek['kind'];
    trainingWeek: number;
    weekIndexInTimeline: number;
    totalTimelineWeeks: number;
    weekStartLabel: string;
  };
  week: {
    label: string;
    sublabel: string;
    adherence: AdherenceSlice;
    days: WeekDayProgressItem[];
  };
  month: {
    monthNumber: 1 | 2 | 3;
    minTrainingWeek: number;
    maxTrainingWeek: number;
    label: string;
    sublabel: string;
    adherence: AdherenceSlice;
  };
  phase: {
    phaseNumber: MacroPhaseBlueprint['phaseNumber'];
    phaseName: string;
    weeksRange: string;
    label: string;
    sublabel: string;
    adherence: AdherenceSlice;
    weekStrip: WeekStripItem[];
    weeksCompleted: number;
    totalTrainingWeeks: number;
  };
}

export interface Vo2GoalProgressBar {
  hasData: boolean;
  latest: number | null;
  baseline: number | null;
  startValue: number;
  isEstimatedBaseline: boolean;
  phaseTarget: number;
  longTermTarget: number;
  change: number | null;
  phasePct: number;
  longTermPct: number;
}

export interface RhrGoalProgressBar {
  hasData: boolean;
  latest: number | null;
  startValue: number;
  phaseTarget: number;
  longTermTarget: number;
  change: number | null;
  phasePct: number;
  longTermPct: number;
}

export interface TreadmillGoalProgressBar {
  hasData: boolean;
  latest: number | null;
  baseline: number | null;
  target: number | null;
  targetDropBpm: number;
  change: number | null;
  phasePct: number;
}

export interface StrengthGoalProgressItem {
  milestone: StrengthMilestone;
  loggedPct: number;
  reportedPct: number;
}

export interface GoalProgressBars {
  phaseNumber: MacroPhaseBlueprint['phaseNumber'];
  vo2: Vo2GoalProgressBar;
  rhr: RhrGoalProgressBar;
  treadmill: TreadmillGoalProgressBar;
  strength: {
    maintainingCount: number;
    items: StrengthGoalProgressItem[];
  };
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

function computeAdherenceSlice(
  computed: ComputedWorkbook,
  weekIds: number[]
): AdherenceSlice {
  const idSet = new Set(weekIds);
  const wMetrics = computed.weeklyMetrics.filter((w) => idSet.has(w.week));
  const wSessions = computed.sessions.filter((s) => idSet.has(s.week));

  const sessionsDone = wMetrics.reduce((acc, w) => acc + w.sessionsDone, 0);
  const sessionsPlanned = wMetrics.reduce((acc, w) => acc + w.sessionsPlanned, 0);
  const sessionsDropped = wMetrics.reduce((acc, w) => acc + w.sessionsDropped, 0);
  const cardioMinDone = wMetrics.reduce((acc, w) => acc + (w.actualMin ?? 0), 0);
  const cardioMinPlanned = wMetrics.reduce((acc, w) => acc + w.planMin, 0);
  const setsDone = wMetrics.reduce((acc, w) => acc + w.loggedSets, 0);
  const setsPlanned = wMetrics.reduce((acc, w) => acc + w.plannedSets, 0);

  let qualitySessionsPlanned = 0;
  let qualitySessionsDone = 0;
  for (const s of wSessions) {
    if (s.hrZoneType === 'interval' || s.hrZoneType === 'threshold') {
      qualitySessionsPlanned++;
      if (s.status === 'Done' || (s.actualMin !== null && s.actualMin > 0)) {
        qualitySessionsDone++;
      }
    }
  }

  const sessionsPct = sessionsPlanned > 0 ? Math.min(1, sessionsDone / sessionsPlanned) : 0;
  const cardioPct = cardioMinPlanned > 0 ? Math.min(1, cardioMinDone / cardioMinPlanned) : 0;
  const setsPct = setsPlanned > 0 ? Math.min(1, setsDone / setsPlanned) : 0;

  const ratios: number[] = [];
  if (sessionsPlanned > 0) ratios.push(sessionsPct);
  if (cardioMinPlanned > 0) ratios.push(cardioPct);
  if (setsPlanned > 0) ratios.push(setsPct);
  const overallPct =
    ratios.length > 0 ? ratios.reduce((sum, r) => sum + r, 0) / ratios.length : 0;

  return {
    sessionsDone,
    sessionsPlanned,
    sessionsDropped,
    sessionsPct,
    cardioMinDone,
    cardioMinPlanned,
    cardioPct,
    setsDone,
    setsPlanned,
    setsPct,
    qualitySessionsDone,
    qualitySessionsPlanned,
    overallPct,
  };
}

export function computeTimeHorizonProgress(
  computed: ComputedWorkbook,
  assumptions: GlobalAssumptions,
  focusWeek?: number
): TimeHorizonProgress {
  const { timeline } = computed;
  const detectedWeek = detectTodayWeekAndDay(assumptions).week;

  let resolvedEntry =
    focusWeek !== undefined ? timeline.find((w) => w.id === focusWeek) : undefined;
  if (!resolvedEntry) {
    resolvedEntry = timeline.find((w) => w.id === detectedWeek);
  }
  if (!resolvedEntry) {
    resolvedEntry = timeline[0];
  }

  const resolvedWeek = resolvedEntry?.id ?? 0;
  const weekIdx = Math.max(
    0,
    timeline.findIndex((w) => w.id === resolvedWeek)
  );
  const trainingWeek = resolvedEntry?.trainingWeek ?? 0;
  const weekMetric = computed.weeklyMetrics.find((w) => w.week === resolvedWeek);

  const weekAdherence = computeAdherenceSlice(computed, [resolvedWeek]);
  const weekSessions = computed.sessions.filter((s) => s.week === resolvedWeek);
  const weekExercisePlans = computed.exercisePlans.filter((ep) => ep.week === resolvedWeek);

  const days: WeekDayProgressItem[] = weekSessions.map((s) => {
    const dayEps = weekExercisePlans.filter((ep) => ep.day === s.day);
    return {
      day: s.day,
      calendarDay: s.calendarDay,
      dateLabel: s.dateLabel,
      trainingFocus: s.trainingFocus,
      status: s.status,
      cardioDoneMin: s.actualMin ?? 0,
      cardioPlanMin: s.planMin,
      setsDone: dayEps.reduce((acc, ep) => acc + ep.completedSets, 0),
      setsPlanned: dayEps.reduce((acc, ep) => acc + ep.totalSets, 0),
      hrZoneType: s.hrZoneType,
      isDropped: s.calendarDay === null,
    };
  });

  const monthNumber: 1 | 2 | 3 = trainingWeek <= 4 ? 1 : trainingWeek <= 8 ? 2 : 3;
  const minTrainingWeek =
    monthNumber === 1 ? (trainingWeek === 0 ? 0 : 1) : monthNumber === 2 ? 5 : 9;
  const maxTrainingWeek = monthNumber === 1 ? 4 : monthNumber === 2 ? 8 : 12;
  const monthWeekIds = timeline
    .filter((w) => w.trainingWeek >= minTrainingWeek && w.trainingWeek <= maxTrainingWeek)
    .map((w) => w.id);
  const monthAdherence = computeAdherenceSlice(computed, monthWeekIds);

  const activePhase = getMacroPhase(assumptions.activeMacroPhase);
  const phaseWeekIds = timeline.map((w) => w.id);
  const phaseAdherence = computeAdherenceSlice(computed, phaseWeekIds);

  const weekStrip: WeekStripItem[] = timeline.map((w) => {
    const wm = computed.weeklyMetrics.find((m) => m.week === w.id);
    const sessionsDone = wm?.sessionsDone ?? 0;
    const sessionsPlanned = wm?.sessionsPlanned ?? 0;
    const setsDone = wm?.loggedSets ?? 0;
    const setsPlanned = wm?.plannedSets ?? 0;
    const cardioDone = wm?.actualMin ?? 0;
    const cardioPlanned = wm?.planMin ?? 0;

    const slice = computeAdherenceSlice(computed, [w.id]);
    const status: WeekStripItem['status'] =
      w.kind === 'vacation'
        ? 'vacation'
        : sessionsPlanned > 0 && sessionsDone >= sessionsPlanned
          ? 'completed'
          : sessionsDone > 0 || setsDone > 0 || cardioDone > 0
            ? 'in-progress'
            : 'upcoming';

    return {
      weekId: w.id,
      label: weekLabel(w.id),
      phase: w.phase,
      kind: w.kind,
      isCurrent: w.id === resolvedWeek,
      sessionsDone,
      sessionsPlanned,
      setsDone,
      setsPlanned,
      cardioDone,
      cardioPlanned,
      completionPct: Math.round(clampPct(slice.overallPct * 100)),
      status,
    };
  });

  const nonVacationStrip = weekStrip.filter((item) => item.kind !== 'vacation');
  const weeksCompleted = nonVacationStrip.filter((item) => item.status === 'completed').length;

  return {
    focusWeekInfo: {
      weekId: resolvedWeek,
      label: weekLabel(resolvedWeek),
      name: weekName(resolvedWeek),
      phase: resolvedEntry?.phase ?? 'Warm-up',
      kind: resolvedEntry?.kind ?? 'training',
      trainingWeek,
      weekIndexInTimeline: weekIdx + 1,
      totalTimelineWeeks: timeline.length,
      weekStartLabel: weekMetric?.weekStartLabel ?? '',
    },
    week: {
      label: weekLabel(resolvedWeek),
      sublabel: `${resolvedEntry?.phase ?? 'Warm-up'}${weekMetric?.weekStartLabel ? ` · ${weekMetric.weekStartLabel}` : ''}`,
      adherence: weekAdherence,
      days,
    },
    month: {
      monthNumber,
      minTrainingWeek,
      maxTrainingWeek,
      label: `Month ${monthNumber} of 3`,
      sublabel: `W${minTrainingWeek}–W${maxTrainingWeek}`,
      adherence: monthAdherence,
    },
    phase: {
      phaseNumber: activePhase.phaseNumber,
      phaseName: activePhase.name,
      weeksRange: activePhase.weeksRange,
      label: `Phase ${activePhase.phaseNumber}`,
      sublabel: activePhase.weeksRange,
      adherence: phaseAdherence,
      weekStrip,
      weeksCompleted,
      totalTrainingWeeks: nonVacationStrip.length,
    },
  };
}

export function computeGoalProgressBars(
  computed: ComputedWorkbook,
  assumptions: GlobalAssumptions
): GoalProgressBars {
  const activePhase = getMacroPhase(assumptions.activeMacroPhase);
  const { recoveryMilestones, strengthMilestones } = computed.dashboard;

  const vo2Ms = recoveryMilestones.find((m) => m.id === 'vo2');
  const vo2Start =
    vo2Ms?.baseline ?? getDefaultVo2BaselineReference(assumptions.longTermVo2Target);
  const vo2PhaseTarget =
    vo2Ms?.target ?? getPhaseVo2Target(activePhase, assumptions, vo2Ms?.baseline ?? null);
  const vo2LongTermTarget = assumptions.longTermVo2Target;
  const vo2HasData = vo2Ms?.latest !== null && vo2Ms?.latest !== undefined;
  const vo2Latest = vo2Ms?.latest ?? null;
  const vo2PhasePct = !vo2HasData
    ? 0
    : vo2PhaseTarget <= vo2Start
      ? vo2Latest! >= vo2PhaseTarget
        ? 100
        : 0
      : clampPct(((vo2Latest! - vo2Start) / (vo2PhaseTarget - vo2Start)) * 100);
  const vo2LongTermPct = !vo2HasData
    ? 0
    : vo2LongTermTarget <= vo2Start
      ? vo2Latest! >= vo2LongTermTarget
        ? 100
        : 0
      : clampPct(((vo2Latest! - vo2Start) / (vo2LongTermTarget - vo2Start)) * 100);

  const rhrMs = recoveryMilestones.find((m) => m.id === 'rhr');
  const rhrStart = assumptions.baselineRhr;
  const rhrPhaseTarget =
    rhrMs?.target ?? getPhaseRhrRange(activePhase, assumptions).targetBpm;
  const rhrLongTermTarget = assumptions.longTermRhrTarget;
  const rhrHasData = rhrMs?.latest !== null && rhrMs?.latest !== undefined;
  const rhrLatest = rhrMs?.latest ?? null;
  const rhrPhasePct = !rhrHasData
    ? 0
    : rhrStart <= rhrPhaseTarget
      ? rhrLatest! <= rhrPhaseTarget
        ? 100
        : 0
      : clampPct(((rhrStart - rhrLatest!) / (rhrStart - rhrPhaseTarget)) * 100);
  const rhrLongTermPct = !rhrHasData
    ? 0
    : rhrStart <= rhrLongTermTarget
      ? rhrLatest! <= rhrLongTermTarget
        ? 100
        : 0
      : clampPct(((rhrStart - rhrLatest!) / (rhrStart - rhrLongTermTarget)) * 100);

  const tmMs = recoveryMilestones.find((m) => m.id === 'treadmill');
  const targetDropBpm = getPhaseTreadmillDropBpm(activePhase.phaseNumber);
  const tmBaseline = tmMs?.baseline ?? null;
  const tmLatest = tmMs?.latest ?? null;
  const tmTarget = tmMs?.target ?? (tmBaseline !== null ? tmBaseline - targetDropBpm : null);
  const tmHasData = tmBaseline !== null && tmLatest !== null;
  const tmPhasePct = !tmHasData
    ? 0
    : targetDropBpm <= 0
      ? 0
      : clampPct(((tmBaseline - tmLatest) / targetDropBpm) * 100);

  const strengthItems: StrengthGoalProgressItem[] = strengthMilestones.map((m) => ({
    milestone: m,
    loggedPct:
      m.bestLoggedE1rm !== null && m.goalLb > 0
        ? clampPct((m.bestLoggedE1rm / m.goalLb) * 100)
        : 0,
    reportedPct: m.goalLb > 0 ? clampPct((m.reportedE1rm / m.goalLb) * 100) : 0,
  }));

  return {
    phaseNumber: activePhase.phaseNumber,
    vo2: {
      hasData: vo2HasData,
      latest: vo2Latest,
      baseline: vo2Ms?.baseline ?? null,
      startValue: vo2Start,
      isEstimatedBaseline: (vo2Ms?.baseline ?? null) === null,
      phaseTarget: vo2PhaseTarget,
      longTermTarget: vo2LongTermTarget,
      change: vo2Ms?.change ?? null,
      phasePct: vo2PhasePct,
      longTermPct: vo2LongTermPct,
    },
    rhr: {
      hasData: rhrHasData,
      latest: rhrLatest,
      startValue: rhrStart,
      phaseTarget: rhrPhaseTarget,
      longTermTarget: rhrLongTermTarget,
      change: rhrMs?.change ?? null,
      phasePct: rhrPhasePct,
      longTermPct: rhrLongTermPct,
    },
    treadmill: {
      hasData: tmHasData,
      latest: tmLatest,
      baseline: tmBaseline,
      target: tmTarget,
      targetDropBpm,
      change: tmMs?.change ?? null,
      phasePct: tmPhasePct,
    },
    strength: {
      maintainingCount: strengthMilestones.filter((m) => m.isMaintaining).length,
      items: strengthItems,
    },
  };
}
