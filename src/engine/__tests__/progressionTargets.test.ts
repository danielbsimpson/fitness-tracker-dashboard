import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import { markVacationWeek, returnWeekId } from '../schedule';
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

describe('actionable progression targets and decision reasons (#20)', () => {
  it('displays planned target separately from increase threshold and explains Repeat vs Increase vs estimated hold', () => {
    const fresh = createDefaultTrainingState();
    const w1Initial = plan(fresh, 1, 'bench-press');
    expect(w1Initial.plannedTargetLabel).toBe('185 lb × 5');
    expect(w1Initial.increaseThresholdLabel).toContain('190 lb');
    expect(w1Initial.increaseThresholdLabel).toContain('6+ reps');
    expect(w1Initial.increaseThresholdLabel).toContain('confirmed RPE ≤ 8');

    // Hitting displayed target 185 × 5 repeats
    const repeated = logAllPlanned(fresh, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const epRepeat = plan(repeated, 1, 'bench-press');
    expect(epRepeat.action).toBe('Repeat');
    expect(epRepeat.nextBaseLb).toBe(185);
    expect(epRepeat.nextTargetFinalReps).toBe(5);
    expect(epRepeat.decisionReason).toMatch(/5/);
    expect(epRepeat.decisionReason).toMatch(/6\+/);

    // 185 × 6 @ confirmed RPE 8 earns 190 lb
    const increased = logAllPlanned(fresh, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const epInc = plan(increased, 1, 'bench-press');
    expect(epInc.action).toBe('Increase');
    expect(epInc.nextBaseLb).toBe(190);
    expect(epInc.nextTargetFinalReps).toBe(5);
    expect(epInc.decisionReason).toContain('190 lb');

    // 185 × 6 @ estimated RPE 8 holds until confirmed
    const estimated = logAllPlanned(fresh, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'estimated' },
    ]);
    const epEst = plan(estimated, 1, 'bench-press');
    expect(epEst.action).toBe('Repeat');
    expect(epEst.needsRpeConfirmation).toBe(true);
    expect(epEst.decisionReason.toLowerCase()).toContain('estimated');

    // Maintenance mode at goal weight preserves maintenance behavior and reason
    const maintState = createDefaultTrainingState();
    maintState.exerciseConfigs['bench-press'].topLoadLb = 225;
    const maintained = logAllPlanned(maintState, 1, 'bench-press', [
      { lb: 175, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 190, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 205, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 225, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const epMaint = plan(maintained, 1, 'bench-press');
    expect(epMaint.action).toBe('Maintain');
    expect(epMaint.decisionReason.toLowerCase()).toContain('maint');
    expect(plan(maintained, 2, 'bench-press').increaseThresholdLabel?.toLowerCase()).toContain('maintenance');
  });

  it('carries dynamic final-set rep targets on bodyweight exercises while preserving earlier pyramid sets and Deload', () => {
    let state = createDefaultTrainingState();
    // W1 Reverse crunch: Intro 2 sets [12, 12] -> log [12, 13 @ confirmed 7] -> Build reps -> 13
    state = logAllPlanned(state, 1, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 13, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const w1 = plan(state, 1, 'reverse-crunch');
    expect(w1.action).toBe('Build reps');
    expect(w1.nextTargetFinalReps).toBe(13);
    expect(w1.nextRegularTarget?.label).toBe('BW × 13');

    // W2 uses 13 on final set, set 1 stays 12
    const w2Before = plan(state, 2, 'reverse-crunch');
    expect(w2Before.targetFinalReps).toBe(13);
    expect(w2Before.sets.slice(0, 2).map((s) => s.planReps)).toEqual([12, 13]);
    expect(w2Before.increaseThresholdLabel).toContain('14+');

    // Meeting 13 repeats
    state = logAllPlanned(state, 2, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 13, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 2, 'reverse-crunch').action).toBe('Repeat');
    expect(plan(state, 2, 'reverse-crunch').nextTargetFinalReps).toBe(13);

    // W3 Build has 3 sets: earlier pyramid sets [12, 12] preserved, final set 13
    expect(plan(state, 3, 'reverse-crunch').sets.slice(0, 3).map((s) => s.planReps)).toEqual([12, 12, 13]);
    // Miss at 11 -> Reduce reps to 12
    state = logAllPlanned(state, 3, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: null, reps: 11, rpe: 9, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 3, 'reverse-crunch').action).toBe('Reduce reps');
    expect(plan(state, 3, 'reverse-crunch').nextTargetFinalReps).toBe(12);

    // W4 Deload preserves [12, 12] while keeping next regular working target at 12
    const w4 = plan(state, 4, 'reverse-crunch');
    expect(w4.sets.slice(0, 2).map((s) => s.planReps)).toEqual([12, 12]);
    expect(w4.nextTargetFinalReps).toBe(12);
    expect(plan(state, 5, 'reverse-crunch').targetFinalReps).toBe(12);

    // W0 Warm-up preserves W1's working rep target instead of leaking warm-up 12/8 reps
    const w0Bench = plan(state, 0, 'bench-press');
    expect(w0Bench.sets.slice(0, 2).map((s) => s.planReps)).toEqual([10, 8]);
    expect(w0Bench.nextTargetFinalReps).toBe(5);
    expect(w0Bench.nextRegularTarget?.label).toBe('185 lb × 5');
  });

  it('enforces a 1-rep floor on Reduce reps so it never drops to 0 or displays an unapplicable change', () => {
    let state = createDefaultTrainingState();
    // Override default target down by chaining misses from a small custom exercise
    // Here use reverse-crunch and confirm step-down stops at 1 across weeks
    let expected = 12;
    for (const w of [1, 2, 3, 5, 6, 7, 9, 10, 11]) {
      const epBefore = plan(state, w, 'reverse-crunch');
      expect(epBefore.targetFinalReps).toBe(expected);
      state = logAllPlanned(state, w, 'reverse-crunch', Array.from({ length: epBefore.planSets }, () => ({
        lb: null,
        reps: 0,
        rpe: 10,
        rpeSource: 'confirmed' as const,
      })));
      expected = Math.max(1, expected - 1);
      expect(plan(state, w, 'reverse-crunch').nextTargetFinalReps).toBe(expected);
    }
    expect(plan(state, 11, 'reverse-crunch').nextTargetFinalReps).toBe(3);

    // Also test a 1-rep bodyweight scenario directly by setting a 1-rep floor check on a lower-rep lift:
    // Weighted lift at minimum 5 lb increment starting at target 5 reps
    let minLoad = createDefaultTrainingState();
    minLoad.exerciseConfigs['bench-press'].topLoadLb = 5;
    minLoad.assumptions.benchGoalLb = 225;
    const weeks = [1, 2, 3, 5, 6, 7];
    for (const w of weeks) {
      const ep = plan(minLoad, w, 'bench-press');
      minLoad = logAllPlanned(minLoad, w, 'bench-press', Array.from({ length: ep.planSets }, () => ({
        lb: 5,
        reps: 0,
        rpe: 10,
        rpeSource: 'confirmed' as const,
      })));
    }
    const w5 = plan(minLoad, 5, 'bench-press'); // started at 2 reps -> reduces to 1
    expect(w5.action).toBe('Reduce reps');
    expect(w5.nextTargetFinalReps).toBe(1);
    const w6 = plan(minLoad, 6, 'bench-press'); // already at 5 lb & 1 rep floor!
    expect(w6.targetFinalReps).toBe(1);
    expect(w6.action).toBe('Repeat');
    expect(w6.nextBaseLb).toBe(5);
    expect(w6.nextTargetFinalReps).toBe(1);
    expect(w6.decisionReason.toLowerCase()).toContain('minimum');
  });

  it('keeps equipment-capped progression separate from unrestricted tracks and builds reps at Apartment DB/KB caps', () => {
    // 1. No-rack front squat: Apartment capped track carries rep target separately from Office
    let nr = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'back-squat',
      week: 1,
      day: 'Friday',
      scope: 'remaining',
      variationId: 'barbell-front-squat',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 205,
    });
    nr = setSessionGymOverride(nr, 2, 'Friday', 'Apartment');
    nr = logAllPlanned(nr, 2, 'back-squat', [
      { lb: 100, reps: 8, rpe: 6, rpeSource: 'confirmed' },
      { lb: 110, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 125, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 135, reps: 6, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const w2Apt = plan(nr, 2, 'back-squat');
    expect(w2Apt.action).toBe('Build reps');
    expect(w2Apt.nextBaseLb).toBe(135);
    expect(w2Apt.nextTargetFinalReps).toBe(6);

    // W3 back at Office remains 205 lb × 5
    const w3Office = plan(nr, 3, 'back-squat');
    expect(w3Office.planTopLb).toBe(205);
    expect(w3Office.targetFinalReps).toBe(5);

    // W5 at Apartment receives carried 135 lb × 6
    nr = setSessionGymOverride(nr, 5, 'Friday', 'Apartment');
    const w5Apt = plan(nr, 5, 'back-squat');
    expect(w5Apt.planTopLb).toBe(135);
    expect(w5Apt.targetFinalReps).toBe(6);

    // 2. Apartment DB at 50 lb (55–70 lb rack gap missing) builds reps at 50 lb instead of prescribing 55
    let db = createDefaultTrainingState();
    db.exerciseConfigs['db-rdl'].topLoadLb = 50;
    db = logAllPlanned(db, 1, 'db-rdl', [
      { lb: 40, reps: 10, rpe: 6, rpeSource: 'confirmed' },
      { lb: 45, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 50, reps: 9, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const w1Db = plan(db, 1, 'db-rdl');
    expect(w1Db.action).toBe('Build reps');
    expect(w1Db.nextBaseLb).toBe(50);
    expect(w1Db.nextTargetFinalReps).toBe(9);
    expect(plan(db, 2, 'db-rdl').planTopLb).toBe(50);
    expect(plan(db, 2, 'db-rdl').targetFinalReps).toBe(9);

    // 3. Apartment DB at 75 lb max builds reps at 75 lb instead of prescribing 80
    let db75 = createDefaultTrainingState();
    db75.exerciseConfigs['db-rdl'].topLoadLb = 75;
    db75 = logAllPlanned(db75, 1, 'db-rdl', [
      { lb: 60, reps: 10, rpe: 6, rpeSource: 'confirmed' },
      { lb: 65, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 75, reps: 9, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(db75, 1, 'db-rdl').action).toBe('Build reps');
    expect(plan(db75, 1, 'db-rdl').nextBaseLb).toBe(75);
    expect(plan(db75, 1, 'db-rdl').nextTargetFinalReps).toBe(9);

    // 4. Apartment KB at 50 lb max builds reps at 50 lb
    let kb = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'db-rdl',
      week: 1,
      day: 'Monday',
      scope: 'remaining',
      customName: 'Kettlebell Romanian deadlift',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 50,
    });
    kb = logAllPlanned(kb, 1, 'db-rdl', [
      { lb: 40, reps: 10, rpe: 6, rpeSource: 'confirmed' },
      { lb: 45, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 50, reps: 9, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(kb, 1, 'db-rdl').action).toBe('Build reps');
    expect(plan(kb, 1, 'db-rdl').nextBaseLb).toBe(50);
    expect(plan(kb, 1, 'db-rdl').nextTargetFinalReps).toBe(9);

    // 5. Apartment DB cap does not clobber unrestricted Office weight when switching gyms
    let crossGym = createDefaultTrainingState();
    crossGym.exerciseConfigs['db-rdl'].topLoadLb = 60;
    crossGym = setSessionGymOverride(crossGym, 1, 'Monday', 'Office');
    crossGym = logAllPlanned(crossGym, 1, 'db-rdl', [
      { lb: 50, reps: 10, rpe: 6, rpeSource: 'confirmed' },
      { lb: 55, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 60, reps: 8, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    // W2 at Apartment caps to 50 lb and builds reps without lowering Office 60 lb
    crossGym = logAllPlanned(crossGym, 2, 'db-rdl', [
      { lb: 40, reps: 10, rpe: 6, rpeSource: 'confirmed' },
      { lb: 45, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 50, reps: 9, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(crossGym, 2, 'db-rdl').action).toBe('Build reps');
    expect(plan(crossGym, 2, 'db-rdl').nextBaseLb).toBe(50);
    crossGym = setSessionGymOverride(crossGym, 3, 'Monday', 'Office');
    expect(plan(crossGym, 3, 'db-rdl').planTopLb).toBe(60);
    expect(plan(crossGym, 3, 'db-rdl').targetFinalReps).toBe(8);
  });

  it('steps down coarse-increment reductions that would round back to the same weight (30 lb, 5 lb inc, 5%)', () => {
    let state = createDefaultTrainingState();
    state.exerciseConfigs['ez-bar-curl'].topLoadLb = 30;
    state.exerciseConfigs['ez-bar-curl'].incrementLb = 5;
    state = logAllPlanned(state, 1, 'ez-bar-curl', [
      { lb: 25, reps: 10, rpe: 7, rpeSource: 'confirmed' },
      { lb: 30, reps: 6, rpe: 9, rpeSource: 'confirmed' },
    ]);
    const ep = plan(state, 1, 'ez-bar-curl');
    expect(ep.action).toBe('Reduce');
    expect(ep.nextBaseLb).toBe(25);
    expect(ep.nextRegularTarget?.label).toBe('25 lb × 8');
    expect(ep.decisionReason).toContain('25 lb');

    // Minimum loadable weight reduces reps instead of a no-op load reduction
    let minState = createDefaultTrainingState();
    minState.exerciseConfigs['ez-bar-curl'].topLoadLb = 5;
    minState.exerciseConfigs['ez-bar-curl'].incrementLb = 5;
    minState = logAllPlanned(minState, 1, 'ez-bar-curl', [
      { lb: 5, reps: 10, rpe: 7, rpeSource: 'confirmed' },
      { lb: 5, reps: 6, rpe: 9, rpeSource: 'confirmed' },
    ]);
    const epMin = plan(minState, 1, 'ez-bar-curl');
    expect(epMin.action).toBe('Reduce reps');
    expect(epMin.nextBaseLb).toBe(5);
    expect(epMin.nextTargetFinalReps).toBe(7);

    // Apartment DB at 75 lb missing target skips unusable 70 lb gap straight to 50 lb
    let db75 = createDefaultTrainingState();
    db75.exerciseConfigs['db-rdl'].topLoadLb = 75;
    db75 = logAllPlanned(db75, 1, 'db-rdl', [
      { lb: 50, reps: 10, rpe: 7, rpeSource: 'confirmed' },
      { lb: 50, reps: 8, rpe: 8, rpeSource: 'confirmed' },
      { lb: 75, reps: 6, rpe: 9, rpeSource: 'confirmed' },
    ]);
    const epDb = plan(db75, 1, 'db-rdl');
    expect(epDb.action).toBe('Reduce');
    expect(epDb.nextBaseLb).toBe(50);
  });

  it('shows next regular target separately from intervening Deload, Vacation/Return, and Reassess weeks', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w3 = plan(state, 3, 'bench-press');
    expect(w3.nextRegularTarget).toMatchObject({
      week: 5,
      weekLabel: 'W5',
      loadLb: 190,
      reps: 5,
      label: '190 lb × 5',
      interveningLightWeeks: ['W4 Deload'],
    });
    expect(w3.nextRegularTarget?.interveningPrescriptionLabel).toContain('W4 Deload');
    expect(w3.nextRegularTarget?.interveningPrescriptionLabel).toContain('160 lb × 5');

    // Vacation before W6 adds V6 + R6 Return Warm-up before next regular W6
    state = markVacationWeek(state, 6);
    state = logAllPlanned(state, 5, 'bench-press', [
      { lb: 150, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 160, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 175, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 190, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w5 = plan(state, 5, 'bench-press');
    expect(w5.nextRegularTarget).toMatchObject({
      week: 6,
      weekLabel: 'W6',
      loadLb: 195,
      reps: 5,
      interveningLightWeeks: ['V6 Vacation', 'R6 Return Warm-up'],
    });
    expect(w5.nextRegularTarget?.interveningPrescriptionLabel).toContain('R6 Return');
    expect(plan(state, returnWeekId(6), 'bench-press').action).toBe('Warm-up');

    // W11 is followed only by W12 Reassess
    state = logAllPlanned(state, 11, 'bench-press', [
      { lb: 155, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 165, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 180, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 195, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w11 = plan(state, 11, 'bench-press');
    expect(w11.nextRegularTarget?.week).toBeNull();
    expect(w11.nextRegularTarget?.interveningLightWeeks).toEqual(['W12 Reassess']);
  });

  it('recalculates downstream targets when editing an earlier log without altering later actuals', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 150, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 160, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 175, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 190, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 2, 'bench-press').planTopLb).toBe(190);

    // Edit W1 final set from 6 reps down to 5 reps
    state.setLogs[setLogKey(1, 'bench-press', 4)] = {
      ...state.setLogs[setLogKey(1, 'bench-press', 4)],
      actualReps: 5,
    };
    const wb = computeWorkbook(state);
    const w1After = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    const w2After = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    expect(w1After.action).toBe('Repeat');
    expect(w1After.nextBaseLb).toBe(185);
    expect(w2After.planTopLb).toBe(185);
    // Later logged actuals are never mutated
    expect(w2After.sets[3].actualLb).toBe(190);
    expect(w2After.sets[3].actualReps).toBe(5);
  });
});
