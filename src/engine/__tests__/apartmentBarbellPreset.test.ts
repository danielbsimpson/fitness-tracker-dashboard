import { describe, expect, it } from 'vitest';
import { VARIATION_PRESETS } from '../../data/exerciseVariations';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../calculations';
import { applyExerciseSwap, applyVariationPresetSafely } from '../swaps';
import type { DayOfWeek, TrainingState } from '../types';

const PRESET_ID = 'apartment-barbell';

/** Every exercise planned on these days across the programme, with its weights. */
function planned(state: TrainingState, days: DayOfWeek[]) {
  return computeWorkbook(state)
    .exercisePlans.filter((e) => days.includes(e.day))
    .map((e) => `W${e.week} ${e.day}: ${e.exerciseName}, ${e.loadMode}, ${e.planTopLb}`);
}

/** Exercise names for one week's workout, in order. */
function workout(state: TrainingState, day: DayOfWeek, week = 3): string[] {
  return computeWorkbook(state)
    .exercisePlans.filter((e) => e.week === week && e.day === day)
    .map((e) => e.exerciseName);
}

describe('Apartment Barbell preset', () => {
  it('is listed with the other presets and says it needs no rack', () => {
    const preset = VARIATION_PRESETS.find((p) => p.id === PRESET_ID);
    expect(preset?.label).toBe('Apartment Barbell');
    expect(preset?.description).toMatch(/barbell/i);
    expect(preset?.description).toMatch(/without a rack/i);
  });

  it('switches Monday and Thursday to barbell lifts and defaults the rest of those days', () => {
    const fresh = createDefaultTrainingState();
    // Another preset has already changed the apartment accessories
    const state = applyVariationPresetSafely(
      applyVariationPresetSafely(fresh, 'busy-gym'),
      PRESET_ID,
    );
    const barbell: Record<string, string> = {
      'Smith machine squat': 'Barbell front squat',
      'Dumbbell Romanian deadlift': 'Barbell Romanian deadlift',
      'Smith machine bench press': 'Barbell floor press',
      'Single-arm dumbbell row': 'Bent-over barbell row',
    };
    for (const day of ['Monday', 'Thursday'] as const) {
      const before = workout(fresh, day);
      expect(before.filter((name) => name in barbell)).toHaveLength(2);
      expect(workout(state, day)).toEqual(before.map((name) => barbell[name] ?? name));
    }
  });

  it('leaves office days exactly as they were, including swaps made there', () => {
    const office: DayOfWeek[] = ['Tuesday', 'Wednesday', 'Friday'];
    let state = applyVariationPresetSafely(createDefaultTrainingState(), 'joint-friendly');
    state = applyExerciseSwap(state, {
      slotId: 'back-squat',
      scope: 'remaining',
      week: 5,
      day: 'Friday',
      variationId: 'paused-high-bar-squat',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 225,
    });
    const before = planned(state, office);
    expect(before).toContain('W6 Friday: Paused high-bar squat, Total, 225');

    expect(planned(applyVariationPresetSafely(state, PRESET_ID), office)).toEqual(before);
  });

  it('only picks lifts the apartment can do, within the no-rack limits', () => {
    let state = applyVariationPresetSafely(createDefaultTrainingState(), PRESET_ID);
    for (const slotId of ['smith-squat', 'smith-bench']) {
      const config = { ...state.exerciseConfigs[slotId], topLoadLb: 225 };
      state = { ...state, exerciseConfigs: { ...state.exerciseConfigs, [slotId]: config } };
    }
    for (const ep of computeWorkbook(state).exercisePlans) {
      if (ep.day !== 'Monday' && ep.day !== 'Thursday') continue;
      expect(ep.isAvailableAtGym, `${ep.key} ${ep.exerciseName}`).toBe(true);
      if (ep.exerciseId === 'smith-squat' || ep.exerciseId === 'smith-bench') {
        expect(ep.planTopLb, ep.key).toBeGreaterThan(0);
        for (const set of ep.sets) expect(set.planLb ?? 0, set.key).toBeLessThanOrEqual(135);
      }
    }
  });

  it('goes back to the default apartment lifts with the Classic preset', () => {
    const fresh = createDefaultTrainingState();
    const state = applyVariationPresetSafely(
      applyVariationPresetSafely(fresh, PRESET_ID),
      'classic',
    );
    const days: DayOfWeek[] = ['Monday', 'Thursday'];
    expect(planned(state, days)).toEqual(planned(fresh, days));
  });
});
