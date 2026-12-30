import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import {
  computeMultiBlockWorkbook,
  computeWorkbook,
  sessionKey,
  setLogKey,
} from '../calculations';
import { markBreakDay, markVacationWeek } from '../schedule';
import { applyExerciseSwap } from '../swaps';
import type { MultiBlockWorkbookState, TrainingState } from '../types';

function logAllPlannedSets(
  state: TrainingState,
  week: number,
  exerciseId: string,
  opts: {
    finalLb: number | null;
    finalReps: number;
    finalRpe: number;
    rpeSource?: 'confirmed' | 'estimated';
    earlierLb?: number | null;
    earlierReps?: number;
    earlierRpe?: number;
  }
): TrainingState {
  const computed = computeWorkbook(state);
  const ep = computed.exercisePlans.find(
    (item) => item.week === week && item.exerciseId === exerciseId
  );
  if (!ep) throw new Error(`Missing exercise plan w${week}-${exerciseId}`);

  const nextSetLogs = { ...state.setLogs };
  const planned = ep.sets.slice(0, ep.planSets);
  for (let i = 0; i < planned.length; i++) {
    const sl = planned[i];
    const isFinal = i === planned.length - 1;
    const isBw = ep.loadMode === 'Bodyweight';
    nextSetLogs[setLogKey(week, exerciseId, sl.setNumber)] = {
      actualLb: isBw
        ? null
        : isFinal
          ? opts.finalLb
          : (opts.earlierLb ?? sl.planLb ?? opts.finalLb),
      actualReps: isFinal
        ? opts.finalReps
        : (opts.earlierReps ?? sl.planReps ?? opts.finalReps),
      rpe: isFinal ? opts.finalRpe : (opts.earlierRpe ?? 7),
      rpeSource: opts.rpeSource ?? 'confirmed',
      notes: '',
    };
  }
  return { ...state, setLogs: nextSetLogs };
}

describe('Reassess block review and goal trend forecast (#30)', () => {
  it('reports missing measurements as null (unavailable), never zero', () => {
    const state = createDefaultTrainingState();
    const { reassess } = computeWorkbook(state);

    expect(reassess.exerciseComparisons).toEqual([]);
    expect(reassess.flaggedExercises).toEqual([]);

    for (const lift of reassess.big3Progression) {
      expect(lift.loggedCount).toBe(0);
      expect(lift.firstE1rmLb).toBeNull();
      expect(lift.latestE1rmLb).toBeNull();
      expect(lift.bestE1rmLb).toBeNull();
      expect(lift.e1rmDeltaLb).toBeNull();
      expect(lift.pctOfGoal).toBeNull();
    }

    expect(reassess.treadmill.completedMatchedCount).toBe(0);
    expect(reassess.treadmill.first).toBeNull();
    expect(reassess.treadmill.latest).toBeNull();
    expect(reassess.treadmill.hrDeltaBpm).toBeNull();

    expect(reassess.cardio.completedMin).toBeNull();
    expect(reassess.cardio.completionPct).toBeNull();
    expect(reassess.cardio.plannedMin).toBeGreaterThan(0);

    for (const m of reassess.roadmap.recoveryMilestones) {
      expect(m.latest).toBeNull();
      expect(m.change).toBeNull();
    }

    for (const f of reassess.goalForecasts) {
      expect(f.status).toBe('insufficient-history');
      expect(f.statusLabel).toBe('Insufficient history');
      expect(f.qualifyingCount).toBe(0);
      expect(f.estimatedSessions).toBeNull();
    }
  });

  it('excludes vacation weeks and break days from consistency denominator while counting dropped workouts as missed', () => {
    let state = createDefaultTrainingState();
    const baselineScheduled = computeWorkbook(state).reassess.consistency.scheduledWorkouts;

    // Vacation adds 1 vacation week (excluded) + 1 return warm-up week (5 workouts)
    state = markVacationWeek(state, 5);
    const afterVacation = computeWorkbook(state).reassess.consistency;
    expect(afterVacation.vacationWeeksExcluded).toBe(1);
    // Vacation itself has 0 workouts; return week adds 5 real scheduled workouts
    expect(afterVacation.scheduledWorkouts).toBe(baselineScheduled + 5);

    // 2 break days in week 2 push Thu/Fri into Sat/Sun — 0 dropped, rest days excluded
    state = markBreakDay(state, 2, 'Monday');
    state = markBreakDay(state, 2, 'Tuesday');
    const after2Breaks = computeWorkbook(state).reassess.consistency;
    expect(after2Breaks.breakDaysExcluded).toBe(2);
    expect(after2Breaks.droppedWorkouts).toBe(0);
    expect(after2Breaks.scheduledWorkouts).toBe(baselineScheduled + 5);

    // 3rd break day in week 2 drops Friday past Sunday — still inside scheduled denominator as missed
    state = markBreakDay(state, 2, 'Wednesday');
    state.sessionLogs[sessionKey(2, 'Monday')] = {
      actualMin: 30,
      actualMode: 'Bike',
      avgHr: 145,
      hardMin: null,
      status: 'Done',
      notes: '',
    };
    const afterDrop = computeWorkbook(state).reassess.consistency;
    expect(afterDrop.breakDaysExcluded).toBe(3);
    expect(afterDrop.droppedWorkouts).toBe(1);
    expect(afterDrop.completedWorkouts).toBe(1);
    expect(afterDrop.scheduledWorkouts).toBe(baselineScheduled + 5);
    expect(afterDrop.completionPct).toBeCloseTo(1 / (baselineScheduled + 5), 6);
  });

  it('compares first vs latest comparable lifts, Big 3 e1RM, matched treadmill tests, cardio, and unresolved flags only', () => {
    let state = createDefaultTrainingState();
    state.assumptions.benchGoalLb = 225;

    // Warm-up week should NOT appear as first comparable
    state = logAllPlannedSets(state, 0, 'bench-press', {
      finalLb: 155,
      finalReps: 8,
      finalRpe: 6,
    });

    // Bench: W1 = 185x5@8, W2 = 195x6@7.5 (regular comparable)
    state = logAllPlannedSets(state, 1, 'bench-press', {
      finalLb: 185,
      finalReps: 5,
      finalRpe: 8,
    });
    state = logAllPlannedSets(state, 2, 'bench-press', {
      finalLb: 195,
      finalReps: 6,
      finalRpe: 7.5,
    });

    // One-day Floor Press swap on W3 should NOT pollute Bench e1RM or comparable comparison
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'session',
      week: 3,
      day: 'Tuesday',
      variationId: 'barbell-floor-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 150,
    });
    state = logAllPlannedSets(state, 3, 'bench-press', {
      finalLb: 150,
      finalReps: 8,
      finalRpe: 7,
    });

    // Squat: repeated difficulty in W1 & W2 -> resolved cleanly in W3 -> must NOT be flagged
    state = logAllPlannedSets(state, 1, 'back-squat', {
      finalLb: 225,
      finalReps: 4,
      finalRpe: 9.5,
    });
    state = logAllPlannedSets(state, 2, 'back-squat', {
      finalLb: 225,
      finalReps: 4,
      finalRpe: 9.5,
    });
    state = logAllPlannedSets(state, 3, 'back-squat', {
      finalLb: 225,
      finalReps: 6,
      finalRpe: 7.5,
    });

    // Deadlift: repeated difficulty in W1 & W2 (still unresolved) -> MUST be flagged
    state = logAllPlannedSets(state, 1, 'deadlift', {
      finalLb: 245,
      finalReps: 4,
      finalRpe: 9.5,
    });
    state = logAllPlannedSets(state, 2, 'deadlift', {
      finalLb: 245,
      finalReps: 4,
      finalRpe: 9.5,
    });

    // Seated shoulder press: 3-session plateau in W1, W2, W3 -> MUST be flagged
    for (const w of [1, 2, 3]) {
      state = logAllPlannedSets(state, w, 'seated-shoulder-press', {
        finalLb: 55,
        finalReps: 6,
        finalRpe: 8.5,
      });
    }

    // Treadmill tests: W1 matched 140, W4 unmatched 160 (ignored), W6 matched 132
    state.treadmillTests[1] = {
      actualDate: '2027-01-07',
      final5mHr: 140,
      rpe: 5,
      actualSpeed: state.assumptions.treadmillSpeedMph,
      actualIncline: state.assumptions.treadmillInclinePct,
      actualMin: state.assumptions.treadmillTestMinutes,
      notes: '',
    };
    state.treadmillTests[4] = {
      actualDate: '2027-01-28',
      final5mHr: 160,
      rpe: 7,
      actualSpeed: state.assumptions.treadmillSpeedMph + 0.5,
      actualIncline: state.assumptions.treadmillInclinePct,
      actualMin: state.assumptions.treadmillTestMinutes,
      notes: '',
    };
    state.treadmillTests[6] = {
      actualDate: '2027-02-11',
      final5mHr: 132,
      rpe: 4,
      actualSpeed: state.assumptions.treadmillSpeedMph,
      actualIncline: state.assumptions.treadmillInclinePct,
      actualMin: state.assumptions.treadmillTestMinutes,
      notes: '',
    };

    // Cardio minutes logged
    state.sessionLogs[sessionKey(1, 'Monday')] = {
      actualMin: 30,
      actualMode: 'Bike',
      avgHr: 142,
      hardMin: null,
      status: 'Done',
      notes: '',
    };
    state.sessionLogs[sessionKey(1, 'Tuesday')] = {
      actualMin: 25,
      actualMode: 'Treadmill',
      avgHr: 165,
      hardMin: 8,
      status: 'Done',
      notes: '',
    };

    const { reassess } = computeWorkbook(state);

    const benchCmp = reassess.exerciseComparisons.find((c) => c.exerciseId === 'bench-press');
    expect(benchCmp).toBeDefined();
    expect(benchCmp!.sessionCount).toBe(2);
    expect(benchCmp!.first.week).toBe(1);
    expect(benchCmp!.first.finalLb).toBe(185);
    expect(benchCmp!.latest.week).toBe(2);
    expect(benchCmp!.latest.finalLb).toBe(195);
    expect(benchCmp!.loadDeltaLb).toBe(10);
    expect(benchCmp!.repsDelta).toBe(1);
    expect(benchCmp!.rpeDelta).toBe(-0.5);

    const benchBig3 = reassess.big3Progression.find((b) => b.id === 'bench')!;
    // Includes W0, W1, W2 eligible barbell bench press e1RM; excludes W3 Floor Press one-day swap
    expect(benchBig3.loggedCount).toBe(3);
    expect(benchBig3.firstWeekLabel).toBe('W0');
    expect(benchBig3.firstE1rmLb).toBeCloseTo(155 * (1 + 8 / 30), 1);
    expect(benchBig3.latestWeekLabel).toBe('W2');
    expect(benchBig3.latestE1rmLb).toBeCloseTo(195 * (1 + 6 / 30), 1);
    expect(benchBig3.bestE1rmLb).toBeCloseTo(195 * (1 + 6 / 30), 1);

    expect(reassess.treadmill.completedMatchedCount).toBe(2);
    expect(reassess.treadmill.unmatchedCount).toBe(1);
    expect(reassess.treadmill.first?.final5mHr).toBe(140);
    expect(reassess.treadmill.latest?.final5mHr).toBe(132);
    expect(reassess.treadmill.hrDeltaBpm).toBe(-8);

    expect(reassess.cardio.completedMin).toBe(55);
    expect(reassess.cardio.loggedSessionsCount).toBe(2);
    expect(reassess.cardio.completionPct).toBeCloseTo(55 / reassess.cardio.plannedMin, 6);

    const flaggedIds = reassess.flaggedExercises.map((f) => `${f.exerciseId}:${f.kind}`);
    expect(flaggedIds).toContain('deadlift:repeated-difficulty');
    expect(flaggedIds).toContain('seated-shoulder-press:plateau');
    expect(flaggedIds).not.toContain('back-squat:repeated-difficulty');
    expect(flaggedIds).not.toContain('back-squat:plateau');
  });

  it('projects remaining sessions using rounded-up median of last 3 consecutive deltas across 4 qualifying workouts', () => {
    let state = createDefaultTrainingState();
    state.assumptions.benchGoalLb = 222;
    // W1=185, W2=190, W3=195, W5=200 (skip Deload W4) -> deltas [5, 5, 5], median 5, rem 22 -> ceil(22/5)=5
    state = logAllPlannedSets(state, 1, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 2, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 3, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 4, 'bench-press', { finalLb: 165, finalReps: 5, finalRpe: 6 }); // Deload excluded
    state = logAllPlannedSets(state, 5, 'bench-press', { finalLb: 200, finalReps: 6, finalRpe: 8 });

    const { reassess } = computeWorkbook(state);
    const bench = reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(bench.status).toBe('projected');
    expect(bench.sourceSessions).toHaveLength(4);
    expect(bench.sourceSessions.map((s) => s.finalLb)).toEqual([185, 190, 195, 200]);
    expect(bench.deltasLb).toEqual([5, 5, 5]);
    expect(bench.medianDeltaLb).toBe(5);
    expect(bench.remainingLb).toBe(22);
    expect(bench.estimatedSessions).toBe(5);
    expect(bench.statusLabel).toBe('~5 sessions');
    expect(bench.assumptions.length).toBeGreaterThan(0);

    // Uneven deltas [5, 0, 5] -> median 5 (not mean 3.33!)
    let uneven = createDefaultTrainingState();
    uneven.assumptions.benchGoalLb = 225;
    uneven = logAllPlannedSets(uneven, 1, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    uneven = logAllPlannedSets(uneven, 2, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    uneven = logAllPlannedSets(uneven, 3, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    uneven = logAllPlannedSets(uneven, 5, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    const unevenBench = computeWorkbook(uneven).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(unevenBench.deltasLb).toEqual([5, 0, 5]);
    expect(unevenBench.medianDeltaLb).toBe(5);
    expect(unevenBench.estimatedSessions).toBe(6);
  });

  it('suppresses projection for insufficient history, flat/negative trends, goal met, and unattainable no-rack variations', () => {
    // 1. Insufficient history (only 3 qualifying regular workouts + Deload)
    let insuff = createDefaultTrainingState();
    insuff = logAllPlannedSets(insuff, 1, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    insuff = logAllPlannedSets(insuff, 2, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    insuff = logAllPlannedSets(insuff, 3, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    insuff = logAllPlannedSets(insuff, 4, 'bench-press', { finalLb: 170, finalReps: 5, finalRpe: 6 });
    const insuffBench = computeWorkbook(insuff).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(insuffBench.status).toBe('insufficient-history');
    expect(insuffBench.statusLabel).toBe('Insufficient history');
    expect(insuffBench.qualifyingCount).toBe(3);
    expect(insuffBench.estimatedSessions).toBeNull();

    // 2. Flat trend: [185, 190, 190, 190] -> deltas [5, 0, 0], median 0
    let flat = createDefaultTrainingState();
    flat.assumptions.benchGoalLb = 225;
    flat = logAllPlannedSets(flat, 1, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    flat = logAllPlannedSets(flat, 2, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    flat = logAllPlannedSets(flat, 3, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    flat = logAllPlannedSets(flat, 5, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    const flatBench = computeWorkbook(flat).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(flatBench.status).toBe('no-projection');
    expect(flatBench.statusLabel).toBe('No current projection');
    expect(flatBench.medianDeltaLb).toBe(0);
    expect(flatBench.estimatedSessions).toBeNull();

    // 3. Negative trend: [200, 195, 195, 190] -> deltas [-5, 0, -5], median -5
    let neg = createDefaultTrainingState();
    neg.assumptions.benchGoalLb = 225;
    neg = logAllPlannedSets(neg, 1, 'bench-press', { finalLb: 200, finalReps: 6, finalRpe: 8 });
    neg = logAllPlannedSets(neg, 2, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    neg = logAllPlannedSets(neg, 3, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    neg = logAllPlannedSets(neg, 5, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    const negBench = computeWorkbook(neg).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(negBench.status).toBe('no-projection');
    expect(negBench.statusLabel).toBe('No current projection');
    expect(negBench.medianDeltaLb).toBe(-5);
    expect(negBench.estimatedSessions).toBeNull();

    // 4. Goal met (even with fewer than 4 workouts)
    let met = createDefaultTrainingState();
    met.assumptions.benchGoalLb = 225;
    met = logAllPlannedSets(met, 1, 'bench-press', { finalLb: 225, finalReps: 5, finalRpe: 8 });
    const metBench = computeWorkbook(met).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(metBench.status).toBe('goal-met');
    expect(metBench.statusLabel).toBe('Goal met');
    expect(metBench.estimatedSessions).toBeNull();

    // 5. Unattainable (switched permanently to Floor Press no-rack variation)
    let noRack = createDefaultTrainingState();
    noRack = applyExerciseSwap(noRack, {
      slotId: 'bench-press',
      scope: 'all-unlogged',
      variationId: 'barbell-floor-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 155,
    });
    const noRackBench = computeWorkbook(noRack).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(noRackBench.status).toBe('no-projection');
    expect(noRackBench.statusLabel).toBe('No current projection');
    expect(noRackBench.estimatedSessions).toBeNull();
  });

  it('uses cross-block qualifying comparable history when computing Block 2 forecasts', () => {
    let b1 = createDefaultTrainingState();
    b1.assumptions.benchGoalLb = 225;
    b1 = logAllPlannedSets(b1, 10, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    b1 = logAllPlannedSets(b1, 11, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });

    let b2 = createDefaultTrainingState();
    b2.assumptions.week1Monday = '2027-03-29';
    b2.assumptions.benchGoalLb = 225;
    b2 = logAllPlannedSets(b2, 1, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    b2 = logAllPlannedSets(b2, 2, 'bench-press', { finalLb: 200, finalReps: 6, finalRpe: 8 });

    const store: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-2',
      blocks: [
        { id: 'block-1', blockNumber: 1, name: 'Block 1', createdAt: 1, updatedAt: 1, state: b1 },
        { id: 'block-2', blockNumber: 2, name: 'Block 2', createdAt: 2, updatedAt: 2, state: b2 },
      ],
    };

    const bench = computeMultiBlockWorkbook(store, 'block-2').reassess.goalForecasts.find(
      (f) => f.id === 'bench'
    )!;
    expect(bench.status).toBe('projected');
    expect(bench.sourceSessions.map((s) => s.blockId)).toEqual([
      'block-1',
      'block-1',
      'block-2',
      'block-2',
    ]);
    expect(bench.deltasLb).toEqual([5, 5, 5]);
    expect(bench.medianDeltaLb).toBe(5);
    expect(bench.estimatedSessions).toBe(5);
  });

  it('does not mix a different variation track into Big 3 forecasts', () => {
    let state = createDefaultTrainingState();
    state.assumptions.benchGoalLb = 225;
    // Log 4 qualifying Barbell bench press sessions, then switch remaining weeks to a different variation
    state = logAllPlannedSets(state, 1, 'bench-press', { finalLb: 185, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 2, 'bench-press', { finalLb: 190, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 3, 'bench-press', { finalLb: 195, finalReps: 6, finalRpe: 8 });
    state = logAllPlannedSets(state, 5, 'bench-press', { finalLb: 200, finalReps: 6, finalRpe: 8 });
    state = applyExerciseSwap(state, {
      slotId: 'bench-press',
      scope: 'remaining',
      week: 6,
      day: 'Tuesday',
      variationId: 'paused-barbell-bench',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 165,
    });
    const bench = computeWorkbook(state).reassess.goalForecasts.find((f) => f.id === 'bench')!;
    expect(bench.status).toBe('insufficient-history');
    expect(bench.qualifyingCount).toBe(0);
    expect(bench.sourceSessions).toEqual([]);
  });
});
