import { describe, expect, it } from 'vitest';
import {
  EXERCISE_VARIATIONS,
  VARIATION_PRESETS,
  getVariationsForSlot,
} from '../../data/exerciseVariations';
import { EXERCISE_TEMPLATES, createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import {
  applyExerciseSwap,
  applyVariationPresetSafely,
  findLastLoggedTopLoadForVariation,
  getApartmentDbRackWarning,
  isVariationAvailableAtGym,
  revertSessionExerciseSwap,
  setSessionGymOverride,
} from '../swaps';

const FORBIDDEN_EQUIPMENT_RE =
  /pec deck|\btrap\s|hex bar|safety squat|landmine|\bt-bar\b|hack squat|belt squat|prone leg curl|lying hamstring|standing calf machine|lateral raise machine|hammer\/plate|iso-lateral|preacher|ab wheel|resistance band|plyo box|box step-up|dip station|dip bars/i;

describe('Gym equipment catalog & defaults (Slice 1)', () => {
  it('provides at least one Apartment and one Office variation for all 34 slots', () => {
    expect(EXERCISE_TEMPLATES).toHaveLength(34);
    for (const slot of EXERCISE_TEMPLATES) {
      const vars = getVariationsForSlot(slot.id);
      expect(vars.length, `${slot.id} should have variations`).toBeGreaterThan(0);

      const aptFit = vars.some((v) => v.gymFit === 'Apartment' || v.gymFit === 'Both');
      const offFit = vars.some((v) => v.gymFit === 'Office' || v.gymFit === 'Both');
      expect(aptFit, `${slot.id} must have an Apartment-compatible option`).toBe(true);
      expect(offFit, `${slot.id} must have an Office-compatible option`).toBe(true);
    }
  });

  it('excludes unavailable equipment and enforces accurate Apartment vs Office gymFit tags', () => {
    const seenIds = new Set<string>();
    for (const [slotId, vars] of Object.entries(EXERCISE_VARIATIONS)) {
      for (const v of vars) {
        expect(seenIds.has(v.id), `Duplicate variation id "${v.id}" in ${slotId}`).toBe(false);
        seenIds.add(v.id);

        const text = `${v.name} | ${v.equipment} | ${v.cue}`;
        expect(text, `${slotId}/${v.id} uses forbidden equipment`).not.toMatch(
          FORBIDDEN_EQUIPMENT_RE
        );

        if (/smith/i.test(v.equipment) || /smith/i.test(v.name)) {
          expect(v.gymFit, `${slotId}/${v.id} Smith must be Apartment only`).toBe('Apartment');
        }
        if (/kettlebell/i.test(v.equipment) || /kettlebell/i.test(v.name)) {
          expect(v.gymFit, `${slotId}/${v.id} Kettlebell must be Apartment only`).toBe('Apartment');
        }
        if (
          (/decline/i.test(v.equipment) || /decline/i.test(v.name)) &&
          !/smith|kettlebell|\brack\b|ez-bar/i.test(`${v.equipment} ${v.name}`)
        ) {
          expect(
            v.gymFit,
            `${slotId}/${v.id} DB/BW decline bench variations must fit Both gyms`
          ).toBe('Both');
        }
        if (/home pulley/i.test(v.equipment) || /home pulley/i.test(v.name)) {
          expect(v.gymFit, `${slotId}/${v.id} Home pulley must be Apartment only`).toBe('Apartment');
          expect(
            `${v.equipment} ${v.name}`,
            `${slotId}/${v.id} Home pulley must not trigger DB/KB cap regex`
          ).not.toMatch(/dumbbell|\bdb\b|kettlebell|\bkb\b/i);
          expect(
            text,
            `${slotId}/${v.id} Home pulley must match confirmed high-pulley single/dual handles`
          ).not.toMatch(/\blow pulley\b|home pulley \(low\)|\blat bar\b|\bstraight bar\b|\brope\b/i);
        }
        if (/\brack\b|ez-bar/i.test(v.equipment)) {
          expect(v.gymFit, `${slotId}/${v.id} racks and EZ-bars must be Office only`).toBe('Office');
        }
        if (/pull-up bar|assisted pull-up/i.test(v.equipment)) {
          expect(v.gymFit, `${slotId}/${v.id} Pull-up station must be Office only`).toBe('Office');
        }
      }
    }
  });

  it('maps every VARIATION_PRESETS entry to an existing variation ID', () => {
    for (const preset of VARIATION_PRESETS) {
      for (const [slotId, varId] of Object.entries(preset.mapping)) {
        const slot = EXERCISE_TEMPLATES.find((e) => e.id === slotId);
        expect(slot, `Preset "${preset.id}" references missing slot "${slotId}"`).toBeTruthy();
        const vars = getVariationsForSlot(slotId);
        const variation = vars.find((v) => v.id === varId);
        expect(
          Boolean(variation),
          `Preset "${preset.id}" maps ${slotId} -> missing "${varId}"`
        ).toBe(true);
        expect(
          isVariationAvailableAtGym(variation!.gymFit, slot!.gym),
          `Preset "${preset.id}" maps ${slotId} (${slot!.gym}) -> incompatible "${varId}" (${variation!.gymFit})`
        ).toBe(true);
      }
    }
  });

  it('updates Wednesday Office defaults and Apartment DB increments', () => {
    const row = EXERCISE_TEMPLATES.find((e) => e.id === 'chest-supported-row')!;
    expect(row.name).toBe('Chest-supported incline DB row');
    expect(row.loadMode).toBe('Per hand');

    const rearDelt = EXERCISE_TEMPLATES.find((e) => e.id === 'reverse-pec-deck')!;
    expect(rearDelt.name).toBe('Cable face pull');
    expect(rearDelt.loadMode).toBe('Total');

    for (const aptDbId of [
      'db-rdl',
      'db-calf-raise',
      'single-arm-db-row',
      'db-lateral-raise',
      'incline-db-press-apt',
    ]) {
      const slot = EXERCISE_TEMPLATES.find((e) => e.id === aptDbId)!;
      expect(slot.defaultIncrementLb, `${aptDbId} should use 5 lb increment`).toBe(5);
    }
  });
});

describe('Single-session swap & progression isolation (Slice 2)', () => {
  it('swaps one session only, clears load mode mismatch, and isolates progression and Big 3 e1RM', () => {
    let state = createDefaultTrainingState();
    // Week 1 barbell bench hits 185 x 6 @ RPE 8 -> W2 base = 190
    state.setLogs[setLogKey(1, 'bench-press', 1)] = { actualLb: 145, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 2)] = { actualLb: 155, actualReps: 8, rpe: 7, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 3)] = { actualLb: 170, actualReps: 6, rpe: 7.5, notes: '' };
    state.setLogs[setLogKey(1, 'bench-press', 4)] = { actualLb: 185, actualReps: 6, rpe: 8, notes: '' };

    // Swap W2 bench to Flat DB bench (Per hand) for this session only
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'session',
      week: 2,
      day: 'Tuesday',
      variationId: 'flat-db-bench-office',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: null,
      clearEnteredSetLoads: false,
    });

    let wb = computeWorkbook(state);
    const w1 = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    const w2 = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    const w3 = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bench-press')!;

    expect(w1.exerciseName).toBe('Barbell bench press');
    expect(w2.exerciseName).toBe('Flat dumbbell bench press');
    expect(w2.plannedExerciseName).toBe('Barbell bench press');
    expect(w2.loadMode).toBe('Per hand');
    expect(w2.isSessionSwap).toBe(true);
    expect(w2.planTopLb).toBeNull();
    expect(w2.sets.filter((s) => s.planActive).every((s) => s.planLb === null)).toBe(true);
    expect(w2.action).toBe('Session swap');
    expect(w2.tracksE1rm).toBe(false);
    expect(w3.exerciseName).toBe('Barbell bench press');
    expect(w3.loadMode).toBe('Total');
    expect(w3.baseTopLb).toBe(190);

    // Log heavy DB sets in W2 (e.g., 50 lb x 10 @ RPE 8) -> W3 base still 190, no W2 bench e1RM
    for (const s of [1, 2, 3, 4]) {
      state.setLogs[setLogKey(2, 'bench-press', s)] = {
        actualLb: 50,
        actualReps: s === 4 ? 10 : 8,
        rpe: 8,
        notes: '',
      };
    }
    wb = computeWorkbook(state);
    const w2After = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    const w3After = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bench-press')!;
    expect(w2After.completedSets).toBe(4);
    expect(w2After.finalE1rmLb).toBeNull();
    expect(w3After.baseTopLb).toBe(190);
    expect(wb.weeklyMetrics.find((m) => m.week === 2)!.benchE1rm).toBeNull();
    expect(wb.weeklyMetrics.find((m) => m.week === 2)!.loggedSets).toBe(4);
    expect(wb.weeklyMetrics.find((m) => m.week === 2)!.volumeLbReps).toBe(1700);
    expect(wb.dashboard.adherence.setsDone).toBe(8);
    expect(wb.dashboard.strengthMilestones[0].bestWorkingSetOverall).toEqual({
      weightLb: 185,
      reps: 6,
      rpe: 8,
    });
  });

  it('uses explicit topLoadLb on same-mode single-session swap (even on deload) without altering next week', () => {
    let state = createDefaultTrainingState();
    state.exerciseConfigs['leg-press'].topLoadLb = 360;
    for (const s of [1, 2, 3, 4]) {
      state.setLogs[setLogKey(1, 'leg-press', s)] = {
        actualLb: 360,
        actualReps: s === 1 ? 10 : s === 4 ? 7 : 8,
        rpe: 7,
        notes: '',
      };
    }

    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'session',
      week: 2,
      day: 'Friday',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 200,
    });

    for (const s of [1, 2, 3, 4]) {
      state.setLogs[setLogKey(2, 'leg-press', s)] = {
        actualLb: 200,
        actualReps: 8,
        rpe: 7,
        notes: '',
      };
    }

    const wb = computeWorkbook(state);
    const w2 = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'leg-press')!;
    const w3 = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!;
    expect(w2.planTopLb).toBe(200);
    expect(w2.sets[3].planLb).toBe(200);
    expect(w3.exerciseName).toBe('Standard leg press');
    expect(w3.baseTopLb).toBe(365);

    // Explicit topLoadLb on Deload week W4 is used directly as planTopLb
    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'session',
      week: 4,
      day: 'Friday',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 180,
    });
    const wbDeload = computeWorkbook(state);
    const w4 = wbDeload.exercisePlans.find((e) => e.week === 4 && e.exerciseId === 'leg-press')!;
    expect(w4.planTopLb).toBe(180);
  });

  it('reverts a single-session swap and honors clearEnteredSetLoads while preserving notes', () => {
    let state = createDefaultTrainingState();
    state.setLogs[setLogKey(2, 'bench-press', 1)] = {
      actualLb: 150,
      actualReps: 8,
      rpe: 7,
      notes: 'felt tight',
    };

    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'session',
      week: 2,
      day: 'Tuesday',
      variationId: 'flat-db-bench-office',
      loadMode: 'Per hand',
      incrementLb: 2.5,
      topLoadLb: null,
      clearEnteredSetLoads: true,
    });
    expect(state.setLogs[setLogKey(2, 'bench-press', 1)].actualLb).toBeNull();
    expect(state.setLogs[setLogKey(2, 'bench-press', 1)].notes).toBe('felt tight');

    // Revert restores original exercise cleanly
    state = revertSessionExerciseSwap(state, 2, 'Tuesday', 'bench-press');
    const wb = computeWorkbook(state);
    const w2 = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'bench-press')!;
    expect(w2.isSessionSwap).toBe(false);
    expect(w2.exerciseName).toBe('Barbell bench press');
    expect(w2.loadMode).toBe('Total');
  });
});

describe('Multi-week swaps & history locks (Slice 3)', () => {
  it('applies remaining-week swap from W5 without inheriting W3 weight or rewriting W0–W4', () => {
    let state = createDefaultTrainingState();
    state.exerciseConfigs['leg-press'].topLoadLb = 360;
    for (const w of [1, 2, 3]) {
      const wbStep = computeWorkbook(state);
      const ep = wbStep.exercisePlans.find((e) => e.week === w && e.exerciseId === 'leg-press')!;
      for (const s of ep.sets.filter((x) => x.planActive)) {
        state.setLogs[s.key] = {
          actualLb: s.planLb,
          actualReps: (s.planReps ?? 6) + 1,
          rpe: 7,
          notes: '',
        };
      }
    }

    // Place a conflicting session swap on W5 & W6 first
    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'session',
      week: 5,
      day: 'Friday',
      variationId: 'db-walking-lunge',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: null,
    });
    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'session',
      week: 6,
      day: 'Friday',
      variationId: 'db-walking-lunge',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: null,
    });

    // Apply remaining-weeks swap starting W5 to Cable leg press @ 200 lb
    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'remaining',
      week: 5,
      day: 'Friday',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 200,
    });

    let wb = computeWorkbook(state);
    expect(wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!.exerciseName).toBe(
      'Standard leg press'
    );
    expect(wb.exercisePlans.find((e) => e.week === 4 && e.exerciseId === 'leg-press')!.exerciseName).toBe(
      'Standard leg press'
    );
    const w5 = wb.exercisePlans.find((e) => e.week === 5 && e.exerciseId === 'leg-press')!;
    expect(w5.exerciseName).toBe('Cable leg press machine');
    expect(w5.isSessionSwap).toBe(false);
    expect(w5.baseTopLb).toBe(200);
    expect(w5.planTopLb).toBe(200);

    // Log W5 -> progresses W6 cable leg press to 205
    for (const s of w5.sets.filter((x) => x.planActive)) {
      state.setLogs[s.key] = {
        actualLb: s.planLb,
        actualReps: (s.planReps ?? 6) + 1,
        rpe: 7,
        notes: '',
      };
    }
    wb = computeWorkbook(state);
    const w6 = wb.exercisePlans.find((e) => e.week === 6 && e.exerciseId === 'leg-press')!;
    expect(w6.exerciseName).toBe('Cable leg press machine');
    expect(w6.baseTopLb).toBe(205);
  });

  it('starts fresh when remaining-week swap begins on Deload W4 (W5 does not inherit W3 old load)', () => {
    let state = createDefaultTrainingState();
    state.exerciseConfigs['leg-press'].topLoadLb = 360;
    const wbInit = computeWorkbook(state);
    const w3 = wbInit.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!;
    for (const s of w3.sets.filter((x) => x.planActive)) {
      state.setLogs[s.key] = { actualLb: 360, actualReps: 7, rpe: 7, notes: '' };
    }

    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'remaining',
      week: 4,
      day: 'Friday',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 200,
    });

    const wb = computeWorkbook(state);
    const w5 = wb.exercisePlans.find((e) => e.week === 5 && e.exerciseId === 'leg-press')!;
    expect(w5.exerciseName).toBe('Cable leg press machine');
    expect(w5.baseTopLb).toBe(200);
  });

  it('locks already-logged weeks with history-lock on all-unlogged swap and presets', () => {
    let state = createDefaultTrainingState();
    state.exerciseConfigs['leg-press'].topLoadLb = 360;
    for (const w of [1, 2]) {
      for (const s of [1, 2, 3, 4]) {
        state.setLogs[setLogKey(w, 'leg-press', s)] = {
          actualLb: w === 1 ? 360 : 365,
          actualReps: 7,
          rpe: 7,
          notes: '',
        };
      }
    }

    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'all-unlogged',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 195,
    });

    let wb = computeWorkbook(state);
    const w1 = wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'leg-press')!;
    const w2 = wb.exercisePlans.find((e) => e.week === 2 && e.exerciseId === 'leg-press')!;
    const w3 = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!;
    expect(w1.exerciseName).toBe('Standard leg press');
    expect(w1.isHistoryLocked).toBe(true);
    expect(w2.exerciseName).toBe('Standard leg press');
    expect(w2.isHistoryLocked).toBe(true);
    expect(w3.exerciseName).toBe('Cable leg press machine');
    expect(w3.baseTopLb).toBe(195);

    // Preset switch also preserves W1-W2 history-locked leg-press
    state = applyVariationPresetSafely(state, 'free-weight');
    wb = computeWorkbook(state);
    expect(wb.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'leg-press')!.exerciseName).toBe(
      'Standard leg press'
    );
    expect(wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!.exerciseName).toBe(
      'Dumbbell walking lunge'
    );

    // Switching back to classic clears same-mode swapped machine weight instead of carrying it onto barbell/default
    state = applyExerciseSwap(state, {
      slotId: 'incline-db-press',
      scope: 'all-unlogged',
      variationId: 'incline-machine-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 150,
    });
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'all-unlogged',
      variationId: 'machine-chest-press-tue',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 140,
    });
    state = applyVariationPresetSafely(state, 'classic');
    expect(state.exerciseConfigs['bench-press'].topLoadLb).toBeNull();
    expect(state.exerciseConfigs['incline-db-press'].topLoadLb).toBeNull();
  });
});

describe('Top-load recall, gym override, and Apartment DB rack warnings (Slice 4)', () => {
  it('recalls last logged top load by variation and cross-slot normalized name, returns null for BW', () => {
    let state = createDefaultTrainingState();
    // Single-session swap leg-press -> cable-leg-press in W2, log 210 lb
    state = applyExerciseSwap(state, {
      slotId: 'leg-press',
      scope: 'session',
      week: 2,
      day: 'Friday',
      variationId: 'cable-leg-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 210,
    });
    state.setLogs[setLogKey(2, 'leg-press', 4)] = {
      actualLb: 210,
      actualReps: 8,
      rpe: 7.5,
      notes: '',
    };

    // Cross-slot match: Thursday smith-bench swapped to Flat dumbbell bench press @ 50 lb Per hand
    state = applyExerciseSwap(state, {
      slotId: 'smith-bench',
      scope: 'session',
      week: 1,
      day: 'Thursday',
      variationId: 'flat-db-bench-apt',
      loadMode: 'Per hand',
      incrementLb: 5,
      topLoadLb: 50,
    });
    state.setLogs[setLogKey(1, 'smith-bench', 3)] = {
      actualLb: 50,
      actualReps: 8,
      rpe: 7,
      notes: '',
    };

    const wb = computeWorkbook(state);
    const recalledCable = findLastLoggedTopLoadForVariation(wb, {
      variationId: 'cable-leg-press',
      name: 'Cable leg press machine',
      loadMode: 'Total',
      beforeOrAtWeek: 6,
    });
    expect(recalledCable).toEqual({ topLoadLb: 210, week: 2, day: 'Friday' });

    const recalledDbBench = findLastLoggedTopLoadForVariation(wb, {
      variationId: 'flat-db-bench-office',
      name: 'Flat dumbbell bench press',
      loadMode: 'Per hand',
      beforeOrAtWeek: 3,
    });
    expect(recalledDbBench).toEqual({ topLoadLb: 50, week: 1, day: 'Thursday' });

    const recalledBw = findLastLoggedTopLoadForVariation(wb, {
      variationId: 'assisted-pullup-machine',
      name: 'Assisted pull-up machine',
      loadMode: 'Bodyweight',
    });
    expect(recalledBw).toBeNull();
  });

  it('toggles session gym override, auto-swaps unavailable lifts, and reverts on toggle back', () => {
    let state = createDefaultTrainingState();
    state = setSessionGymOverride(state, 3, 'Friday', 'Apartment');
    let wb = computeWorkbook(state);

    const friSession = wb.sessions.find((s) => s.week === 3 && s.day === 'Friday')!;
    expect(friSession.gym).toBe('Apartment');
    expect(friSession.defaultGym).toBe('Office');
    expect(friSession.isGymOverridden).toBe(true);

    const squat = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'back-squat')!;
    const lp = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!;
    const bss = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bulgarian-split-squat')!;
    expect(squat.exerciseName).toBe('Smith machine squat');
    expect(squat.isAvailableAtGym).toBe(true);
    expect(lp.isAvailableAtGym).toBe(true);
    expect(lp.exerciseName).not.toBe('Standard leg press');
    expect(bss.exerciseName).toBe('Bulgarian split squat');
    expect(bss.isAvailableAtGym).toBe(true);

    // Toggle back to default Office clears gymOverride and reverts auto-swaps cleanly
    state = setSessionGymOverride(state, 3, 'Friday', 'Office');
    wb = computeWorkbook(state);
    const friBack = wb.sessions.find((s) => s.week === 3 && s.day === 'Friday')!;
    expect(friBack.gym).toBe('Office');
    expect(friBack.isGymOverridden).toBe(false);
    expect(wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'back-squat')!.exerciseName).toBe(
      'Barbell back squat'
    );
    expect(wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!.exerciseName).toBe(
      'Standard leg press'
    );

    // Opting out of auto-swap still flags unavailable exercises
    const manual = setSessionGymOverride(createDefaultTrainingState(), 3, 'Friday', 'Apartment', {
      autoSwapUnavailable: false,
    });
    const wbManual = computeWorkbook(manual);
    expect(wbManual.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'back-squat')!.isAvailableAtGym).toBe(
      false
    );
    expect(wbManual.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'leg-press')!.isAvailableAtGym).toBe(
      false
    );
  });

  it('shows Apartment DB rack-gap warnings for 55–70 lb and >75 lb only at Apartment gym', () => {
    expect(getApartmentDbRackWarning('Apartment', 'Per hand', 'Dumbbells', 'DB RDL', 50)).toBeNull();
    expect(getApartmentDbRackWarning('Apartment', 'Per hand', 'Dumbbells', 'DB RDL', 55)).toMatch(
      /55–70 lb/
    );
    expect(getApartmentDbRackWarning('Apartment', 'Per hand', 'Dumbbells', 'DB RDL', 70)).toMatch(
      /55–70 lb/
    );
    expect(getApartmentDbRackWarning('Apartment', 'Per hand', 'Dumbbells', 'DB RDL', 75)).toBeNull();
    expect(getApartmentDbRackWarning('Apartment', 'Per hand', 'Dumbbells', 'DB RDL', 80)).toMatch(
      /75 lb/
    );
    expect(getApartmentDbRackWarning('Office', 'Per hand', 'Dumbbells', 'DB RDL', 60)).toBeNull();
  });
});
