import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { serializeWorkbookPayload, summarizeTrainingState } from '../../firebase/sync';
import { addSet, removeAddedSet } from '../addedSets';
import { computeWorkbook } from '../calculations';
import { parseImportedJson } from '../storage';
import { applyExerciseSwap, findLastLoggedTopLoadForVariation } from '../swaps';
import type { SetLogInput, TrainingState } from '../types';
import { plan } from './helpers';

function logSet(
  state: TrainingState,
  key: string,
  actualLb: number | null,
  actualReps: number,
  rpe: number | null,
): TrainingState {
  const entry: SetLogInput = { actualLb, actualReps, rpe, notes: '' };
  return { ...state, setLogs: { ...state.setLogs, [key]: entry } };
}

describe('adding a set to an exercise', () => {
  it('adds a set that can be logged, starting from the last planned set', () => {
    const before = plan(createDefaultTrainingState(), 3, 'bench-press');
    const state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    const ep = plan(state, 3, 'bench-press');

    expect(before.planSets).toBe(4);
    expect(ep.planSets).toBe(4);
    expect(ep.totalSets).toBe(5);
    expect(ep.sets).toHaveLength(5);
    expect(ep.sets[4]).toMatchObject({
      setNumber: 5,
      isAdded: true,
      planActive: true,
      planLb: before.sets[3].planLb,
      planReps: before.sets[3].planReps,
    });
    expect(ep.sets.slice(0, 4)).toEqual(before.sets);

    const logged = plan(logSet(state, ep.sets[4].key, 185, 5, 8), 3, 'bench-press');
    expect(logged.sets[4].isLogged).toBe(true);
    expect(logged.completedSets).toBe(1);
  });

  it('allows up to 8 sets in every kind of week', () => {
    // Bench: 3 planned sets on light weeks (2 in the warm-up), 4 otherwise
    for (const [week, planned] of [[0, 2], [1, 4], [4, 3], [6, 4], [12, 3]]) {
      let state = createDefaultTrainingState();
      expect(plan(state, week, 'bench-press').planSets).toBe(planned);
      for (let i = 0; i < 10; i++) state = addSet(state, week, 'bench-press');
      const ep = plan(state, week, 'bench-press');
      expect(ep.totalSets).toBe(8);
      expect(ep.sets.map((s) => s.setNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
      expect(ep.sets.every((s) => s.planActive)).toBe(true);
      expect(ep.sets.filter((s) => s.isAdded)).toHaveLength(8 - planned);
    }
  });

  it('starts from what is entered on the last planned set, logged or not', () => {
    const state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    for (const rpe of [8, null]) {
      const entered = logSet(state, 'w3-bench-press-s4', 195, 4, rpe);
      expect(plan(entered, 3, 'bench-press').sets[4]).toMatchObject({ planLb: 195, planReps: 4 });
    }
  });

  it('plans no weight on a bodyweight exercise, even after a swap that kept one', () => {
    const swapped = applyExerciseSwap(
      logSet(createDefaultTrainingState(), 'w3-bench-press-s4', 185, 5, 8),
      {
        slotId: 'bench-press',
        week: 3,
        day: 'Tuesday',
        scope: 'session',
        customName: 'Push-up',
        loadMode: 'Bodyweight',
        incrementLb: null,
      },
    );
    const ep = plan(addSet(swapped, 3, 'bench-press'), 3, 'bench-press');
    expect(ep.sets[4]).toMatchObject({ isAdded: true, planLb: null, planReps: 5 });
  });

  it('only changes the workout it was added to', () => {
    const before = createDefaultTrainingState();
    const after = addSet(before, 3, 'bench-press');
    const others = (s: TrainingState) =>
      computeWorkbook(s)
        .exercisePlans.filter((ep) => ep.key !== 'w3-bench-press')
        .map(({ setRangeLabel: _, sets, ...ep }) => ({
          ...ep,
          sets: sets.map(({ setIndexGlobal: __, ...set }) => set),
        }));
    expect(others(after)).toEqual(others(before));
  });
});

/** Bench in Week 1: the four planned sets, the last one at 185 lb. */
function benchWeek1(finalReps: number, finalRpe: number): TrainingState {
  let state = createDefaultTrainingState();
  state = logSet(state, 'w1-bench-press-s1', 145, 8, 6);
  state = logSet(state, 'w1-bench-press-s2', 155, 8, 7);
  state = logSet(state, 'w1-bench-press-s3', 170, 6, 7);
  return logSet(state, 'w1-bench-press-s4', 185, finalReps, finalRpe);
}

describe('added sets and the next weight', () => {
  it('leaves the advice alone when the added set is missed', () => {
    const planned = benchWeek1(6, 8);
    const missed = logSet(addSet(planned, 1, 'bench-press'), 'w1-bench-press-s5', 135, 1, 10);
    const ep = plan(missed, 1, 'bench-press');
    expect(ep.action).toBe('Increase');
    expect(ep.nextBaseLb).toBe(190);
    expect(ep).toMatchObject({ finalLb: 185, finalReps: 6, finalRpe: 8 });
    expect(plan(missed, 2, 'bench-press').baseTopLb).toBe(190);
  });

  it('gives the advice as soon as the planned sets are done', () => {
    const ep = plan(addSet(benchWeek1(6, 8), 1, 'bench-press'), 1, 'bench-press');
    expect(ep.completedSets).toBe(4);
    expect(ep.totalSets).toBe(5);
    expect(ep.action).toBe('Increase');
  });

  it('does not let an added set stand in for a planned one', () => {
    const state = addSet(benchWeek1(6, 8), 1, 'bench-press');
    const skippedOne = logSet(state, 'w1-bench-press-s5', 185, 6, 8);
    delete skippedOne.setLogs['w1-bench-press-s2'];
    const ep = plan(skippedOne, 1, 'bench-press');
    expect(ep.completedSets).toBe(4);
    expect(ep.action).toBe('Log all sets');
    expect(ep.nextBaseLb).toBe(185);
  });

  it('gives no advice when only an added set is logged', () => {
    const state = addSet(createDefaultTrainingState(), 1, 'bench-press');
    const ep = plan(logSet(state, 'w1-bench-press-s5', 225, 8, 7), 1, 'bench-press');
    expect(ep.action).toBe('');
    expect(ep.nextBaseLb).toBe(185);
  });
});

describe('added sets and the totals', () => {
  it('counts them in volume and in sets done and planned', () => {
    const base = computeWorkbook(benchWeek1(6, 8));
    const added = computeWorkbook(
      logSet(addSet(benchWeek1(6, 8), 1, 'bench-press'), 'w1-bench-press-s5', 100, 10, 8),
    );
    const week = (wb: typeof base) => wb.weeklyMetrics.find((w) => w.week === 1)!;
    expect(week(added).volumeLbReps! - week(base).volumeLbReps!).toBe(1000);
    expect(week(added).loggedSets - week(base).loggedSets).toBe(1);
    expect(week(added).plannedSets - week(base).plannedSets).toBe(1);
    expect(added.dashboard.adherence.setsDone).toBe(5);
    expect(added.dashboard.adherence.setsPlanned).toBe(base.dashboard.adherence.setsPlanned + 1);
  });

  it('counts a stronger added set as the best lift and estimated max', () => {
    // 200 lb x 6 is an estimated 240; the final planned set, 185 lb x 6, is 222
    const wb = computeWorkbook(
      logSet(addSet(benchWeek1(6, 8), 1, 'bench-press'), 'w1-bench-press-s5', 200, 6, 9),
    );
    const bench = wb.dashboard.strengthMilestones.find((m) => m.id === 'bench')!;
    expect(bench.bestLoggedE1rm).toBeCloseTo(240, 5);
    expect(bench.bestWorkingSetOverall).toMatchObject({ weightLb: 200, reps: 6 });
    expect(wb.weeklyMetrics.find((w) => w.week === 1)!.benchE1rm).toBeCloseTo(240, 5);
    const ep = wb.exercisePlans.find((e) => e.key === 'w1-bench-press')!;
    expect(ep.bestE1rmLb).toBeCloseTo(240, 5);
    expect(ep.finalE1rmLb).toBeCloseTo(222, 5);
  });

  it('keeps the planned set as the best when the added one is weaker', () => {
    const wb = computeWorkbook(
      logSet(addSet(benchWeek1(6, 8), 1, 'bench-press'), 'w1-bench-press-s5', 135, 5, 9),
    );
    expect(wb.dashboard.strengthMilestones.find((m) => m.id === 'bench')!.bestLoggedE1rm)
      .toBeCloseTo(222, 5);
  });
});

describe('removing an added set', () => {
  it('goes back to the plan', () => {
    const before = createDefaultTrainingState();
    const after = removeAddedSet(addSet(before, 3, 'bench-press'), 3, 'bench-press', 5);
    expect(plan(after, 3, 'bench-press')).toEqual(plan(before, 3, 'bench-press'));
    expect(summarizeTrainingState(after).sessions).toBe(0);
  });

  it('forgets its numbers, so the next added set starts empty', () => {
    let state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    state = logSet(state, 'w3-bench-press-s5', 185, 5, 8);
    state = addSet(removeAddedSet(state, 3, 'bench-press', 5), 3, 'bench-press');
    expect(plan(state, 3, 'bench-press').sets[4]).toMatchObject({
      actualLb: null,
      actualReps: null,
      rpe: null,
    });
  });

  it('keeps the added sets after it', () => {
    let state = createDefaultTrainingState();
    for (let i = 0; i < 3; i++) state = addSet(state, 3, 'bench-press');
    state = logSet(state, 'w3-bench-press-s5', 150, 5, 7);
    state = logSet(state, 'w3-bench-press-s7', 170, 7, 9);
    const ep = plan(removeAddedSet(state, 3, 'bench-press', 5), 3, 'bench-press');
    expect(ep.totalSets).toBe(6);
    expect(ep.sets.map((s) => s.actualLb)).toEqual([null, null, null, null, null, 170]);
  });

  it('never removes a planned set', () => {
    const state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    expect(removeAddedSet(state, 3, 'bench-press', 4)).toBe(state);
    expect(removeAddedSet(state, 3, 'bench-press', 6)).toBe(state);
  });
});

describe('added sets and swaps', () => {
  const swap = { slotId: 'bench-press', week: 3, day: 'Tuesday', loadMode: 'Total' } as const;

  it('keeps added sets, and clears their weights along with the others', () => {
    let state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    state = logSet(state, 'w3-bench-press-s5', 185, 5, 8);
    for (const scope of ['session', 'remaining'] as const) {
      const ep = plan(
        applyExerciseSwap(state, {
          ...swap,
          scope,
          customName: 'Close-grip bench',
          incrementLb: 5,
          topLoadLb: 135,
          clearEnteredSetLoads: true,
        }),
        3,
        'bench-press',
      );
      expect(ep.exerciseName).toBe('Close-grip bench');
      expect(ep.totalSets).toBe(5);
      expect(ep.sets[4]).toMatchObject({ planLb: 135, actualLb: null, actualReps: 5, rpe: 8 });
    }
  });

  it('treats a workout with only an added set logged as logged', () => {
    let state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    state = logSet(state, 'w3-bench-press-s5', 185, 5, 8);
    const after = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'all-unlogged',
      customName: 'Close-grip bench',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 135,
    });
    expect(plan(after, 3, 'bench-press').exerciseName).toBe('Barbell bench press');
    expect(plan(after, 5, 'bench-press').exerciseName).toBe('Close-grip bench');
  });

  it('suggests a starting weight from the planned sets only', () => {
    const state = logSet(
      addSet(benchWeek1(6, 8), 1, 'bench-press'),
      'w1-bench-press-s5',
      225,
      1,
      10,
    );
    expect(
      findLastLoggedTopLoadForVariation(computeWorkbook(state), {
        name: 'Barbell bench press',
        loadMode: 'Total',
      }),
    ).toMatchObject({ topLoadLb: 185, week: 1 });
  });
});

describe('added sets under the apartment no-rack limit', () => {
  it('starts within the limit and warns when the entered weight is over it', () => {
    let state = applyExerciseSwap(createDefaultTrainingState(), {
      slotId: 'smith-bench',
      scope: 'all-unlogged',
      variationId: 'barbell-floor-press-thu',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 135,
    });
    const { planSets } = plan(state, 3, 'smith-bench');
    state = addSet(state, 3, 'smith-bench');
    state = logSet(state, `w3-smith-bench-s${planSets}`, 155, 8, 8);
    expect(plan(state, 3, 'smith-bench').sets[planSets]).toMatchObject({
      planLb: 135,
      noRackWarning: null,
    });
    state = logSet(state, `w3-smith-bench-s${planSets + 1}`, 145, 8, 8);
    expect(plan(state, 3, 'smith-bench').sets[planSets].noRackWarning).toContain('145 lb');
  });
});

describe('saving added sets', () => {
  const saved = logSet(
    addSet(createDefaultTrainingState(), 3, 'bench-press'),
    'w3-bench-press-s5',
    185,
    5,
    8,
  );

  it('survives a backup and cloud sync', () => {
    const fromBackup = parseImportedJson(JSON.stringify(saved));
    const fromCloud = parseImportedJson(JSON.stringify(serializeWorkbookPayload(saved).state));
    for (const state of [fromBackup, fromCloud]) {
      expect(plan(state, 3, 'bench-press')).toEqual(plan(saved, 3, 'bench-press'));
    }
  });

  it('counts a workout with an added set as data worth keeping', () => {
    const state = addSet(createDefaultTrainingState(), 3, 'bench-press');
    expect(summarizeTrainingState(state).sessions).toBe(1);
  });

  it('ignores counts that make no sense', () => {
    const raw = JSON.parse(JSON.stringify(saved));
    const session = raw.sessionLogs['w3-Tuesday'];
    for (const bad of [-2, 1.5, '3', null, 0]) {
      session.addedSets = { 'bench-press': bad };
      const state = parseImportedJson(JSON.stringify(raw));
      expect(plan(state, 3, 'bench-press').totalSets).toBe(4);
    }
    session.addedSets = { 'bench-press': 500 };
    expect(plan(parseImportedJson(JSON.stringify(raw)), 3, 'bench-press').totalSets).toBe(8);
  });
});
