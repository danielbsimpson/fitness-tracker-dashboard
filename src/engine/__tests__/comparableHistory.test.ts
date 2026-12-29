import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import { markBreakDay, markVacationWeek, returnWeekId } from '../schedule';
import { applyExerciseSwap, setSessionGymOverride } from '../swaps';
import type { SetLogInput, TrainingState } from '../types';
import { plan } from './helpers';

function logAllPlanned(
  state: TrainingState,
  week: number,
  exerciseId: string,
  sets: Array<{ lb: number | null; reps: number; rpe: number; rpeSource?: 'confirmed' | 'estimated' }>
): TrainingState {
  const setLogs = { ...state.setLogs };
  sets.forEach((s, idx) => {
    const entry: SetLogInput = {
      actualLb: s.lb,
      actualReps: s.reps,
      rpe: s.rpe,
      notes: '',
    };
    if (s.rpeSource) entry.rpeSource = s.rpeSource;
    setLogs[setLogKey(week, exerciseId, idx + 1)] = entry;
  });
  return { ...state, setLogs };
}

describe('last comparable workout and set-by-set history (#18)', () => {
  it('shows a first-session state when no earlier comparable completed workout exists', () => {
    const wb = computeWorkbook(createDefaultTrainingState());
    const w1Bench = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    expect(w1Bench.previousComparable).toBeNull();
    expect(w1Bench.sets.every((s) => s.previousSet === null)).toBe(true);
  });

  it('compares against the most recent earlier completed regular workout with exact date and per-set results', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'estimated' },
    ]);
    const w2Bench = plan(state, 2, 'bench-press');
    expect(w2Bench.previousComparable).toMatchObject({
      week: 1,
      day: 'Tuesday',
      calendarDay: 'Tuesday',
      dateIso: '2027-01-05',
      dateLabel: 'Tue 1/5',
      exerciseName: 'Barbell bench press',
      loadMode: 'Total',
      planSets: 4,
      finalLb: 185,
      finalReps: 6,
      finalRpe: 8,
      finalRpeSource: 'estimated',
      volumeLbReps: 145 * 8 + 155 * 8 + 170 * 6 + 185 * 6,
    });
    expect(w2Bench.sets.slice(0, 4).map((s) => s.previousSet)).toEqual([
      { setNumber: 1, isFinalPlannedSet: false, actualLb: 145, actualReps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { setNumber: 2, isFinalPlannedSet: false, actualLb: 155, actualReps: 8, rpe: 7, rpeSource: 'confirmed' },
      { setNumber: 3, isFinalPlannedSet: false, actualLb: 170, actualReps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { setNumber: 4, isFinalPlannedSet: true, actualLb: 185, actualReps: 6, rpe: 8, rpeSource: 'estimated' },
    ]);
  });

  it('excludes Warm-up, Return Warm-up, Deload, and Reassess from regular comparisons', () => {
    let state = createDefaultTrainingState();
    // Week 0 Warm-up logged
    state = logAllPlanned(state, 0, 'bench-press', [
      { lb: 110, reps: 10, rpe: 5, rpeSource: 'confirmed' },
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
    ]);
    // Week 1 must still be a first session
    expect(plan(state, 1, 'bench-press').previousComparable).toBeNull();

    // Complete Week 3 Build
    state = logAllPlanned(state, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // Complete Week 4 Deload
    state = logAllPlanned(state, 4, 'bench-press', [
      { lb: 130, reps: 8, rpe: 5, rpeSource: 'confirmed' },
      { lb: 140, reps: 8, rpe: 5, rpeSource: 'confirmed' },
      { lb: 155, reps: 5, rpe: 6, rpeSource: 'confirmed' },
    ]);
    // Add vacation before Week 5 and complete Return Warm-up
    state = markVacationWeek(state, 5);
    const r5 = returnWeekId(5);
    state = logAllPlanned(state, r5, 'bench-press', [
      { lb: 110, reps: 10, rpe: 5, rpeSource: 'confirmed' },
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
    ]);

    // Week 5 must compare against Week 3, NOT Week 4 Deload or Return Warm-up R5
    const w5Bench = plan(state, 5, 'bench-press');
    expect(w5Bench.previousComparable?.week).toBe(3);
    expect(w5Bench.previousComparable?.finalLb).toBe(185);
    // Deload and Return Warm-up can still display the last regular workout
    expect(plan(state, 4, 'bench-press').previousComparable?.week).toBe(3);
    expect(plan(state, r5, 'bench-press').previousComparable?.week).toBe(3);

    // Week 12 Reassess must not become a regular baseline either
    state = logAllPlanned(state, 12, 'bench-press', [
      { lb: 130, reps: 8, rpe: 5, rpeSource: 'confirmed' },
      { lb: 140, reps: 8, rpe: 5, rpeSource: 'confirmed' },
      { lb: 155, reps: 5, rpe: 6, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 12, 'bench-press').previousComparable?.week).toBe(3);
  });

  it('excludes one-day session swaps and dropped workouts', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // Week 2: one-day swap to barbell floor press, logged completely
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      week: 2,
      day: 'Tuesday',
      scope: 'session',
      variationId: 'barbell-floor-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 135,
    });
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 95, reps: 8, rpe: 6, rpeSource: 'confirmed' },
      { lb: 115, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 125, reps: 6, rpe: 7, rpeSource: 'confirmed' },
      { lb: 135, reps: 6, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 2, 'bench-press').previousComparable).toBeNull();
    // Week 3 bench still compares to Week 1 bench
    expect(plan(state, 3, 'bench-press').previousComparable?.week).toBe(1);
    expect(plan(state, 3, 'bench-press').previousComparable?.finalLb).toBe(185);

    // Push Friday squat off the end of Week 1 via 3 break days and log it anyway
    for (let i = 0; i < 3; i++) state = markBreakDay(state, 1, 'Monday');
    expect(plan(state, 1, 'back-squat').calendarDay).toBeNull();
    state = logAllPlanned(state, 1, 'back-squat', [
      { lb: 205, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 225, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 250, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 275, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 2, 'back-squat').previousComparable).toBeNull();
  });

  it('uses shifted break-day dates in training order for comparable summaries', () => {
    let state = markBreakDay(createDefaultTrainingState(), 1, 'Monday');
    // Tuesday's bench moves to Wednesday 2027-01-06
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w2Bench = plan(state, 2, 'bench-press');
    expect(w2Bench.previousComparable).toMatchObject({
      week: 1,
      calendarDay: 'Wednesday',
      dateIso: '2027-01-06',
      dateLabel: 'Wed 1/6',
    });
  });

  it('separates incompatible variations, load modes, and no-rack-capped sessions', () => {
    let state = createDefaultTrainingState();
    // Swap back-squat to front squat from W1 onwards
    state = applyExerciseSwap(state, {
      slotId: 'back-squat',
      week: 1,
      day: 'Friday',
      scope: 'remaining',
      variationId: 'barbell-front-squat',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 185,
    });
    // W1 at Office (unrestricted)
    state = logAllPlanned(state, 1, 'back-squat', [
      { lb: 135, reps: 8, rpe: 6, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // W2 at Apartment (capped at 135 lb) -> separate track, so first session!
    state = setSessionGymOverride(state, 2, 'Friday', 'Apartment');
    expect(plan(state, 2, 'back-squat').previousComparable).toBeNull();
    state = logAllPlanned(state, 2, 'back-squat', [
      { lb: 100, reps: 8, rpe: 6, rpeSource: 'confirmed' },
      { lb: 110, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 125, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 135, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    // W3 back at Office compares to W1 Office (185), not W2 Apartment (135)
    expect(plan(state, 3, 'back-squat').previousComparable?.week).toBe(1);
    expect(plan(state, 3, 'back-squat').previousComparable?.finalLb).toBe(185);
    // W5 at Apartment compares to W2 Apartment (135)
    state = setSessionGymOverride(state, 5, 'Friday', 'Apartment');
    expect(plan(state, 5, 'back-squat').previousComparable?.week).toBe(2);
    expect(plan(state, 5, 'back-squat').previousComparable?.finalLb).toBe(135);

    // Changing to a different custom variation in W6 resets comparable baseline
    state = applyExerciseSwap(state, {
      slotId: 'back-squat',
      week: 6,
      day: 'Friday',
      scope: 'remaining',
      customName: 'Goblet tempo squat',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 50,
    });
    expect(plan(state, 6, 'back-squat').previousComparable).toBeNull();
  });

  it('aligns final planned sets explicitly when set counts differ and leaves unmatched rows blank', () => {
    let state = createDefaultTrainingState();
    // smith-squat: Intro (W2) has 3 planned sets; Build (W3) has 4 planned sets; Deload (W4) has 2
    state = logAllPlanned(state, 2, 'smith-squat', [
      { lb: 135, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 175, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);

    const w3Smith = plan(state, 3, 'smith-squat');
    expect(w3Smith.planSets).toBe(4);
    expect(w3Smith.sets[0].previousSet?.setNumber).toBe(1);
    expect(w3Smith.sets[1].previousSet?.setNumber).toBe(2);
    expect(w3Smith.sets[2].previousSet).toBeNull(); // unmatched middle row stays blank
    expect(w3Smith.sets[3].previousSet).toMatchObject({
      setNumber: 3,
      isFinalPlannedSet: true,
      actualLb: 175,
      actualReps: 6,
      rpe: 8,
    });

    // Now complete W3 (4 sets) and check W4 Deload (2 sets)
    state = logAllPlanned(state, 3, 'smith-squat', [
      { lb: 135, reps: 8, rpe: 6, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 165, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 180, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w4Smith = plan(state, 4, 'smith-squat');
    expect(w4Smith.planSets).toBe(2);
    expect(w4Smith.sets[0].previousSet?.setNumber).toBe(1);
    expect(w4Smith.sets[1].previousSet).toMatchObject({
      setNumber: 4,
      isFinalPlannedSet: true,
      actualLb: 180,
      actualReps: 6,
      rpe: 8,
    });
  });

  it('does not treat incomplete or invalid workouts as a completed comparable baseline', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // W2 has only 3 of 4 sets logged
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 3, 'bench-press').previousComparable?.week).toBe(1);
  });
});
