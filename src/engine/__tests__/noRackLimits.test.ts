import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, setLogKey } from '../calculations';
import { validateAndNormalizeState } from '../storage';
import { applyExerciseSwap, setSessionGymOverride } from '../swaps';
import type { ApplySwapParams } from '../swaps';
import type { DayOfWeek, TrainingState } from '../types';
import { apartmentOptions, plan } from './helpers';

const DAY: Record<string, DayOfWeek> = {
  'smith-squat': 'Monday',
  'bench-press': 'Tuesday',
  'smith-bench': 'Thursday',
  'back-squat': 'Friday',
};

/** Swaps a total-weight barbell lift in, by default from week 1 onwards. */
function swapIn(
  state: TrainingState,
  slotId: string,
  variationId: string,
  topLoadLb: number | null,
  options: Partial<ApplySwapParams> = {},
): TrainingState {
  return applyExerciseSwap(state, {
    slotId,
    variationId,
    topLoadLb,
    scope: 'remaining',
    week: 1,
    day: DAY[slotId],
    loadMode: 'Total',
    incrementLb: 5,
    ...options,
  });
}

/** Logs every planned set of one workout, matching planned reps on earlier sets unless the test logs a final-set miss. */
function logSets(
  state: TrainingState,
  week: number,
  slotId: string,
  actualLb: number,
  actualReps: number,
  rpe: number,
): TrainingState {
  const ep = plan(state, week, slotId);
  const setLogs = { ...state.setLogs };
  for (let s = 1; s <= ep.planSets; s++) {
    const planned = ep.sets[s - 1]?.planReps ?? actualReps;
    const reps = s === ep.planSets ? actualReps : Math.max(actualReps, planned);
    setLogs[setLogKey(week, slotId, s)] = { actualLb, actualReps: reps, rpe, notes: '' };
  }
  return { ...state, setLogs };
}

function withLimits(state: TrainingState, press: number, squat: number): TrainingState {
  return {
    ...state,
    assumptions: {
      ...state.assumptions,
      noRackPressLimitLb: press,
      noRackSquatLimitLb: squat,
    },
  };
}

/** The heaviest weight planned for an exercise in each week. */
function heaviestPlannedByWeek(state: TrainingState, slotId: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const ep of computeWorkbook(state).exercisePlans) {
    if (ep.exerciseId !== slotId) continue;
    const loads = [ep.planTopLb, ...ep.sets.map((s) => s.planLb)].filter((n) => n !== null);
    out.set(ep.week, Math.max(...loads));
  }
  return out;
}

const at = (state: TrainingState, week: number, gym: 'Apartment' | 'Office') =>
  setSessionGymOverride(state, week, 'Friday', gym);

/** Front squats every Friday from week 1, with week 1 moved to the apartment. */
const frontSquat = (startLb: number | null) =>
  at(
    swapIn(createDefaultTrainingState(), 'back-squat', 'barbell-front-squat', startLb),
    1,
    'Apartment',
  );

describe('Light apartment pressing and squatting (no rack)', () => {
  it('offers floor-start lifts for the Smith lifts and the heavy office lifts', () => {
    expect(apartmentOptions('smith-bench')).toContain('Barbell floor press');
    expect(apartmentOptions('bench-press')).toContain('Barbell floor press');
    for (const slotId of ['smith-squat', 'back-squat']) {
      expect(apartmentOptions(slotId)).toEqual(
        expect.arrayContaining(['Barbell front squat', 'Zercher squat']),
      );
    }
    expect(apartmentOptions('bench-press')).not.toContain('Barbell bench press');
    expect(apartmentOptions('back-squat')).not.toContain('Barbell back squat');
  });

  it('never plans a set above 135 lb in any week, even from a heavy starting weight', () => {
    const vacation = {
      ...createDefaultTrainingState(),
      assumptions: { ...createDefaultTrainingState().assumptions, vacationWeeks: [6] },
    };
    for (const [slotId, variationId] of [
      ['smith-bench', 'barbell-floor-press-thu'],
      ['smith-squat', 'barbell-front-squat-mon'],
      ['smith-squat', 'zercher-squat-mon'],
    ]) {
      const state = swapIn(vacation, slotId, variationId, 225, {
        scope: 'all-unlogged',
        week: undefined,
        day: undefined,
      });
      const weeks = heaviestPlannedByWeek(state, slotId);
      expect(weeks.size).toBe(13); // Supplementary lifts skip the return week
      expect(Math.max(...weeks.values()), variationId).toBe(135);
      // Deload is lighter than the light plan: 85% of 135 lb
      expect(weeks.get(4), variationId).toBe(115);
    }
  });

  it('holds a one-day swap to the limit, set by set', () => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      185,
      { scope: 'session', week: 3 },
    );
    state = {
      ...state,
      exerciseConfigs: {
        ...state.exerciseConfigs,
        // Back-off sets after a heavier first set
        'smith-bench': { ...state.exerciseConfigs['smith-bench'], ratios: [1.2, 1.1, 1, 1] },
      },
    };
    expect(plan(state, 3, 'smith-bench').sets.map((s) => s.planLb)).toEqual([
      135, 135, 135, 135,
    ]);
  });

  it('uses separate limits for pressing and squatting, rounded down to a loadable weight', () => {
    let state = withLimits(createDefaultTrainingState(), 118, 155);
    state = swapIn(state, 'smith-bench', 'barbell-floor-press-thu', 200);
    state = swapIn(state, 'smith-squat', 'zercher-squat-mon', 200);
    expect(plan(state, 3, 'smith-bench').planTopLb).toBe(115);
    expect(plan(state, 3, 'smith-squat').planTopLb).toBe(155);
  });

  it('adds weight up to the limit, then asks for reps instead', () => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      130,
    );
    state = logSets(state, 1, 'smith-bench', 130, 7, 7);
    expect(plan(state, 1, 'smith-bench')).toMatchObject({
      action: 'Increase',
      nextBaseLb: 135,
    });

    state = logSets(state, 2, 'smith-bench', 135, 9, 7);
    expect(plan(state, 2, 'smith-bench')).toMatchObject({
      action: 'Build reps',
      nextBaseLb: 135,
    });
    expect(plan(state, 3, 'smith-bench').planTopLb).toBe(135);
  });

  it('plans the limit next after a jump straight to it, or past it', () => {
    const start = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      115,
    );
    for (const lb of [135, 155]) {
      const state = logSets(start, 1, 'smith-bench', lb, 8, 7);
      expect(plan(state, 1, 'smith-bench')).toMatchObject({
        action: 'Build reps',
        nextBaseLb: 135,
      });
      expect(plan(state, 2, 'smith-bench').planTopLb).toBe(135);
    }
  });

  it('still lowers the weight after a missed set at the limit', () => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      200,
    );
    state = logSets(state, 1, 'smith-bench', 135, 4, 10);
    expect(plan(state, 1, 'smith-bench').action).toBe('Reduce');
    expect(plan(state, 2, 'smith-bench').planTopLb).toBe(130); // 135 less 5%, to the nearest 5 lb
  });

  it('does not limit the same lift at the office, before or after an apartment day', () => {
    let state = swapIn(createDefaultTrainingState(), 'back-squat', 'barbell-front-squat', 205);
    expect(plan(state, 1, 'back-squat').planTopLb).toBe(205);

    state = setSessionGymOverride(state, 2, 'Friday', 'Apartment');
    expect(plan(state, 2, 'back-squat').planTopLb).toBe(135);
    state = logSets(state, 2, 'back-squat', 135, 8, 7);
    expect(plan(state, 2, 'back-squat').action).toBe('Build reps');
    expect(plan(state, 3, 'back-squat').planTopLb).toBe(205);
  });

  it('never counts toward the bench or squat goals, at either gym', () => {
    const fresh = createDefaultTrainingState();
    const before = computeWorkbook(fresh).dashboard;
    for (const [slotId, variationId] of [
      ['bench-press', 'barbell-floor-press'],
      ['back-squat', 'barbell-front-squat'],
      ['back-squat', 'zercher-squat'],
    ]) {
      for (const gym of ['Apartment', 'Office'] as const) {
        let state = swapIn(fresh, slotId, variationId, 135);
        state = setSessionGymOverride(state, 1, DAY[slotId], gym);
        state = logSets(state, 1, slotId, 320, 8, 7);

        const lift = plan(state, 1, slotId);
        expect(lift.completedSets).toBe(lift.planSets);
        expect(lift.finalE1rmLb).toBeNull();
        expect(lift.goalWeightLb).toBeNull();
        expect(lift.inMaintenanceMode).toBe(false);
        expect(computeWorkbook(state).dashboard.strengthMilestones).toEqual(
          before.strengthMilestones,
        );
      }
    }
  });

  it('leaves the office bench press and back squat weights alone', () => {
    let state = createDefaultTrainingState();
    for (const [slotId, variationId] of [
      ['bench-press', 'barbell-floor-press'],
      ['back-squat', 'zercher-squat'],
    ]) {
      state = setSessionGymOverride(state, 2, DAY[slotId], 'Apartment');
      state = swapIn(state, slotId, variationId, 95, { scope: 'session', week: 2 });
      state = logSets(state, 2, slotId, 95, 12, 6);
    }
    // Default starting weights, untouched by the light week 2
    expect(plan(state, 3, 'bench-press').planTopLb).toBe(185);
    expect(plan(state, 3, 'back-squat').planTopLb).toBe(275);
    expect(plan(state, 3, 'back-squat').exerciseName).toBe('Barbell back squat');
  });

  it('reminds you there are no safety bars, and says when to add reps', () => {
    const floorPress = (lb: number | null) =>
      swapIn(createDefaultTrainingState(), 'smith-bench', 'barbell-floor-press-thu', lb);

    const light = plan(floorPress(115), 3, 'smith-bench');
    expect(light.noRackNote).toBe('No safety bars: stop a couple of reps before failure.');
    expect(plan(floorPress(135), 3, 'smith-bench').noRackNote).toBe(
      'No safety bars: stop a couple of reps before failure. You are at your weight limit, so add reps, not weight.',
    );
    expect(plan(createDefaultTrainingState(), 3, 'smith-bench').noRackNote).toBeNull();

    const office = swapIn(
      createDefaultTrainingState(),
      'back-squat',
      'barbell-front-squat',
      205,
    );
    expect(plan(office, 3, 'back-squat').noRackNote).toBeNull();
  });

  it('does not ask for more reps right after a missed set at the limit', () => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      135,
    );
    state = logSets(state, 1, 'smith-bench', 135, 4, 10);
    const reminder = 'No safety bars: stop a couple of reps before failure.';
    expect(plan(state, 1, 'smith-bench')).toMatchObject({
      action: 'Reduce',
      noRackNote: reminder,
    });

    const oneDay = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      135,
      { scope: 'session' },
    );
    const missed = logSets(oneDay, 1, 'smith-bench', 135, 4, 10);
    expect(plan(missed, 1, 'smith-bench').noRackNote).toBe(reminder);
  });

  it.each([
    ['Per side', 'per side'],
    ['Per hand', 'per hand'],
  ] as const)('counts the bar when the lift is logged %s', (loadMode, wording) => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      200,
      { loadMode },
    );
    // 45 lb a side on a 45 lb bar is 135 lb
    expect(plan(state, 3, 'smith-bench').planTopLb).toBe(45);
    state = logSets(state, 3, 'smith-bench', 45, 6, 7);
    expect(plan(state, 3, 'smith-bench').noRackWarning).toBeNull();
    state = logSets(state, 3, 'smith-bench', 50, 6, 7);
    expect(plan(state, 3, 'smith-bench').noRackWarning).toBe(
      `50 lb ${wording} plus the bar is over your 135 lb limit for lifting without safety bars.`,
    );
  });

  it('allows a set above the limit but warns about it', () => {
    const start = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      135,
    );
    const atLimit = plan(logSets(start, 3, 'smith-bench', 135, 6, 7), 3, 'smith-bench');
    expect(atLimit.noRackWarning).toBeNull();

    const over = plan(logSets(start, 3, 'smith-bench', 155, 6, 7), 3, 'smith-bench');
    expect(over.completedSets).toBe(4);
    expect(over.finalLb).toBe(155);
    expect(over.sets[0].noRackWarning).toBe(over.noRackWarning);
    expect(atLimit.sets[0].noRackWarning).toBeNull();
    expect(over.noRackWarning).toBe(
      '155 lb is over your 135 lb limit for lifting without safety bars.',
    );
  });

  it('shares progress between gyms, except that a light day never lowers office weights', () => {
    // Below the limit, progress at the apartment counts at the office, and the other way round
    let state = logSets(frontSquat(95), 1, 'back-squat', 95, 6, 7);
    expect(plan(state, 1, 'back-squat').nextBaseLb).toBe(100);
    expect(plan(state, 2, 'back-squat').planTopLb).toBe(100);
    state = logSets(state, 2, 'back-squat', 120, 6, 7);
    expect(plan(at(state, 3, 'Apartment'), 3, 'back-squat').planTopLb).toBe(125);

    // With no starting weight, the first logged weight carries over too
    state = logSets(frontSquat(null), 1, 'back-squat', 115, 6, 7);
    expect(plan(state, 2, 'back-squat').planTopLb).toBe(120);

    // Struggling on a light day only lowers the light days
    state = logSets(frontSquat(205), 1, 'back-squat', 135, 3, 10);
    expect(plan(state, 2, 'back-squat').planTopLb).toBe(205);
    expect(plan(at(state, 2, 'Apartment'), 2, 'back-squat').planTopLb).toBe(130);
    // ...and skipping an office day in between does not undo that
    expect(plan(at(state, 3, 'Apartment'), 3, 'back-squat').planTopLb).toBe(130);
  });

  it('keeps the plan of logged weeks at both gyms when the lift is later swapped everywhere', () => {
    let state = logSets(frontSquat(205), 1, 'back-squat', 135, 3, 10);
    // Week 2 is skipped, so week 3 starts from its own saved weights
    state = logSets(at(state, 3, 'Apartment'), 3, 'back-squat', 130, 5, 8);
    state = logSets(state, 5, 'back-squat', 205, 5, 8);
    const loads = (s: TrainingState) =>
      [1, 3, 5, 6].map((week) => plan(s, week, 'back-squat').planTopLb);
    expect(loads(state)).toEqual([135, 130, 205, 205]);

    state = swapIn(state, 'back-squat', 'back-squat', 275, { scope: 'all-unlogged' });
    expect(loads(state)).toEqual([135, 130, 205, 275]);
    const reloaded = validateAndNormalizeState(JSON.parse(JSON.stringify(state)))!;
    expect(loads(reloaded)).toEqual([135, 130, 205, 275]);
  });

  it('keeps the planned light weight through a one-day swap to something else', () => {
    let state = swapIn(
      createDefaultTrainingState(),
      'smith-bench',
      'barbell-floor-press-thu',
      200,
    );
    state = logSets(state, 1, 'smith-bench', 135, 4, 10);
    state = swapIn(state, 'smith-bench', 'flat-db-bench-apt', 50, {
      scope: 'session',
      week: 2,
      loadMode: 'Per hand',
    });
    expect(plan(state, 2, 'smith-bench')).toMatchObject({ planTopLb: 50, nextBaseLb: 130 });
    expect(plan(state, 3, 'smith-bench').planTopLb).toBe(130);
  });

  it('loads older or damaged saved data with 135 lb limits and keeps chosen ones', () => {
    const saved = withLimits(createDefaultTrainingState(), 115, 145);
    const reload = (value: unknown) =>
      validateAndNormalizeState(JSON.parse(JSON.stringify(value)))!.assumptions;

    expect(reload(saved)).toMatchObject({ noRackPressLimitLb: 115, noRackSquatLimitLb: 145 });

    const older = JSON.parse(JSON.stringify(saved));
    delete older.assumptions.noRackPressLimitLb;
    older.assumptions.noRackSquatLimitLb = null;
    expect(reload(older)).toMatchObject({ noRackPressLimitLb: 135, noRackSquatLimitLb: 135 });
  });
});
