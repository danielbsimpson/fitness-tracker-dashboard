import { describe, expect, it } from 'vitest';
import { getVariationMuscleGroup, getVariationsForSlot } from '../../data/exerciseVariations';
import { DAYS_ORDER, createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, sessionKey, setLogKey } from '../calculations';
import { validateAndNormalizeState } from '../storage';
import { applyExerciseSwap, setSessionGymOverride } from '../swaps';
import type { DayOfWeek } from '../types';
import { plan } from './helpers';

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

describe('Smart auto-swap when changing gym location', () => {
  it('moves bench and squat to Smith machine at Apartment and keeps deadlift untouched', () => {
    const base = createDefaultTrainingState();

    // Friday squat -> Smith machine squat even though Monday already uses Smith machine squat
    const friApt = setSessionGymOverride(base, 3, 'Friday', 'Apartment');
    expect(plan(friApt, 3, 'back-squat')).toMatchObject({
      exerciseName: 'Smith machine squat',
      activeVariationId: 'smith-squat-fri-apt',
      isAvailableAtGym: true,
      isSessionSwap: true,
    });

    // Wednesday deadlift -> stays Conventional deadlift (no swap needed at Apartment)
    const wedApt = setSessionGymOverride(base, 3, 'Wednesday', 'Apartment');
    expect(plan(wedApt, 3, 'deadlift')).toMatchObject({
      exerciseName: 'Conventional deadlift',
      activeVariationId: 'deadlift',
      isAvailableAtGym: true,
      isSessionSwap: false,
    });

    // Tuesday bench -> Smith machine bench press
    const tueApt = setSessionGymOverride(base, 3, 'Tuesday', 'Apartment');
    expect(plan(tueApt, 3, 'bench-press')).toMatchObject({
      exerciseName: 'Smith machine bench press',
      activeVariationId: 'smith-bench-tue-apt',
      isAvailableAtGym: true,
      isSessionSwap: true,
    });
  });

  it('leaves zero unavailable exercises on any day when switching gyms', () => {
    const targets: Array<{ day: DayOfWeek; nextGym: 'Apartment' | 'Office' }> = [
      { day: 'Monday', nextGym: 'Office' },
      { day: 'Tuesday', nextGym: 'Apartment' },
      { day: 'Wednesday', nextGym: 'Apartment' },
      { day: 'Thursday', nextGym: 'Office' },
      { day: 'Friday', nextGym: 'Apartment' },
    ];

    for (const { day, nextGym } of targets) {
      const state = setSessionGymOverride(createDefaultTrainingState(), 3, day, nextGym);
      const dayPlans = computeWorkbook(state).exercisePlans.filter(
        (ep) => ep.week === 3 && ep.day === day
      );
      expect(dayPlans.length, day).toBeGreaterThan(0);
      for (const ep of dayPlans) {
        expect(ep.isAvailableAtGym, `${day} ${ep.exerciseId} -> ${ep.exerciseName}`).toBe(true);
      }
    }
    expect(DAYS_ORDER).toHaveLength(5);
  });

  it('avoids repeating exercises from the same week or the same day', () => {
    const base = createDefaultTrainingState();

    // Friday Office -> Apartment avoids Monday's Reverse crunch and Dumbbell calf raise
    const friApt = setSessionGymOverride(base, 3, 'Friday', 'Apartment');
    expect(norm(plan(friApt, 3, 'cable-crunch').exerciseName)).not.toBe(
      norm(plan(friApt, 3, 'reverse-crunch').exerciseName)
    );
    expect(norm(plan(friApt, 3, 'seated-calf-raise').exerciseName)).not.toBe(
      norm(plan(friApt, 3, 'db-calf-raise').exerciseName)
    );

    // Wednesday Office -> Apartment avoids Thursday's Single-arm dumbbell row
    const wedApt = setSessionGymOverride(base, 3, 'Wednesday', 'Apartment');
    expect(norm(plan(wedApt, 3, 'single-arm-cable-row').exerciseName)).not.toBe(
      norm(plan(wedApt, 3, 'single-arm-db-row').exerciseName)
    );

    // Tuesday Office -> Apartment avoids Thursday's DB lateral raise and picks distinct triceps exercises
    const tueApt = setSessionGymOverride(base, 3, 'Tuesday', 'Apartment');
    expect(norm(plan(tueApt, 3, 'cable-lateral-raise').exerciseName)).not.toBe(
      norm(plan(tueApt, 3, 'db-lateral-raise').exerciseName)
    );
    expect(norm(plan(tueApt, 3, 'rope-triceps-pushdown').exerciseName)).not.toBe(
      norm(plan(tueApt, 3, 'overhead-cable-triceps').exerciseName)
    );
  });

  it('avoids repeating previous week auto-swaps for non-Big-3 slots while keeping Smith squat for Big 3', () => {
    let state = createDefaultTrainingState();
    state = setSessionGymOverride(state, 1, 'Friday', 'Apartment');
    state = setSessionGymOverride(state, 2, 'Friday', 'Apartment');

    // Big 3 still picks Smith machine squat both weeks
    expect(plan(state, 1, 'back-squat').exerciseName).toBe('Smith machine squat');
    expect(plan(state, 2, 'back-squat').exerciseName).toBe('Smith machine squat');

    // Non-Big-3 slots pick fresh variations in Week 2 rather than repeating Week 1
    for (const slotId of ['leg-press', 'seated-hamstring-curl', 'seated-calf-raise', 'cable-crunch']) {
      expect(
        norm(plan(state, 2, slotId).exerciseName),
        `${slotId} should rotate away from W1`
      ).not.toBe(norm(plan(state, 1, slotId).exerciseName));
    }
  });

  it('matches the active variation muscle group on Thursday cross-category slots', () => {
    // Chest variation (Smith incline press) switched to Office -> picks chest variation
    let chestState = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'incline-db-press-apt',
      scope: 'remaining',
      week: 3,
      day: 'Thursday',
      variationId: 'smith-incline-press-apt',
      loadMode: 'Total',
      incrementLb: 5,
    });
    chestState = setSessionGymOverride(chestState, 3, 'Thursday', 'Office');
    const chestEp = plan(chestState, 3, 'incline-db-press-apt');
    const chestVar = getVariationsForSlot('incline-db-press-apt').find(
      (v) => v.id === chestEp.activeVariationId
    );
    expect(chestEp.isAvailableAtGym).toBe(true);
    expect(getVariationMuscleGroup('incline-db-press-apt', chestVar)).toBe('chest');

    // Triceps variation (Home pulley overhead triceps extension) switched to Office -> picks triceps variation
    let triState = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'incline-db-press-apt',
      scope: 'remaining',
      week: 3,
      day: 'Thursday',
      variationId: 'home-pulley-overhead-triceps-thu',
      loadMode: 'Total',
      incrementLb: 5,
    });
    triState = setSessionGymOverride(triState, 3, 'Thursday', 'Office');
    const triEp = plan(triState, 3, 'incline-db-press-apt');
    const triVar = getVariationsForSlot('incline-db-press-apt').find(
      (v) => v.id === triEp.activeVariationId
    );
    expect(triEp.isAvailableAtGym).toBe(true);
    expect(getVariationMuscleGroup('incline-db-press-apt', triVar)).toBe('triceps');
  });

  it('preserves logged sets and manual swaps, recalls topLoadLb, reverts cleanly, and persists autoGymSwap', () => {
    let state = createDefaultTrainingState();
    // Log one set on W3 back-squat before switching -> must NOT be overwritten
    state.setLogs[setLogKey(3, 'back-squat', 1)] = {
      actualLb: 205,
      actualReps: 8,
      rpe: 7,
      notes: '',
    };
    // Manual valid swap on bulgarian-split-squat -> must stay intact on switch & revert
    state = applyExerciseSwap(state, {
      slotId: 'bulgarian-split-squat',
      scope: 'session',
      week: 3,
      day: 'Friday',
      variationId: 'reverse-lunge',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: 40,
    });
    // Log a past Smith machine squat in W1 Friday via swap so auto-swap recall can be checked
    let stateWithHistory = applyExerciseSwap(state, {
      slotId: 'back-squat',
      scope: 'session',
      week: 1,
      day: 'Friday',
      variationId: 'smith-squat-fri-apt',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 185,
    });
    stateWithHistory.setLogs[setLogKey(1, 'back-squat', 4)] = {
      actualLb: 185,
      actualReps: 6,
      rpe: 7.5,
      notes: '',
    };

    // Switch W3 Friday to Apartment
    stateWithHistory = setSessionGymOverride(stateWithHistory, 3, 'Friday', 'Apartment');
    expect(plan(stateWithHistory, 3, 'back-squat').exerciseName).toBe('Barbell back squat'); // logged -> untouched
    expect(plan(stateWithHistory, 3, 'bulgarian-split-squat').exerciseName).toBe(
      'Dumbbell reverse lunge'
    ); // manual valid -> untouched
    expect(
      stateWithHistory.sessionLogs[sessionKey(3, 'Friday')]?.exerciseSwaps?.['leg-press']
        ?.autoGymSwap
    ).toBe(true);

    // Reloading state preserves autoGymSwap
    const reloaded = validateAndNormalizeState(JSON.parse(JSON.stringify(stateWithHistory)))!;
    expect(
      reloaded.sessionLogs[sessionKey(3, 'Friday')]?.exerciseSwaps?.['leg-press']?.autoGymSwap
    ).toBe(true);

    // Switching back to Office reverts auto-swaps while keeping manual swap
    const reverted = setSessionGymOverride(reloaded, 3, 'Friday', 'Office');
    expect(plan(reverted, 3, 'leg-press').exerciseName).toBe('Standard leg press');
    expect(plan(reverted, 3, 'bulgarian-split-squat').exerciseName).toBe('Dumbbell reverse lunge');
    expect(
      reverted.sessionLogs[sessionKey(3, 'Friday')]?.exerciseSwaps?.['leg-press']
    ).toBeUndefined();

    // Verify topLoadLb recall on unlogged W2 Friday back-squat -> Smith machine squat
    const w2Apt = setSessionGymOverride(stateWithHistory, 2, 'Friday', 'Apartment');
    expect(plan(w2Apt, 2, 'back-squat')).toMatchObject({
      exerciseName: 'Smith machine squat',
      planTopLb: 185,
    });
  });
});
