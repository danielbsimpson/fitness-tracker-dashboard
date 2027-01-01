import { describe, expect, it } from 'vitest';
import { getVariationsForSlot } from '../../data/exerciseVariations';
import { createDefaultTrainingState } from '../../data/templateData';
import { addSet } from '../addedSets';
import { computeWorkbook, setLogKey } from '../calculations';
import {
  getApartmentDbRackWarning,
  isApartmentPulley,
  resolveEquipmentCap,
  validateTargetOverride,
} from '../gymRules';
import { generateNextBlockDraft } from '../nextBlockDraft';
import {
  applyExerciseSwap,
  applyVariationPresetSafely,
  findLastLoggedTopLoadForVariation,
  isVariationAvailableAtGym,
} from '../swaps';
import { setTargetOverride } from '../targetOverrides';
import type { MultiBlockWorkbookState, TrainingState } from '../types';
import { plan } from './helpers';

function logAllPlanned(
  state: TrainingState,
  week: number,
  exerciseId: string,
  actualLb: number,
  finalReps: number,
  rpe = 7.5
): TrainingState {
  const ep = plan(state, week, exerciseId);
  const setLogs = { ...state.setLogs };
  for (let s = 1; s <= ep.planSets; s++) {
    const plannedReps = ep.sets[s - 1]?.planReps ?? finalReps;
    setLogs[setLogKey(week, exerciseId, s)] = {
      actualLb,
      actualReps: s === ep.planSets ? finalReps : Math.max(finalReps, plannedReps),
      rpe,
      rpeSource: 'confirmed',
      notes: '',
    };
  }
  return { ...state, setLogs };
}

describe('Apartment single-pulley 90 lb planning cap (apt-pulley)', () => {
  it('uses the configured ceiling for targets and warnings without changing entered weights', () => {
    const state = createDefaultTrainingState();
    state.assumptions.pulleyLimitLb = 80;
    const swapped = applyExerciseSwap(state, {
      slotId: 'single-arm-db-row',
      scope: 'session',
      week: 1,
      day: 'Thursday',
      variationId: 'home-pulley-lat-pulldown-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 90,
    });
    const logged = logAllPlanned(swapped, 1, 'single-arm-db-row', 90, 8);
    const row = plan(logged, 1, 'single-arm-db-row');
    expect(row.planTopLb).toBe(80);
    expect(row.sets[0].actualLb).toBe(90);
    expect(row.dbRackWarning).toContain('80 lb (logged 90 lb)');
  });

  it('detects home pulley equipment independently from DB/KB regex caps', () => {
    expect(
      isApartmentPulley(
        'Apartment',
        'Total',
        'Home pulley + dual handles',
        'Home pulley neutral-grip lat pulldown'
      )
    ).toBe(true);
    expect(
      isApartmentPulley(
        'Office',
        'Total',
        'Home pulley + dual handles',
        'Home pulley neutral-grip lat pulldown'
      )
    ).toBe(false);

    const cap = resolveEquipmentCap({
      gym: 'Apartment',
      loadMode: 'Total',
      equipment: 'Home pulley + dual handles',
      name: 'Home pulley neutral-grip lat pulldown',
      incrementLb: 5,
      limits: { noRackPressLimitLb: 135, noRackSquatLimitLb: 135 },
      referenceLb: 60,
    });
    expect(cap).toEqual({
      kind: 'apt-pulley',
      limitLb: 90,
      reason: '90 lb Apartment pulley planning limit',
      trackToken: 'apt-pulley:90',
    });
  });

  it('clamps planned loads, warm-up/deload, single-session swaps, and added sets to ≤ 90 lb', () => {
    let state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'single-arm-db-row',
      scope: 'remaining',
      week: 0,
      day: 'Thursday',
      variationId: 'home-pulley-lat-pulldown-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 100,
    });

    const w0 = plan(state, 0, 'single-arm-db-row');
    const w1 = plan(state, 1, 'single-arm-db-row');
    const w4 = plan(state, 4, 'single-arm-db-row');
    expect(w0.planTopLb).toBe(65); // 70% of 90 lb rounded to 5 lb
    expect(w1.planTopLb).toBe(90);
    expect(w4.planTopLb).toBe(75); // 85% of 90 lb rounded to 5 lb

    // Single-session swap with explicit 100 lb is clamped to 90 lb
    const sessionState = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'reverse-crunch',
      scope: 'session',
      week: 2,
      day: 'Monday',
      variationId: 'home-pulley-crunch-mon',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 100,
    });
    expect(plan(sessionState, 2, 'reverse-crunch').planTopLb).toBe(90);

    // Added set inherits clamped 90 lb even if user typed 100 lb on last planned set
    state = logAllPlanned(state, 1, 'single-arm-db-row', 100, 6, 7);
    state = addSet(state, 1, 'single-arm-db-row');
    const w1WithAdded = plan(state, 1, 'single-arm-db-row');
    const addedSet = w1WithAdded.sets.find((s) => s.isAdded)!;
    expect(addedSet.planLb).toBe(90);
  });

  it('steps up 85 → 90 lb, builds reps at 90 lb, and steps down 90 → 85 lb on a miss', () => {
    let state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'single-arm-db-row',
      scope: 'remaining',
      week: 1,
      day: 'Thursday',
      variationId: 'home-pulley-lat-pulldown-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 85,
    });

    // W1: 85 lb × 7 (target 6) -> Increase to 90 lb
    state = logAllPlanned(state, 1, 'single-arm-db-row', 85, 7, 7);
    expect(plan(state, 1, 'single-arm-db-row')).toMatchObject({
      action: 'Increase',
      nextBaseLb: 90,
    });

    // W2: 90 lb × 7 (at 90 lb pulley planning cap) -> Build reps to 7
    state = logAllPlanned(state, 2, 'single-arm-db-row', 90, 7, 7);
    expect(plan(state, 2, 'single-arm-db-row')).toMatchObject({
      action: 'Build reps',
      nextBaseLb: 90,
      nextTargetFinalReps: 7,
    });

    // W3: miss target reps at 90 lb -> Reduce smoothly to 85 lb (NOT 50 lb DB gap jump)
    state = logAllPlanned(state, 3, 'single-arm-db-row', 90, 4, 9.5);
    expect(plan(state, 3, 'single-arm-db-row')).toMatchObject({
      action: 'Reduce',
      nextBaseLb: 85,
    });
  });

  it('validates target overrides and warns only above 90 lb logged/planned', () => {
    const base = {
      loadMode: 'Total' as const,
      incrementLb: 5,
      reps: 8,
      gym: 'Apartment' as const,
      equipment: 'Home pulley + dual handles',
      name: 'Home pulley face pull',
      limits: { noRackPressLimitLb: 135, noRackSquatLimitLb: 135 },
    };
    expect(validateTargetOverride({ ...base, loadLb: 65 }).valid).toBe(true);
    expect(validateTargetOverride({ ...base, loadLb: 90 }).valid).toBe(true);
    expect(validateTargetOverride({ ...base, loadLb: 95 }).loadError).toMatch(
      /90 lb Apartment pulley planning limit/i
    );

    let state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'db-lateral-raise',
      scope: 'remaining',
      week: 1,
      day: 'Thursday',
      variationId: 'home-pulley-face-pull-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 60,
    });
    const over65 = setTargetOverride(state, 2, 'Thursday', 'db-lateral-raise', {
      loadLb: 65,
      reps: 12,
    });
    expect(plan(over65, 2, 'db-lateral-raise').planTopLb).toBe(65);
    const over95 = setTargetOverride(state, 2, 'Thursday', 'db-lateral-raise', {
      loadLb: 95,
      reps: 12,
    });
    expect(plan(over95, 2, 'db-lateral-raise').planTopLb).toBe(60);

    // Warning behavior: null ≤ 90 lb, warns when actual > 90 lb
    expect(
      getApartmentDbRackWarning(
        'Apartment',
        'Total',
        'Home pulley + dual handles',
        'Home pulley face pull',
        90
      )
    ).toBeNull();
    state = logAllPlanned(state, 1, 'db-lateral-raise', 95, 12, 8);
    expect(plan(state, 1, 'db-lateral-raise').dbRackWarning).toMatch(
      /Single-pulley planning limit is 90 lb \(logged 95 lb\)/i
    );
  });

  it('clamps Home pulley starting top load to 90 lb when generating the next block draft', () => {
    const state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'single-arm-db-row',
      scope: 'remaining',
      week: 1,
      day: 'Thursday',
      variationId: 'home-pulley-lat-pulldown-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 95,
    });
    const store: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-1',
      blocks: [{ id: 'block-1', blockNumber: 1, name: 'Block 1', createdAt: 1, updatedAt: 1, state }],
    };
    const draft = generateNextBlockDraft(store, 'block-1');
    const rowSeed = draft.exercises.find((e) => e.exerciseId === 'single-arm-db-row')!;
    expect(rowSeed.startingTopLoadLb).toBe(90);
    expect(rowSeed.adjustmentNote).toBeNull();
  });
});

describe('excludeFromBig3 flag on specialty Total-load lifts', () => {
  it('excludes specialty Big 3 swaps from e1RM, goals, milestones, and forecasts', () => {
    const fresh = createDefaultTrainingState();
    const baseMilestones = computeWorkbook(fresh).dashboard.strengthMilestones;

    const specialtyCases = [
      { slotId: 'bench-press', day: 'Tuesday' as const, variationId: 'spoto-barbell-bench', forecastId: 'bench' as const },
      { slotId: 'bench-press', day: 'Tuesday' as const, variationId: 'machine-chest-press-tue', forecastId: 'bench' as const },
      { slotId: 'deadlift', day: 'Wednesday' as const, variationId: 'deficit-conventional-deadlift', forecastId: 'deadlift' as const },
      { slotId: 'deadlift', day: 'Wednesday' as const, variationId: 'romanian-deadlift-wed', forecastId: 'deadlift' as const },
      { slotId: 'back-squat', day: 'Friday' as const, variationId: 'pin-squat-fri', forecastId: 'squat' as const },
    ];

    for (const tc of specialtyCases) {
      let state = applyExerciseSwap(fresh, {
        slotId: tc.slotId,
        scope: 'remaining',
        week: 1,
        day: tc.day,
        variationId: tc.variationId,
        loadMode: 'Total',
        incrementLb: 5,
        topLoadLb: 225,
      });
      state = logAllPlanned(state, 1, tc.slotId, 325, 8, 7.5);
      const wb = computeWorkbook(state);
      const ep = plan(state, 1, tc.slotId);
      expect(ep.tracksE1rm, tc.variationId).toBe(false);
      expect(ep.finalE1rmLb, tc.variationId).toBeNull();
      expect(ep.goalWeightLb, tc.variationId).toBeNull();
      expect(ep.inMaintenanceMode, tc.variationId).toBe(false);
      expect(wb.dashboard.strengthMilestones, tc.variationId).toEqual(baseMilestones);

      const fc = wb.reassess.goalForecasts.find((f) => f.id === tc.forecastId)!;
      expect(fc.status, tc.variationId).toBe('no-projection');
      expect(fc.reason, tc.variationId).toMatch(/excluded from/i);
    }
  });

  it('keeps standard competition-style Big 3 variants tracking e1RM and goal weights', () => {
    const standardCases = [
      { slotId: 'bench-press', day: 'Tuesday' as const, variationId: 'bench-press', goal: 225 },
      { slotId: 'bench-press', day: 'Tuesday' as const, variationId: 'paused-barbell-bench', goal: 225 },
      { slotId: 'deadlift', day: 'Wednesday' as const, variationId: 'deadlift', goal: 315 },
      { slotId: 'deadlift', day: 'Wednesday' as const, variationId: 'sumo-deadlift', goal: 315 },
      { slotId: 'back-squat', day: 'Friday' as const, variationId: 'back-squat', goal: 315 },
      { slotId: 'back-squat', day: 'Friday' as const, variationId: 'paused-high-bar-squat', goal: 315 },
    ];

    for (const tc of standardCases) {
      const state = applyExerciseSwap(createDefaultTrainingState(), {
        slotId: tc.slotId,
        scope: 'remaining',
        week: 1,
        day: tc.day,
        variationId: tc.variationId,
        loadMode: 'Total',
        incrementLb: 5,
        topLoadLb: 185,
      });
      const ep = plan(state, 1, tc.slotId);
      expect(ep.tracksE1rm, tc.variationId).toBe(true);
      expect(ep.goalWeightLb, tc.variationId).toBe(tc.goal);
    }
  });
});

describe('Cross-slot recall and 1:1 Home pulley isolation', () => {
  it('recalls canonical shared names across slots and keeps 1:1 Home pulley separate from 2:1 Office cable', () => {
    let state = createDefaultTrainingState();

    // Tuesday Incline DB fly -> recalled on Thursday
    state = applyExerciseSwap(state, {
      slotId: 'cable-chest-fly',
      scope: 'session',
      week: 1,
      day: 'Tuesday',
      variationId: 'incline-db-fly-tue',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: 30,
    });
    state = logAllPlanned(state, 1, 'cable-chest-fly', 30, 10, 7.5);

    // Tuesday DB skullcrusher on overhead slot -> recalled on Thursday & pushdown
    state = applyExerciseSwap(state, {
      slotId: 'overhead-cable-triceps',
      scope: 'session',
      week: 1,
      day: 'Tuesday',
      variationId: 'db-skullcrusher-oh-tue',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 25,
    });
    state = logAllPlanned(state, 1, 'overhead-cable-triceps', 25, 10, 7.5);

    // Wednesday Office 2:1 Cable face pull @ 50 lb + Thursday Apartment 1:1 Home pulley face pull @ 25 lb
    state = logAllPlanned(state, 1, 'reverse-pec-deck', 50, 12, 7.5);
    state = applyExerciseSwap(state, {
      slotId: 'db-lateral-raise',
      scope: 'session',
      week: 1,
      day: 'Thursday',
      variationId: 'home-pulley-face-pull-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 25,
    });
    state = logAllPlanned(state, 1, 'db-lateral-raise', 25, 12, 7.5);

    const wb = computeWorkbook(state);
    expect(
      findLastLoggedTopLoadForVariation(wb, {
        variationId: 'incline-db-fly-thu',
        name: 'Incline dumbbell fly',
        loadMode: 'Per hand',
      })
    ).toEqual({ topLoadLb: 30, week: 1, day: 'Tuesday' });

    expect(
      findLastLoggedTopLoadForVariation(wb, {
        variationId: 'db-skullcrusher-thu',
        name: 'Dumbbell skullcrusher',
        loadMode: 'Per hand',
      })
    ).toEqual({ topLoadLb: 25, week: 1, day: 'Tuesday' });

    // Home pulley face pull recalls ONLY 25 lb from Home pulley face pull (NOT 50 lb from Office Cable face pull)
    expect(
      findLastLoggedTopLoadForVariation(wb, {
        variationId: 'home-pulley-face-pull-wed',
        name: 'Home pulley face pull',
        loadMode: 'Total',
      })
    ).toEqual({ topLoadLb: 25, week: 1, day: 'Thursday' });
  });
});

describe('New variation presets', () => {
  it('applies home-pulley to Apartment days only and preserves Office days', () => {
    const fresh = createDefaultTrainingState();
    const after = applyVariationPresetSafely(fresh, 'home-pulley');

    expect(plan(after, 3, 'reverse-crunch').exerciseName).toBe('Home pulley crunch');
    expect(plan(after, 3, 'smith-bench').exerciseName).toBe('Home pulley single-arm chest fly');
    expect(plan(after, 3, 'single-arm-db-row').exerciseName).toBe(
      'Home pulley neutral-grip lat pulldown'
    );
    expect(plan(after, 3, 'db-lateral-raise').exerciseName).toBe('Home pulley face pull');
    expect(plan(after, 3, 'incline-db-press-apt').exerciseName).toBe(
      'Home pulley overhead triceps extension'
    );

    // Office days stay identical
    for (const day of ['Tuesday', 'Wednesday', 'Friday'] as const) {
      const beforeNames = computeWorkbook(fresh)
        .exercisePlans.filter((ep) => ep.week === 3 && ep.day === day)
        .map((ep) => ep.exerciseName);
      const afterNames = computeWorkbook(after)
        .exercisePlans.filter((ep) => ep.week === 3 && ep.day === day)
        .map((ep) => ep.exerciseName);
      expect(afterNames, day).toEqual(beforeNames);
    }
  });

  it('applies upper-hypertrophy-mix and combat-athletic cleanly while locking logged history', () => {
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'cable-chest-fly', 25, 10, 7.5);
    state = logAllPlanned(state, 1, 'reverse-crunch', 0, 12, 7.5);

    const upper = applyVariationPresetSafely(state, 'upper-hypertrophy-mix');
    expect(plan(upper, 1, 'cable-chest-fly').exerciseName).toBe('Cable chest fly'); // locked
    expect(plan(upper, 2, 'cable-chest-fly').exerciseName).toBe('Incline dual-cable fly');
    expect(plan(upper, 2, 'overhead-cable-triceps').exerciseName).toBe('Incline EZ-bar French press');
    expect(plan(upper, 2, 'ez-bar-curl').exerciseName).toBe('Bayesian single-arm cable curl');

    const combat = applyVariationPresetSafely(state, 'combat-athletic');
    expect(plan(combat, 1, 'reverse-crunch').exerciseName).toBe('Reverse crunch'); // locked
    expect(plan(combat, 2, 'reverse-crunch').exerciseName).toBe('Home pulley Pallof press');
    expect(plan(combat, 2, 'reverse-pec-deck').exerciseName).toBe('Side-lying DB external rotation');
    expect(plan(combat, 2, 'cable-crunch').exerciseName).toBe('Cable Pallof press');
  });
});

describe('Decline bench availability at both Apartment and Office gyms', () => {
  it('makes DB/BW decline variations available at both gyms and keeps barbell/EZ-bar decline Office-only', () => {
    const bothCases = [
      ['cable-chest-fly', 'decline-db-fly-apt'],
      ['cable-crunch', 'decline-weighted-situp-apt'],
      ['bench-press', 'decline-db-bench-tue'],
      ['rope-triceps-pushdown', 'decline-db-skullcrusher-tue'],
      ['cable-crunch', 'decline-situp-fri'],
    ] as const;
    for (const [slotId, varId] of bothCases) {
      const v = getVariationsForSlot(slotId).find((item) => item.id === varId)!;
      expect(v, `${slotId}/${varId}`).toBeTruthy();
      expect(isVariationAvailableAtGym(v.gymFit, 'Apartment'), `${varId} Apt`).toBe(true);
      expect(isVariationAvailableAtGym(v.gymFit, 'Office'), `${varId} Office`).toBe(true);
    }

    const declineBb = getVariationsForSlot('bench-press').find((v) => v.id === 'decline-barbell-bench')!;
    expect(declineBb.gymFit).toBe('Office');
    expect(declineBb.excludeFromBig3).toBe(true);

    const declineEz = getVariationsForSlot('rope-triceps-pushdown').find(
      (v) => v.id === 'decline-ez-skullcrusher-tue'
    )!;
    expect(declineEz.gymFit).toBe('Office');

    // Decline barbell bench excluded from Big 3 e1RM & goal weight when swapped permanently
    let state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'bench-press',
      scope: 'remaining',
      week: 1,
      day: 'Tuesday',
      variationId: 'decline-barbell-bench',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 195,
    });
    state = logAllPlanned(state, 1, 'bench-press', 225, 8, 7.5);
    const ep = plan(state, 1, 'bench-press');
    expect(ep.tracksE1rm).toBe(false);
    expect(ep.finalE1rmLb).toBeNull();
    expect(ep.goalWeightLb).toBeNull();
  });

  it('recalls Decline dumbbell bench press and Decline dumbbell skullcrusher across slots', () => {
    let state = createDefaultTrainingState();
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'session',
      week: 1,
      day: 'Tuesday',
      variationId: 'decline-db-bench-tue',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: 60,
    });
    state = logAllPlanned(state, 1, 'bench-press', 60, 8, 7.5);

    state = applyExerciseSwap(state, {
      slotId: 'rope-triceps-pushdown',
      scope: 'session',
      week: 1,
      day: 'Tuesday',
      variationId: 'decline-db-skullcrusher-tue',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: 30,
    });
    state = logAllPlanned(state, 1, 'rope-triceps-pushdown', 30, 10, 7.5);

    const wb = computeWorkbook(state);
    expect(
      findLastLoggedTopLoadForVariation(wb, {
        variationId: 'decline-db-bench-thu',
        name: 'Decline dumbbell bench press',
        loadMode: 'Per hand',
      })
    ).toEqual({ topLoadLb: 60, week: 1, day: 'Tuesday' });

    expect(
      findLastLoggedTopLoadForVariation(wb, {
        variationId: 'decline-db-skullcrusher-thu',
        name: 'Decline dumbbell skullcrusher',
        loadMode: 'Per hand',
      })
    ).toEqual({ topLoadLb: 30, week: 1, day: 'Tuesday' });
  });
});
