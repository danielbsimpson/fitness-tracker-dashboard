import { describe, expect, it } from 'vitest';
import { EXERCISE_VARIATIONS, getVariationsForSlot } from '../../data/exerciseVariations';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import {
  applyExerciseSwap,
  findLastLoggedTopLoadForVariation,
  isVariationAvailableAtGym,
  setSessionGymOverride,
} from '../swaps';
import type { TrainingState } from '../types';

/** What the swap window offers for an exercise at the apartment. */
function apartmentOptions(slotId: string): string[] {
  return getVariationsForSlot(slotId)
    .filter((v) => isVariationAvailableAtGym(v.gymFit, 'Apartment'))
    .map((v) => v.name);
}

function plan(state: TrainingState, week: number, slotId: string) {
  return computeWorkbook(state).exercisePlans.find(
    (e) => e.week === week && e.exerciseId === slotId,
  )!;
}

describe('Apartment barbell (no rack)', () => {
  it('offers barbell Romanian deadlift and hip thrust on Monday', () => {
    expect(apartmentOptions('db-rdl')).toEqual(
      expect.arrayContaining(['Barbell Romanian deadlift', 'Barbell hip thrust']),
    );
  });

  it('plans a Monday barbell swap by total bar weight, with no apartment weight limit', () => {
    const state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'db-rdl',
      scope: 'session',
      week: 3,
      day: 'Monday',
      variationId: 'barbell-rdl-mon',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 185,
    });

    const rdl = plan(state, 3, 'db-rdl');
    expect(rdl.exerciseName).toBe('Barbell Romanian deadlift');
    expect(rdl.gym).toBe('Apartment');
    expect(rdl.isAvailableAtGym).toBe(true);
    expect(rdl.planTopLb).toBe(185);
    expect(rdl.dbRackWarning).toBeNull();
    expect(plan(state, 4, 'db-rdl').exerciseName).toBe('Dumbbell Romanian deadlift');
  });

  it('offers a barbell row on Thursday that progresses on its own weight history', () => {
    expect(apartmentOptions('single-arm-db-row')).toContain('Bent-over barbell row');

    const state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'single-arm-db-row',
      scope: 'remaining',
      week: 1,
      day: 'Thursday',
      variationId: 'barbell-row-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 135,
    });
    [
      [100, 8],
      [115, 8],
      [135, 7], // one rep over the target of 6 earns a heavier bar next week
    ].forEach(([actualLb, actualReps], i) => {
      state.setLogs[setLogKey(1, 'single-arm-db-row', i + 1)] = {
        actualLb,
        actualReps,
        rpe: 7,
        notes: '',
      };
    });

    expect(plan(state, 1, 'single-arm-db-row').planTopLb).toBe(135);
    expect(plan(state, 2, 'single-arm-db-row').planTopLb).toBe(140);

    const wb = computeWorkbook(state);
    const lastTop = (variationId: string, name: string, loadMode: 'Total' | 'Per hand') =>
      findLastLoggedTopLoadForVariation(wb, { variationId, name, loadMode })?.topLoadLb ?? null;
    expect(lastTop('barbell-row-thu', 'Bent-over barbell row', 'Total')).toBe(135);
    expect(lastTop('single-arm-db-row', 'Single-arm dumbbell row', 'Per hand')).toBeNull();
    expect(lastTop('pendlay-barbell-row', 'Pendlay barbell row', 'Total')).toBeNull();
  });

  it('keeps floor barbell lifts available when an office day moves to the apartment', () => {
    let state = createDefaultTrainingState();
    state = setSessionGymOverride(state, 3, 'Tuesday', 'Apartment');
    state = setSessionGymOverride(state, 3, 'Wednesday', 'Apartment');
    state = setSessionGymOverride(state, 3, 'Friday', 'Apartment');

    expect(plan(state, 3, 'deadlift').exerciseName).toBe('Conventional deadlift');
    expect(plan(state, 3, 'deadlift').isAvailableAtGym).toBe(true);
    expect(apartmentOptions('deadlift')).toContain('Sumo deadlift');
    expect(apartmentOptions('chest-supported-row')).toContain('Pendlay barbell row');
    expect(apartmentOptions('ez-bar-curl')).toContain('Standing barbell curl');
    expect(apartmentOptions('seated-hamstring-curl')).toContain('Barbell Romanian deadlift');

    // These need a rack, stands or an EZ-bar, which the apartment does not have
    expect(plan(state, 3, 'bench-press').isAvailableAtGym).toBe(false);
    expect(plan(state, 3, 'back-squat').isAvailableAtGym).toBe(false);
    expect(plan(state, 3, 'ez-bar-curl').isAvailableAtGym).toBe(false);
  });

  it('never offers a lift that needs a rack, bench stands or an EZ-bar at the apartment', () => {
    const offered = Object.keys(EXERCISE_VARIATIONS).flatMap(apartmentOptions);
    for (const name of [
      'Barbell bench press',
      'Paused barbell bench press',
      'Close-grip barbell bench press',
      'Incline barbell press',
      'Standing overhead barbell press',
      'Barbell back squat',
      'Paused high-bar squat',
      'Barbell front squat',
      'EZ-bar curl',
      'EZ-bar skullcrusher',
      'Reverse-grip EZ-bar curl',
      'Rack pull (below knee)',
    ]) {
      expect(offered).not.toContain(name);
    }
  });
});
