import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, sessionKey, setLogKey } from '../calculations';
import { validateAndNormalizeState } from '../storage';
import { applyExerciseSwap, setSessionGymOverride } from '../swaps';
import {
  clearTargetOverride,
  setTargetOverride,
  validateTargetOverride,
} from '../targetOverrides';
import { serializeWorkbookPayload, summarizeTrainingState } from '../../firebase/sync';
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

describe('adjustable next-workout target overrides (#23)', () => {
  it('applies calculated target by default with isTargetOverridden false', () => {
    const state = createDefaultTrainingState();
    const w2 = plan(state, 2, 'bench-press');
    expect(w2.isTargetOverridden).toBe(false);
    expect(w2.targetOverride).toBeNull();
    expect(w2.calculatedBaseTopLb).toBe(185);
    expect(w2.calculatedTargetFinalReps).toBe(5);
    expect(w2.planTopLb).toBe(185);
    expect(w2.targetFinalReps).toBe(5);

    const w1 = plan(state, 1, 'bench-press');
    expect(w1.nextRegularTarget?.isOverridden).toBe(false);
    expect(w1.nextRegularTarget?.calculatedLoadLb).toBe(185);
    expect(w1.nextRegularTarget?.calculatedReps).toBe(5);
    expect(w1.nextRegularTarget?.calculatedLabel).toBe('185 lb × 5');
  });

  it('applies a valid load and rep override to the target week pyramid and source nextRegularTarget', () => {
    const base = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);

    const w1Before = plan(base, 1, 'bench-press');
    expect(w1Before.nextRegularTarget?.week).toBe(2);
    expect(w1Before.nextRegularTarget?.label).toBe('190 lb × 5');

    const overridden = setTargetOverride(base, 2, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 6,
    });

    const w2 = plan(overridden, 2, 'bench-press');
    expect(w2.isTargetOverridden).toBe(true);
    expect(w2.targetOverride).toEqual({ loadLb: 195, reps: 6 });
    expect(w2.calculatedBaseTopLb).toBe(190);
    expect(w2.calculatedTargetFinalReps).toBe(5);
    expect(w2.planTopLb).toBe(195);
    expect(w2.targetFinalReps).toBe(6);
    expect(w2.plannedTargetLabel).toBe('195 lb × 6');
    // Final planned set reflects both overridden top load and rep target
    const w2Planned = w2.sets.filter((s) => s.planActive && !s.isAdded);
    expect(w2Planned[w2Planned.length - 1].planLb).toBe(195);
    expect(w2Planned[w2Planned.length - 1].planReps).toBe(6);
    // Earlier pyramid sets scale from 195 instead of 190
    expect(w2Planned[0].planLb).toBeGreaterThan(
      plan(base, 2, 'bench-press').sets[0].planLb!
    );

    const w1After = plan(overridden, 1, 'bench-press');
    expect(w1After.nextRegularTarget?.isOverridden).toBe(true);
    expect(w1After.nextRegularTarget?.loadLb).toBe(195);
    expect(w1After.nextRegularTarget?.reps).toBe(6);
    expect(w1After.nextRegularTarget?.label).toBe('195 lb × 6');
    expect(w1After.nextRegularTarget?.calculatedLoadLb).toBe(190);
    expect(w1After.nextRegularTarget?.calculatedReps).toBe(5);
    expect(w1After.nextRegularTarget?.calculatedLabel).toBe('190 lb × 5');
  });

  it('validates load and rep override inputs against load mode, increment, and equipment caps', () => {
    const limits = { noRackPressLimitLb: 155, noRackSquatLimitLb: 185 };

    // Valid weighted override
    expect(
      validateTargetOverride({
        loadMode: 'Total',
        incrementLb: 5,
        loadLb: 195,
        reps: 6,
        gym: 'Office',
        equipment: 'Barbell',
        name: 'Bench press',
        limits,
      })
    ).toMatchObject({ valid: true, normalized: { loadLb: 195, reps: 6 } });

    // Non-positive / non-finite / missing load
    for (const badLoad of [null, 0, -10, Number.NaN, Number.POSITIVE_INFINITY]) {
      const res = validateTargetOverride({
        loadMode: 'Total',
        incrementLb: 5,
        loadLb: badLoad,
        reps: 5,
        gym: 'Office',
        equipment: 'Barbell',
        name: 'Bench press',
        limits,
      });
      expect(res.valid).toBe(false);
      expect(res.loadError).toBeTruthy();
    }

    // Non-multiple of increment
    const badInc = validateTargetOverride({
      loadMode: 'Total',
      incrementLb: 5,
      loadLb: 187,
      reps: 5,
      gym: 'Office',
      equipment: 'Barbell',
      name: 'Bench press',
      limits,
    });
    expect(badInc.valid).toBe(false);
    expect(badInc.loadError).toMatch(/5/);

    // Invalid reps
    for (const badReps of [null, 0, -1, 5.5, Number.NaN]) {
      const res = validateTargetOverride({
        loadMode: 'Total',
        incrementLb: 5,
        loadLb: 185,
        reps: badReps,
        gym: 'Office',
        equipment: 'Barbell',
        name: 'Bench press',
        limits,
      });
      expect(res.valid).toBe(false);
      expect(res.repsError).toBeTruthy();
    }

    // Bodyweight ignores load
    const bw = validateTargetOverride({
      loadMode: 'Bodyweight',
      incrementLb: null,
      loadLb: 999,
      reps: 14,
      gym: 'Apartment',
      equipment: 'Bodyweight',
      name: 'Reverse crunch',
      limits,
    });
    expect(bw).toMatchObject({ valid: true, normalized: { loadLb: null, reps: 14 } });

    // No-rack cap at Apartment
    const noRack = validateTargetOverride({
      loadMode: 'Total',
      incrementLb: 5,
      loadLb: 165,
      reps: 8,
      gym: 'Apartment',
      equipment: 'Barbell',
      name: 'Floor press',
      noRackLift: 'press',
      limits,
    });
    expect(noRack.valid).toBe(false);
    expect(noRack.loadError).toMatch(/155/);

    // Apartment DB 55-70 gap and >75 max (75 itself is allowed)
    expect(
      validateTargetOverride({
        loadMode: 'Per hand',
        incrementLb: 5,
        loadLb: 60,
        reps: 10,
        gym: 'Apartment',
        equipment: 'Dumbbells',
        name: 'DB bench',
        limits,
      }).valid
    ).toBe(false);
    expect(
      validateTargetOverride({
        loadMode: 'Per hand',
        incrementLb: 5,
        loadLb: 75,
        reps: 10,
        gym: 'Apartment',
        equipment: 'Dumbbells',
        name: 'DB bench',
        limits,
      }).valid
    ).toBe(true);
    expect(
      validateTargetOverride({
        loadMode: 'Per hand',
        incrementLb: 5,
        loadLb: 80,
        reps: 10,
        gym: 'Apartment',
        equipment: 'Dumbbells',
        name: 'DB bench',
        limits,
      }).valid
    ).toBe(false);

    // Apartment KB >50 max
    expect(
      validateTargetOverride({
        loadMode: 'Total',
        incrementLb: 5,
        loadLb: 55,
        reps: 12,
        gym: 'Apartment',
        equipment: 'Kettlebell',
        name: 'KB goblet squat',
        limits,
      }).valid
    ).toBe(false);
  });

  it('clears override on reset and auto-clears when set equal to the calculated target', () => {
    const base = createDefaultTrainingState();
    const withOverride = setTargetOverride(base, 2, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 6,
    });
    expect(plan(withOverride, 2, 'bench-press').isTargetOverridden).toBe(true);

    const reset = clearTargetOverride(withOverride, 2, 'Tuesday', 'bench-press');
    expect(plan(reset, 2, 'bench-press').isTargetOverridden).toBe(false);
    expect(reset.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();

    // Setting exact calculated value auto-clears
    const sameAsCalc = setTargetOverride(withOverride, 2, 'Tuesday', 'bench-press', {
      loadLb: 185,
      reps: 5,
    });
    expect(plan(sameAsCalc, 2, 'bench-press').isTargetOverridden).toBe(false);
    expect(sameAsCalc.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();
  });

  it('recomputes calculated targets when earlier logs change without altering actuals or overwriting saved override', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = setTargetOverride(state, 2, 'Tuesday', 'bench-press', {
      loadLb: 200,
      reps: 5,
    });

    expect(plan(state, 2, 'bench-press').calculatedBaseTopLb).toBe(185);
    expect(plan(state, 2, 'bench-press').planTopLb).toBe(200);

    // Edit W1 final set to earn 190 lb
    state = {
      ...state,
      setLogs: {
        ...state.setLogs,
        [setLogKey(1, 'bench-press', 4)]: {
          actualLb: 185,
          actualReps: 6,
          rpe: 8,
          rpeSource: 'confirmed',
          notes: '',
        },
      },
    };

    const w1 = plan(state, 1, 'bench-press');
    const w2 = plan(state, 2, 'bench-press');
    expect(w1.finalReps).toBe(6);
    expect(w2.calculatedBaseTopLb).toBe(190);
    expect(w2.isTargetOverridden).toBe(true);
    expect(w2.planTopLb).toBe(200);
    expect(w1.nextRegularTarget?.calculatedLabel).toBe('190 lb × 5');
    expect(w1.nextRegularTarget?.label).toBe('200 lb × 5');
  });

  it('round-trips overrides through storage normalization and Firestore payload with exact 8 state keys', () => {
    const base = setTargetOverride(createDefaultTrainingState(), 2, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 6,
    });
    // Inject an invalid override to verify normalization drops it
    const dirty: TrainingState = {
      ...base,
      sessionLogs: {
        ...base.sessionLogs,
        [sessionKey(2, 'Tuesday')]: {
          ...base.sessionLogs[sessionKey(2, 'Tuesday')],
          targetOverrides: {
            'bench-press': { loadLb: 195, reps: 6 },
            'back-squat': { loadLb: -5, reps: 5 },
            'deadlift': { loadLb: 275, reps: 0 },
          },
        },
      },
    };

    expect(summarizeTrainingState(base).sessions).toBe(1);

    const payload = serializeWorkbookPayload(dirty, 1798494000000);
    expect(Object.keys(payload.state).sort()).toEqual([
      'assumptions',
      'exerciseConfigs',
      'exerciseNotes',
      'garminDaily',
      'sessionLogs',
      'setLogs',
      'treadmillTests',
      'version',
    ]);

    const restored = validateAndNormalizeState(JSON.parse(JSON.stringify(payload.state)));
    expect(restored).not.toBeNull();
    expect(restored!.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toEqual({
      'bench-press': { loadLb: 195, reps: 6 },
    });

    // Legacy workbook without targetOverrides loads unchanged
    const legacy = createDefaultTrainingState();
    const legacyRestored = validateAndNormalizeState(JSON.parse(JSON.stringify(legacy)));
    expect(legacyRestored).not.toBeNull();
    expect(computeWorkbook(legacyRestored!).exercisePlans[0].isTargetOverridden).toBe(false);
  });

  it('clears stale targetOverrides on affected unlogged weeks when applying remaining or all-unlogged swaps', () => {
    let state = setTargetOverride(createDefaultTrainingState(), 2, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 6,
    });
    state = setTargetOverride(state, 3, 'Tuesday', 'bench-press', {
      loadLb: 200,
      reps: 5,
    });
    state = setSessionGymOverride(state, 2, 'Tuesday', 'Office');

    // Remaining swap from W2 clears W2 and W3 overrides on bench-press
    const afterRemaining = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'remaining',
      week: 2,
      day: 'Tuesday',
      variationId: 'flat-db-bench-office',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 70,
    });
    expect(afterRemaining.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides?.['bench-press']).toBeUndefined();
    expect(afterRemaining.sessionLogs[sessionKey(3, 'Tuesday')]?.targetOverrides?.['bench-press']).toBeUndefined();

    // All-unlogged swap clears unlogged overrides too
    const afterAll = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'all-unlogged',
      variationId: 'flat-db-bench-office',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 70,
    });
    expect(afterAll.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides?.['bench-press']).toBeUndefined();
    expect(afterAll.sessionLogs[sessionKey(3, 'Tuesday')]?.targetOverrides?.['bench-press']).toBeUndefined();
  });

  it('rejects invalid overrides in setTargetOverride and computeWorkbook, and blocks overrides on started weeks', () => {
    const base = createDefaultTrainingState();

    // Non-multiple of increment
    const badInc = setTargetOverride(base, 2, 'Tuesday', 'bench-press', {
      loadLb: 187,
      reps: 5,
    });
    expect(badInc.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();

    // Apartment DB rack gap (60 lb)
    const dbBase = applyExerciseSwap(base, {
      slotId: 'bench-press',
      scope: 'remaining',
      week: 2,
      day: 'Tuesday',
      variationId: 'flat-db-bench-office',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 50,
    });
    const aptDbState = setSessionGymOverride(dbBase, 2, 'Tuesday', 'Apartment');
    const badGap = setTargetOverride(aptDbState, 2, 'Tuesday', 'bench-press', {
      loadLb: 60,
      reps: 8,
    });
    expect(badGap.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();

    // Over-no-rack override on floor press at Apartment
    const floorState = setSessionGymOverride(
      applyExerciseSwap(base, {
        slotId: 'bench-press',
        scope: 'remaining',
        week: 2,
        day: 'Tuesday',
        variationId: 'barbell-floor-press',
        loadMode: 'Total',
        incrementLb: 5,
        topLoadLb: 135,
      }),
      2,
      'Tuesday',
      'Apartment'
    );
    const badNoRack = setTargetOverride(floorState, 2, 'Tuesday', 'bench-press', {
      loadLb: 165,
      reps: 6,
    });
    expect(badNoRack.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();

    // Imported/saved override that violates rules after gym switch is ignored by computeWorkbook
    const savedValidAtOffice = setTargetOverride(dbBase, 2, 'Tuesday', 'bench-press', {
      loadLb: 60,
      reps: 8,
    });
    expect(plan(savedValidAtOffice, 2, 'bench-press').isTargetOverridden).toBe(true);
    const movedToApt = setSessionGymOverride(savedValidAtOffice, 2, 'Tuesday', 'Apartment');
    expect(plan(movedToApt, 2, 'bench-press').isTargetOverridden).toBe(false);

    // Already-started target week cannot be overridden and flips canAdjustNextTarget to false
    expect(plan(base, 1, 'bench-press').nextRegularTarget?.canAdjustNextTarget).toBe(true);
    const startedW2 = logAllPlanned(base, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
    ]);
    expect(plan(startedW2, 1, 'bench-press').nextRegularTarget?.canAdjustNextTarget).toBe(false);
    const blockedOnStarted = setTargetOverride(startedW2, 2, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 6,
    });
    expect(blockedOnStarted.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides).toBeUndefined();
  });
});
