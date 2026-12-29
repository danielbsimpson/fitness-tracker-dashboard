import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, detectTodayWeekAndDay } from '../calculations';
import { canTakeBreakDay, markBreakDay, removeBreakDay } from '../schedule';
import { validateAndNormalizeState } from '../storage';
import type { TrainingState } from '../types';

/** Week 1 runs Mon Jan 4 – Sun Jan 10, 2027; Week 3 runs Mon Jan 18 – Sun Jan 24. */
function plannedDates(state: TrainingState, week: number) {
  return computeWorkbook(state)
    .sessions.filter((s) => s.week === week)
    .map((s) => `${s.day} -> ${s.calendarDay ?? 'dropped'} ${s.dateIso}`.trim());
}

describe('Break days', () => {
  it('pushes the marked workout and the rest of the week back one day into Saturday', () => {
    const state = markBreakDay(createDefaultTrainingState(), 3, 'Wednesday');

    expect(plannedDates(state, 3)).toEqual([
      'Monday -> Monday 2027-01-18',
      'Tuesday -> Tuesday 2027-01-19',
      'Wednesday -> Thursday 2027-01-21',
      'Thursday -> Friday 2027-01-22',
      'Friday -> Saturday 2027-01-23',
    ]);
  });

  it('keeps all five workouts inside the week when two break days are taken', () => {
    let state = markBreakDay(createDefaultTrainingState(), 3, 'Monday');
    state = markBreakDay(state, 3, 'Thursday');

    expect(plannedDates(state, 3)).toEqual([
      'Monday -> Tuesday 2027-01-19',
      'Tuesday -> Wednesday 2027-01-20',
      'Wednesday -> Thursday 2027-01-21',
      'Thursday -> Saturday 2027-01-23',
      'Friday -> Sunday 2027-01-24',
    ]);
  });

  it('never moves a workout that is already done', () => {
    const state = createDefaultTrainingState();
    state.sessionLogs['w3-Tuesday'] = {
      actualMin: null,
      actualMode: '',
      avgHr: null,
      hardMin: null,
      status: 'Done',
      notes: '',
    };

    expect(canTakeBreakDay(state, 3, 'Monday')).toBe(false);
    expect(canTakeBreakDay(state, 3, 'Tuesday')).toBe(false);
    expect(canTakeBreakDay(state, 3, 'Wednesday')).toBe(true);
    expect(markBreakDay(state, 3, 'Monday')).toEqual(state);
  });

  it('drops workouts pushed past Sunday without touching the next week', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 4; i++) state = markBreakDay(state, 3, 'Wednesday');

    expect(plannedDates(state, 3)).toEqual([
      'Monday -> Monday 2027-01-18',
      'Tuesday -> Tuesday 2027-01-19',
      'Wednesday -> Sunday 2027-01-24',
      'Thursday -> dropped',
      'Friday -> dropped',
    ]);
    expect(plannedDates(state, 4)).toEqual([
      'Monday -> Monday 2027-01-25',
      'Tuesday -> Tuesday 2027-01-26',
      'Wednesday -> Wednesday 2027-01-27',
      'Thursday -> Thursday 2027-01-28',
      'Friday -> Friday 2027-01-29',
    ]);
  });

  it('ignores a break on a workout that has already been dropped', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 3; i++) state = markBreakDay(state, 3, 'Monday');

    expect(markBreakDay(state, 3, 'Friday')).toBe(state);
  });

  it('restores the original week when a break day is removed', () => {
    const before = createDefaultTrainingState();
    const state = removeBreakDay(markBreakDay(before, 3, 'Wednesday'), 3, 'Wednesday');

    expect(plannedDates(state, 3)).toEqual(plannedDates(before, 3));
    expect(state.assumptions.breakDays).toEqual({});
  });

  it('forgets a later break that no longer displaces a workout', () => {
    let state = markBreakDay(createDefaultTrainingState(), 3, 'Wednesday');
    state = markBreakDay(state, 3, 'Friday'); // Friday's workout sits on Saturday, so Saturday is the break
    state = removeBreakDay(state, 3, 'Wednesday');

    expect(plannedDates(state, 3)[4]).toBe('Friday -> Friday 2027-01-22');
    expect(state.assumptions.breakDays).toEqual({});
  });

  it('moves the exercise plan, set log and treadmill test dates with their workout', () => {
    const computed = computeWorkbook(markBreakDay(createDefaultTrainingState(), 2, 'Thursday'));
    const deadlift = computed.exercisePlans.find((e) => e.key === 'w2-deadlift')!;
    const squat = computed.exercisePlans.find((e) => e.key === 'w2-back-squat')!;

    expect(deadlift).toMatchObject({ calendarDay: 'Wednesday', dateIso: '2027-01-13' });
    expect(squat).toMatchObject({
      calendarDay: 'Saturday',
      dateIso: '2027-01-16',
      shortDate: '1/16/27',
    });
    expect(squat.sets[0]).toMatchObject({ calendarDay: 'Saturday', dateIso: '2027-01-16' });
    // Week 2's test is part of Thursday's workout
    expect(computed.treadmillTests.find((t) => t.week === 2)).toMatchObject({
      plannedDateIso: '2027-01-15',
      plannedDateLabel: 'Jan 15',
    });
  });

  it('marks a treadmill test as dropped along with its workout', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 4; i++) state = markBreakDay(state, 2, 'Monday');

    expect(computeWorkbook(state).treadmillTests.find((t) => t.week === 2)).toMatchObject({
      plannedDateIso: '',
      plannedDateLabel: 'Dropped',
    });
  });

  it('still counts dropped workouts as planned and reports how many were lost', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 4; i++) state = markBreakDay(state, 3, 'Monday');
    const { weeklyMetrics, dashboard } = computeWorkbook(state);

    expect(weeklyMetrics.find((m) => m.week === 3)?.sessionsDropped).toBe(2);
    expect(weeklyMetrics.find((m) => m.week === 4)?.sessionsDropped).toBe(0);
    expect(dashboard.adherence).toMatchObject({ sessionsPlanned: 65, sessionsDropped: 2 });
  });

  it('does not call a workout lost when it was completed anyway', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 3; i++) state = markBreakDay(state, 3, 'Monday');
    state.sessionLogs = {
      'w3-Friday': {
        actualMin: 10,
        actualMode: 'Bike',
        avgHr: null,
        hardMin: null,
        status: 'Done',
        notes: '',
      },
    };

    expect(computeWorkbook(state).dashboard.adherence).toMatchObject({
      sessionsDone: 1,
      sessionsDropped: 0,
    });
  });

  it('survives a save and reload', () => {
    const state = markBreakDay(createDefaultTrainingState(), 3, 'Wednesday');
    const reloaded = validateAndNormalizeState(JSON.parse(JSON.stringify(state)))!;

    expect(plannedDates(reloaded, 3)).toEqual(plannedDates(state, 3));
  });

  it('loads backups made before break days existed, and discards malformed ones', () => {
    const legacy = JSON.parse(JSON.stringify(createDefaultTrainingState()));
    delete legacy.assumptions.breakDays;
    expect(validateAndNormalizeState(legacy)!.assumptions.breakDays).toEqual({});

    legacy.assumptions.breakDays = { w3: [4, 2, 2, 9, -1, 1.5, 'x'], w4: 'Monday', w5: [], junk: [1] };
    expect(validateAndNormalizeState(legacy)!.assumptions.breakDays).toEqual({ w3: [2, 4] });

    legacy.assumptions.breakDays = null;
    expect(validateAndNormalizeState(legacy)!.assumptions.breakDays).toEqual({});
  });

  describe('finding today’s workout', () => {
    // Local noon, so the result does not depend on the machine's time zone
    const on = (month: number, day: number) => new Date(2027, month - 1, day, 12);
    const { assumptions } = markBreakDay(createDefaultTrainingState(), 3, 'Wednesday');

    it('follows workouts onto their shifted day', () => {
      expect(detectTodayWeekAndDay(assumptions, on(1, 21))).toMatchObject({
        week: 3,
        day: 'Wednesday',
      });
      expect(detectTodayWeekAndDay(assumptions, on(1, 23))).toMatchObject({
        week: 3,
        day: 'Friday',
      });
    });

    it('offers the next workout on a break day and the last one on a rest day', () => {
      expect(detectTodayWeekAndDay(assumptions, on(1, 20))).toMatchObject({
        week: 3,
        day: 'Wednesday',
      });
      expect(detectTodayWeekAndDay(assumptions, on(1, 24))).toMatchObject({
        week: 3,
        day: 'Friday',
      });
      expect(detectTodayWeekAndDay(assumptions, on(1, 30))).toMatchObject({
        week: 4,
        day: 'Friday',
      });
    });

    it('keeps week 0 and out-of-range dates on the nearest programme week', () => {
      expect(detectTodayWeekAndDay(assumptions, new Date(2026, 11, 29, 12))).toEqual({
        week: 0,
        day: 'Tuesday',
        dayIndex: -6,
      });
      expect(detectTodayWeekAndDay(assumptions, new Date(2026, 10, 1, 12))).toEqual({
        week: 0,
        day: 'Monday',
        dayIndex: -7,
      });
      expect(detectTodayWeekAndDay(assumptions, new Date(2027, 5, 1, 12))).toMatchObject({
        week: 12,
        dayIndex: 83,
      });
    });
  });
});
