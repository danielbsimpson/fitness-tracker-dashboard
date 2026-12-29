import { WEEKS_ORDER } from '../data/templateData';
import type { CalendarDay, DayOfWeek, GlobalAssumptions, TrainingState } from './types';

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

/** Prefix shared by every saved key that belongs to a week, e.g. "w3" in "w3-Monday". */
export function weekKey(week: number): string {
  return `w${week}`;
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

/** Turns the day a workout is currently planned on into a break day. */
export function markBreakDay(
  state: TrainingState,
  week: number,
  workoutDay: DayOfWeek
): TrainingState {
  const current = getBreakSlots(state.assumptions, week);
  const slot = getWorkoutSlots(current)[CALENDAR_DAYS.indexOf(workoutDay)];
  if (slot === null || slot === undefined) return state;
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

/** Keeps only well-formed break days from saved or imported data. */
export function sanitizeBreakDays(raw: unknown): GlobalAssumptions['breakDays'] {
  const out: GlobalAssumptions['breakDays'] = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const week of WEEKS_ORDER) {
    const slots = (raw as Record<string, unknown>)[weekKey(week)];
    if (!Array.isArray(slots)) continue;
    const valid = CALENDAR_DAYS.map((_, slot) => slot).filter((s) => slots.includes(s));
    if (valid.length > 0) out[weekKey(week)] = valid;
  }
  return out;
}

function withBreakSlots(state: TrainingState, week: number, slots: number[]): TrainingState {
  const breakDays = { ...state.assumptions.breakDays };
  if (slots.length > 0) breakDays[weekKey(week)] = [...slots].sort((a, b) => a - b);
  else delete breakDays[weekKey(week)];
  return { ...state, assumptions: { ...state.assumptions, breakDays } };
}
