import { DAYS_ORDER, SESSION_TEMPLATES, WEEKS_ORDER, getWeekPhase } from '../data/templateData';
import type {
  CalendarDay,
  DayOfWeek,
  GlobalAssumptions,
  ProgramWeek,
  SessionTemplate,
  TrainingState,
} from './types';

// A vacation before week 5 is week 4.25 and its return week 4.5: both sort between
// weeks 4 and 5, so every "from this week on" comparison keeps working.
const VACATION_OFFSET = 0.75;
const RETURN_OFFSET = 0.5;

export function vacationWeekId(trainingWeek: number): number {
  return trainingWeek - VACATION_OFFSET;
}

export function returnWeekId(trainingWeek: number): number {
  return trainingWeek - RETURN_OFFSET;
}

/** What kind of week an id refers to, whether or not it is on the current timeline. */
export function describeWeek(week: number): Pick<ProgramWeek, 'kind' | 'trainingWeek' | 'phase'> {
  if (Number.isInteger(week)) {
    return { kind: 'training', trainingWeek: week, phase: getWeekPhase(week) };
  }
  const trainingWeek = Math.ceil(week) + 0; // + 0 turns -0 into 0
  return week === returnWeekId(trainingWeek)
    ? { kind: 'return', trainingWeek, phase: 'Warm-up' }
    : { kind: 'vacation', trainingWeek, phase: 'Vacation' };
}

/** Short label for pills, tables and charts: "W5", "V5" (vacation) or "R5" (return week). */
export function weekLabel(week: number): string {
  const { kind, trainingWeek } = describeWeek(week);
  return `${kind === 'training' ? 'W' : kind === 'vacation' ? 'V' : 'R'}${trainingWeek}`;
}

/** Full label for headings and filters. */
export function weekName(week: number): string {
  const { kind, trainingWeek } = describeWeek(week);
  if (kind === 'vacation') return `Vacation before Week ${trainingWeek}`;
  if (kind === 'return') return `Return Warm-up before Week ${trainingWeek}`;
  return week === 0 ? 'Week 0 (Warm-up)' : `Week ${week}`;
}

/** Calendar days are counted from the "Week 1 Monday" setting, so Week 0 starts at -7. */
export const FIRST_DAY_INDEX = -7;

/** The programme's calendar weeks in order, with each vacation adding two weeks. */
export function getTimeline(
  assumptions: Pick<GlobalAssumptions, 'vacationWeeks'>
): ProgramWeek[] {
  const ids = WEEKS_ORDER.flatMap((week) =>
    assumptions.vacationWeeks.includes(week)
      ? [vacationWeekId(week), returnWeekId(week), week]
      : [week]
  );
  return ids.map((id, index) => ({ id, ...describeWeek(id), startOffset: FIRST_DAY_INDEX + index * 7 }));
}

export function lastDayIndex(timeline: ProgramWeek[]): number {
  return FIRST_DAY_INDEX + timeline.length * 7 - 1;
}

/** The week a calendar day falls in. */
export function weekAtDayIndex(timeline: ProgramWeek[], dayIndex: number): ProgramWeek {
  return timeline[Math.floor((dayIndex - FIRST_DAY_INDEX) / 7)];
}

/** Pushes a training week, and everything after it, back behind a vacation and a return week. */
export function markVacationWeek(state: TrainingState, trainingWeek: number): TrainingState {
  const { vacationWeeks } = state.assumptions;
  const isTrainingWeek = (WEEKS_ORDER as readonly number[]).includes(trainingWeek);
  if (!isTrainingWeek || vacationWeeks.includes(trainingWeek)) return state;
  // Its break days belonged to the dates that are now the vacation
  const breakDays = { ...state.assumptions.breakDays };
  delete breakDays[weekKey(trainingWeek)];
  return {
    ...state,
    assumptions: {
      ...state.assumptions,
      breakDays,
      vacationWeeks: [...vacationWeeks, trainingWeek].sort((a, b) => a - b),
    },
  };
}

/**
 * Undoes a vacation, restoring the dates. Anything logged in the return week is
 * kept; break days the training week had before the vacation are not brought back.
 */
export function removeVacationWeek(state: TrainingState, trainingWeek: number): TrainingState {
  const { vacationWeeks, breakDays } = state.assumptions;
  if (!vacationWeeks.includes(trainingWeek)) return state;
  const keptBreakDays = { ...breakDays };
  delete keptBreakDays[weekKey(returnWeekId(trainingWeek))];
  return {
    ...state,
    assumptions: {
      ...state.assumptions,
      vacationWeeks: vacationWeeks.filter((w) => w !== trainingWeek),
      breakDays: keptBreakDays,
    },
  };
}

export function isRebuildWeek(week: number, assumptions?: GlobalAssumptions): boolean {
  return describeWeek(week).kind === 'return' ||
    (week === 0 && (assumptions?.laterBlock === true || (assumptions?.activeMacroPhase ?? 1) > 1));
}

export function getWeekSessionTemplates(week: number, assumptions?: GlobalAssumptions): SessionTemplate[] {
  const { kind, phase } = describeWeek(week);
  if (kind === 'vacation') return [];
  if (!isRebuildWeek(week, assumptions)) return SESSION_TEMPLATES.filter((tpl) => tpl.week === week);

  // Keep the office days and keys. Move the elliptical primer onto push day.
  const warmup = SESSION_TEMPLATES.filter((tpl) => tpl.week === 0);
  const { plannedCardio, planMin, intensity, hrZoneType } = warmup[0];
  return warmup.filter((tpl) => ['Tuesday', 'Wednesday', 'Friday'].includes(tpl.day))
    .map((tpl) => ({
      ...tpl, week, phase,
      ...(tpl.day === 'Tuesday' ? { plannedCardio, planMin, intensity, hrZoneType } : {}),
    }));
}

/** Calendar slots of a training week; workouts default to the first five. */
export const CALENDAR_DAYS: CalendarDay[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

/** Break days a week absorbs before workouts start falling off the end of Sunday. */
export const WEEKEND_BUFFER_DAYS = 2;

/**
 * Prefix shared by every saved key that belongs to a week, e.g. "w3" in "w3-Monday".
 * Return weeks use their own prefix ("r5"), so they never touch a training week's logs.
 */
export function weekKey(week: number): string {
  return weekLabel(week).toLowerCase();
}

/** Calendar slots (0 = Monday … 6 = Sunday) the user marked as breaks in a week. */
export function getBreakSlots(assumptions: GlobalAssumptions, week: number): number[] {
  return assumptions.breakDays[weekKey(week)] ?? [];
}

/**
 * Calendar slot of each workout, in Mon–Fri workout order. Workouts fill the
 * days that are not breaks; any that no longer fit by Sunday are dropped (null).
 */
export function getWorkoutSlots(breakSlots: number[]): Array<number | null> {
  const open = CALENDAR_DAYS.map((_, slot) => slot).filter((s) => !breakSlots.includes(s));
  return [0, 1, 2, 3, 4].map((order) => open[order] ?? null);
}

/**
 * A break moves its workout and every later one that week, so it is only possible
 * while none of those is done: a finished workout keeps the date it was done on.
 */
export function canTakeBreakDay(
  state: TrainingState,
  week: number,
  workoutDay: DayOfWeek
): boolean {
  const slots = getWorkoutSlots(getBreakSlots(state.assumptions, week));
  const from = DAYS_ORDER.indexOf(workoutDay);
  if (!getWeekSessionTemplates(week, state.assumptions).some((tpl) => tpl.day === workoutDay)) return false;
  if (slots[from] === null) return false;
  return !DAYS_ORDER.some(
    (day, i) =>
      i >= from &&
      slots[i] !== null &&
      state.sessionLogs[`${weekKey(week)}-${day}`]?.status === 'Done'
  );
}

/** Turns the day a workout is currently planned on into a break day. */
export function markBreakDay(
  state: TrainingState,
  week: number,
  workoutDay: DayOfWeek
): TrainingState {
  if (!canTakeBreakDay(state, week, workoutDay)) return state;
  const current = getBreakSlots(state.assumptions, week);
  const slot = getWorkoutSlots(current)[DAYS_ORDER.indexOf(workoutDay)];
  if (slot === null) return state;
  return withBreakSlots(state, week, [...current, slot]);
}

/** Undoes a break day, pulling the rest of the week forward again. */
export function removeBreakDay(
  state: TrainingState,
  week: number,
  breakDay: CalendarDay
): TrainingState {
  const slot = CALENDAR_DAYS.indexOf(breakDay);
  const kept = getBreakSlots(state.assumptions, week).filter((s) => s !== slot);
  // A break after the last workout moves nothing; keeping it would surprise the user later
  const lastWorkoutSlot = getWorkoutSlots(kept)[4] ?? CALENDAR_DAYS.length;
  return withBreakSlots(state, week, kept.filter((s) => s < lastWorkoutSlot));
}

/** Keeps only well-formed vacations and break days from saved or imported data. */
export function sanitizeSchedule(raw: {
  vacationWeeks?: unknown;
  breakDays?: unknown;
}): Pick<GlobalAssumptions, 'vacationWeeks' | 'breakDays'> {
  const rawVacations = Array.isArray(raw.vacationWeeks) ? raw.vacationWeeks : [];
  const vacationWeeks = WEEKS_ORDER.filter((week) => rawVacations.includes(week));

  const breakDays: GlobalAssumptions['breakDays'] = {};
  const rawBreaks =
    raw.breakDays && typeof raw.breakDays === 'object'
      ? (raw.breakDays as Record<string, unknown>)
      : {};
  for (const { id } of getTimeline({ vacationWeeks })) {
    const slots = rawBreaks[weekKey(id)];
    if (!Array.isArray(slots)) continue;
    const valid = CALENDAR_DAYS.map((_, slot) => slot).filter((s) => slots.includes(s));
    if (valid.length > 0) breakDays[weekKey(id)] = valid;
  }
  return { vacationWeeks, breakDays };
}

function withBreakSlots(state: TrainingState, week: number, slots: number[]): TrainingState {
  const breakDays = { ...state.assumptions.breakDays };
  if (slots.length > 0) breakDays[weekKey(week)] = [...slots].sort((a, b) => a - b);
  else delete breakDays[weekKey(week)];
  return { ...state, assumptions: { ...state.assumptions, breakDays } };
}
