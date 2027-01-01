import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import {
  buildIntervalProtocolForWeek,
  canTakeVacation,
  computeWorkbook,
  detectTodayWeekAndDay,
} from '../calculations';
import {
  markBreakDay,
  markVacationWeek,
  removeVacationWeek,
  returnWeekId,
  vacationWeekId,
  weekLabel,
} from '../schedule';
import { validateAndNormalizeState } from '../storage';
import {
  applyExerciseSwap,
  findLastLoggedTopLoadForVariation,
  setSessionGymOverride,
} from '../swaps';
import type { SetLogInput, TrainingState } from '../types';

const set = (actualLb: number, actualReps: number, rpe: number): SetLogInput => ({
  actualLb,
  actualReps,
  rpe,
  notes: '',
});

/** Default programme: Week 0 starts Mon Dec 28, 2026 and Week 12 starts Mon Mar 22, 2027. */
function weekStarts(state: TrainingState) {
  return computeWorkbook(state).weeklyMetrics.map((m) => `${weekLabel(m.week)} ${m.weekStartIso}`);
}

describe('Vacation weeks', () => {
  it('inserts a vacation and a return week, then resumes on the missed training week', () => {
    expect(weekStarts(markVacationWeek(createDefaultTrainingState(), 5))).toEqual([
      'W0 2026-12-28',
      'W1 2027-01-04',
      'W2 2027-01-11',
      'W3 2027-01-18',
      'W4 2027-01-25',
      'V5 2027-02-01',
      'R5 2027-02-08',
      'W5 2027-02-15',
      'W6 2027-02-22',
      'W7 2027-03-01',
      'W8 2027-03-08',
      'W9 2027-03-15',
      'W10 2027-03-22',
      'W11 2027-03-29',
      'W12 2027-04-05',
    ]);
  });

  it('resumes the missed week on its normal days, without the break days it had before', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 3; i++) state = markBreakDay(state, 5, 'Monday');
    state = markBreakDay(state, 6, 'Monday');
    state = markVacationWeek(state, 5);

    const datesOf = (week: number) =>
      computeWorkbook(state)
        .sessions.filter((s) => s.week === week)
        .map((s) => s.dateIso);
    expect(datesOf(5)).toEqual([
      '2027-02-15',
      '2027-02-16',
      '2027-02-17',
      '2027-02-18',
      '2027-02-19',
    ]);
    expect(datesOf(6)[0]).toBe('2027-02-23');
  });

  it('restores the original dates when the vacation is removed', () => {
    const before = createDefaultTrainingState();
    const after = removeVacationWeek(markVacationWeek(before, 5), 5);

    expect(weekStarts(after)).toEqual(weekStarts(before));
    expect(after).toEqual(before);
  });

  it('shifts later weeks again for a second vacation, and ignores a repeat of the same one', () => {
    let state = markVacationWeek(createDefaultTrainingState(), 9);
    state = markVacationWeek(state, 2);

    const starts = weekStarts(state);
    expect(starts).toContain('V2 2027-01-11');
    expect(starts).toContain('W2 2027-01-25');
    expect(starts).toContain('V9 2027-03-15');
    expect(starts).toContain('W9 2027-03-29');
    expect(starts).toHaveLength(17);
    expect(markVacationWeek(state, 9)).toBe(state);
  });

  it('asks for nothing in the vacation week and never counts it against adherence', () => {
    const before = computeWorkbook(createDefaultTrainingState());
    const after = computeWorkbook(markVacationWeek(createDefaultTrainingState(), 5));
    const vacation = after.weeklyMetrics.find((m) => m.week === vacationWeekId(5))!;

    expect(vacation).toMatchObject({
      phase: 'Vacation',
      sessionsPlanned: 0,
      planMin: 0,
      plannedSets: 0,
    });
    expect(after.sessions.some((s) => s.week === vacationWeekId(5))).toBe(false);
    expect(after.exercisePlans.some((e) => e.week === vacationWeekId(5))).toBe(false);

    // Only the return week's own light work is added: 3 workouts, 45 easy minutes, 30 sets
    const { adherence } = after.dashboard;
    expect(adherence.sessionsPlanned).toBe(68);
    expect(adherence.cardioMinPlanned).toBe(before.dashboard.adherence.cardioMinPlanned + 45);
    expect(adherence.setsPlanned).toBe(before.dashboard.adherence.setsPlanned + 30);
  });

  it('prescribes a light ramp-in for the return week without touching the resumed base loads', () => {
    let state = createDefaultTrainingState();
    // Week 3 bench: all four sets done, one rep over target at RPE 8, so Week 5 goes up
    state.setLogs = {
      'w3-bench-press-s1': set(135, 8, 7),
      'w3-bench-press-s2': set(150, 8, 7),
      'w3-bench-press-s3': set(165, 6, 7),
      'w3-bench-press-s4': set(185, 6, 8),
    };
    const bench = (s: TrainingState, key: string) =>
      computeWorkbook(s).exercisePlans.find((e) => e.key === key)!;
    const resumedBase = bench(state, 'w5-bench-press').baseTopLb!;
    expect(resumedBase).toBeGreaterThan(185);

    state = markVacationWeek(state, 5);
    const returning = bench(state, 'r5-bench-press');
    expect(returning).toMatchObject({ phase: 'Warm-up', planSets: 2, baseTopLb: resumedBase });
    expect(returning.planTopLb! / resumedBase).toBeCloseTo(0.7, 1);

    const r5 = computeWorkbook(state).sessions.filter((s) => s.week === returnWeekId(5));
    expect(r5.map((s) => `${s.key} ${s.dateIso} ${s.planMin}m ${s.phase}`)).toEqual([
      'r5-Tuesday 2027-02-09 20m Warm-up',
      'r5-Wednesday 2027-02-10 15m Warm-up',
      'r5-Friday 2027-02-12 10m Warm-up',
    ]);

    // Logging the return week, even failing it, leaves Week 5 where it was
    state.setLogs = {
      ...state.setLogs,
      'r5-bench-press-s1': set(110, 10, 5),
      'r5-bench-press-s2': set(130, 3, 10),
    };
    expect(bench(state, 'r5-bench-press').completedSets).toBe(2);
    expect(bench(state, 'w5-bench-press').baseTopLb).toBe(resumedBase);
  });

  it('keeps Garmin entries on their calendar day and shifts treadmill tests', () => {
    const state = createDefaultTrainingState();
    const rhr = { hrv: null, vo2: null, sleepH: null, bodyWtLb: null, fatigue: null, notes: '' };
    state.garminDaily = { 30: { rhr: 61, ...rhr } }; // Wed Feb 3, 2027

    const { garminDays, treadmillTests, weeklyMetrics } = computeWorkbook(markVacationWeek(state, 5));

    expect(garminDays.find((d) => d.rhr === 61)).toMatchObject({
      dayIndex: 30,
      dateIso: '2027-02-03',
      week: vacationWeekId(5),
    });
    expect(weeklyMetrics.find((m) => m.week === vacationWeekId(5))?.rhrMean).toBe(61);
    expect(garminDays).toHaveLength(105);
    expect(garminDays.at(-1)).toMatchObject({ week: 12, dateIso: '2027-04-11' });
    expect(treadmillTests.map((t) => `${weekLabel(t.week)} ${t.plannedDateIso}`)).toEqual([
      'W1 2027-01-07',
      'W2 2027-01-14',
      'W4 2027-01-28',
      'W6 2027-02-25',
      'W8 2027-03-11',
      'W10 2027-03-25',
      'W12 2027-04-08',
    ]);
  });

  it('lets break days shift workouts inside a return week, and forgets them with the vacation', () => {
    const vacation = markVacationWeek(createDefaultTrainingState(), 5);
    const state = markBreakDay(vacation, returnWeekId(5), 'Friday');

    const friday = computeWorkbook(state).sessions.find((s) => s.key === 'r5-Friday');
    expect(friday).toMatchObject({ calendarDay: 'Saturday', dateIso: '2027-02-13' });
    expect(removeVacationWeek(state, 5)).toEqual(createDefaultTrainingState());
  });

  it('keeps logs from the return week if the vacation is removed', () => {
    const state = markVacationWeek(createDefaultTrainingState(), 5);
    state.setLogs = { 'r5-bench-press-s1': set(110, 10, 5) };

    const undone = removeVacationWeek(state, 5);
    expect(undone.setLogs).toEqual(state.setLogs);
    expect(computeWorkbook(undone).dashboard.adherence.setsDone).toBe(0);
    expect(computeWorkbook(markVacationWeek(undone, 5)).dashboard.adherence.setsDone).toBe(1);
  });

  it('survives a save and reload, and discards malformed vacation weeks', () => {
    const state = markBreakDay(
      markVacationWeek(createDefaultTrainingState(), 5),
      returnWeekId(5),
      'Tuesday'
    );
    const raw = JSON.parse(JSON.stringify(state));
    expect(weekStarts(validateAndNormalizeState(raw)!)).toEqual(weekStarts(state));
    expect(validateAndNormalizeState(raw)!.assumptions.breakDays).toEqual({ r5: [1] });

    raw.assumptions.vacationWeeks = [9, 5, 5, 13, -1, 2.5, '3', null];
    expect(validateAndNormalizeState(raw)!.assumptions.vacationWeeks).toEqual([5, 9]);

    delete raw.assumptions.vacationWeeks;
    expect(validateAndNormalizeState(raw)!.assumptions.vacationWeeks).toEqual([]);
  });

  it('finds today inside vacation and return weeks', () => {
    const { assumptions } = markVacationWeek(createDefaultTrainingState(), 5);
    const on = (month: number, day: number) => new Date(2027, month - 1, day, 12);

    expect(detectTodayWeekAndDay(assumptions, on(2, 3))).toMatchObject({ week: vacationWeekId(5) });
    expect(detectTodayWeekAndDay(assumptions, on(2, 9))).toMatchObject({
      week: returnWeekId(5),
      day: 'Tuesday',
    });
    expect(detectTodayWeekAndDay(assumptions, on(2, 17))).toMatchObject({
      week: 5,
      day: 'Wednesday',
    });
    expect(detectTodayWeekAndDay(assumptions, on(6, 1))).toMatchObject({ week: 12, dayIndex: 97 });
  });

  it('allows a vacation only for training weeks that have not finished', () => {
    const { assumptions } = markVacationWeek(createDefaultTrainingState(), 5);
    const during = (week: number, date: Date) => canTakeVacation(assumptions, week, date);
    const sundayOfWeek4 = new Date(2027, 0, 31, 22);

    expect(during(3, sundayOfWeek4)).toBe(false);
    expect(during(4, sundayOfWeek4)).toBe(true);
    expect(during(6, sundayOfWeek4)).toBe(true);
    expect(during(5, sundayOfWeek4)).toBe(false); // already has one
    expect(during(vacationWeekId(5), sundayOfWeek4)).toBe(false);
    expect(during(returnWeekId(5), sundayOfWeek4)).toBe(false);
  });

  it('runs the easy primer protocol in a return week', () => {
    const { hrZones } = computeWorkbook(createDefaultTrainingState());
    const protocol = buildIntervalProtocolForWeek(returnWeekId(5), hrZones);

    expect(protocol.totalMinutes).toBe(20);
    expect(protocol.weeksLabel).toBe('Return Warm-up before Week 5');
  });

  describe('exercise swaps around a vacation', () => {
    const latPulldown = { slotId: 'lat-pulldown', loadMode: 'Total', incrementLb: 5 } as const;

    it('carries a "remaining weeks" swap made in the return week into the resumed week', () => {
      const state = applyExerciseSwap(markVacationWeek(createDefaultTrainingState(), 5), {
        ...latPulldown,
        scope: 'remaining',
        week: returnWeekId(5),
        customName: 'Neutral pulldown',
        topLoadLb: 100,
      });
      const nameIn = (key: string) =>
        computeWorkbook(state).exercisePlans.find((e) => e.key === key)?.exerciseName;

      expect(nameIn('r5-lat-pulldown')).toBe('Neutral pulldown');
      expect(nameIn('w5-lat-pulldown')).toBe('Neutral pulldown');
      expect(nameIn('w4-lat-pulldown')).not.toBe('Neutral pulldown');
    });

    it('keeps the logged return-week exercise when the default changes later', () => {
      const state = markVacationWeek(createDefaultTrainingState(), 5);
      state.setLogs = { 'r5-lat-pulldown-s1': set(90, 10, 5) };
      const before = computeWorkbook(state).exercisePlans.find((e) => e.key === 'r5-lat-pulldown')!;

      const swapped = applyExerciseSwap(state, {
        ...latPulldown,
        scope: 'all-unlogged',
        customName: 'Neutral pulldown',
        topLoadLb: 100,
      });
      const nameIn = (key: string) =>
        computeWorkbook(swapped).exercisePlans.find((e) => e.key === key)?.exerciseName;

      expect(nameIn('r5-lat-pulldown')).toBe(before.exerciseName);
      expect(nameIn('w5-lat-pulldown')).toBe('Neutral pulldown');
    });

    it('does not offer a light return-week load as the last working weight', () => {
      const state = markVacationWeek(createDefaultTrainingState(), 5);
      state.setLogs = {
        'w3-bench-press-s1': set(185, 5, 8),
        'r5-bench-press-s1': set(130, 10, 5),
      };
      const computed = computeWorkbook(state);
      const { exerciseName: name, activeVariationId: variationId } = computed.exercisePlans.find(
        (e) => e.key === 'w3-bench-press'
      )!;

      expect(
        findLastLoggedTopLoadForVariation(computed, { name, variationId, loadMode: 'Total' })
      ).toMatchObject({ topLoadLb: 185, week: 3 });
    });

    it('can switch gyms for a return-week workout', () => {
      const state = markVacationWeek(createDefaultTrainingState(), 5);
      const switched = setSessionGymOverride(state, returnWeekId(5), 'Tuesday', 'Apartment');
      const tuesday = computeWorkbook(switched).sessions.find((s) => s.key === 'r5-Tuesday');

      expect(tuesday).toMatchObject({ gym: 'Apartment', isGymOverridden: true });
    });
  });
});

it('pairs each rebuild workout with cardio and core and selects the next planned lift on rest days', () => {
  const state = createDefaultTrainingState();
  state.assumptions.activeMacroPhase = 2;
  const wb = computeWorkbook(markVacationWeek(state, 3));
  for (const week of [0, returnWeekId(3)]) {
    const workouts = wb.sessions.filter((s) => s.week === week);
    expect(workouts.map((s) => s.planMin)).toEqual([20, 15, 10]);
    expect(workouts[0].plannedCardio).toContain('pickups');
    for (const session of workouts) {
      const lifts = wb.exercisePlans.filter((ep) => ep.week === week && ep.day === session.day);
      expect(lifts).toHaveLength(5);
      expect(lifts.every((ep) => ep.planSets === 2)).toBe(true);
      expect(lifts.some((ep) => ep.category === 'Core')).toBe(true);
    }
  }
  expect(detectTodayWeekAndDay(state.assumptions, new Date(2026, 11, 28, 12)).day).toBe('Tuesday');
  expect(detectTodayWeekAndDay(state.assumptions, new Date(2026, 11, 31, 12)).day).toBe('Friday');
});

it('alternates accessories after calibration and includes core and supplementary shoulder work', () => {
  const wb = computeWorkbook(createDefaultTrainingState());
  const ids = (week: number, day: string) => wb.exercisePlans
    .filter((ep) => ep.week === week && ep.day === day).map((ep) => ep.exerciseId);
  expect(ids(0, 'Tuesday').slice(0, 2)).toEqual(['bench-press', 'incline-db-press']);
  expect(ids(1, 'Tuesday').slice(0, 3)).toEqual(['bench-press', 'rope-triceps-pushdown', 'incline-db-press']);
  expect(ids(1, 'Wednesday').slice(1, 4)).toEqual(['lat-pulldown', 'ez-bar-curl', 'chest-supported-row']);
  expect(ids(1, 'Monday')).toContain('lateral-mon');
  expect(ids(1, 'Thursday')).toEqual(expect.arrayContaining(['db-lateral-raise', 'rear-delt-thu']));
  for (const session of wb.sessions.filter((s) => s.week > 0)) {
    const lifts = wb.exercisePlans.filter((ep) => ep.week === session.week && ep.day === session.day);
    expect(lifts.some((ep) => ep.category === 'Core')).toBe(true);
    expect(new Set(lifts.map((ep) => ep.exerciseId)).size).toBe(lifts.length);
  }
});
