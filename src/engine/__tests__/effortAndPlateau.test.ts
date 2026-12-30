import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeMultiBlockWorkbook, setLogKey } from '../calculations';
import { markVacationWeek, returnWeekId } from '../schedule';
import { setTargetOverride } from '../targetOverrides';
import type { MultiBlockWorkbookState, SetLogInput, TrainingState } from '../types';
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

describe('effort-efficiency progress and three-session plateau review (#28)', () => {
  it('recognizes lower confirmed RPE at equal load and >= reps, and ignores estimated RPE', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8.5, rpeSource: 'confirmed' },
    ]);
    // First session has no previous comparable
    expect(plan(state, 1, 'bench-press').effortEfficiencyProgress).toBeNull();

    // W2: same load 185, same reps 5, confirmed RPE drops 8.5 -> 7.5
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    const w2 = plan(state, 2, 'bench-press');
    expect(w2.effortEfficiencyProgress).toMatchObject({
      previousRpe: 8.5,
      currentRpe: 7.5,
      rpeDrop: 1,
      loadLb: 185,
      reps: 5,
    });
    expect(w2.effortEfficiencyProgress?.label).toContain('RPE');

    // W3: estimated RPE 6.5 MUST NOT trigger effort-efficiency progress
    const w3Est = logAllPlanned(state, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 6.5, rpeSource: 'estimated' },
    ]);
    expect(plan(w3Est, 3, 'bench-press').effortEfficiencyProgress).toBeNull();

    // Previous estimated RPE also blocks effort-efficiency progress
    const prevEst = logAllPlanned(
      logAllPlanned(createDefaultTrainingState(), 1, 'reverse-crunch', [
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
        { lb: null, reps: 12, rpe: 8.5, rpeSource: 'estimated' },
      ]),
      2,
      'reverse-crunch',
      [
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      ]
    );
    expect(plan(prevEst, 2, 'reverse-crunch').effortEfficiencyProgress).toBeNull();

    // Bodyweight confirmed RPE drop works cleanly
    const bwEff = logAllPlanned(
      logAllPlanned(createDefaultTrainingState(), 1, 'reverse-crunch', [
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
        { lb: null, reps: 12, rpe: 8, rpeSource: 'confirmed' },
      ]),
      2,
      'reverse-crunch',
      [
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
        { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      ]
    );
    expect(plan(bwEff, 2, 'reverse-crunch').effortEfficiencyProgress).toMatchObject({
      previousRpe: 8,
      currentRpe: 7,
      rpeDrop: 1,
      loadLb: null,
      reps: 12,
    });
  });

  it('triggers three-session plateau review across light weeks/vacations/blocks and clears when progress resumes', () => {
    // W1, W3 (W2 skipped), W4 Deload + Vacation + Return W4.5, W5 -> all 3 regular sessions 185 x 5 @ confirmed RPE 8
    let state = createDefaultTrainingState();
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 1, 'bench-press').plateauReview).toBeNull();

    state = logAllPlanned(state, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // Only 2 sessions -> no plateau yet
    expect(plan(state, 3, 'bench-press').plateauReview).toBeNull();

    state = markVacationWeek(state, 5);
    state = logAllPlanned(state, returnWeekId(5), 'bench-press', [
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 5, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    const w5 = plan(state, 5, 'bench-press');
    expect(w5.plateauReview).not.toBeNull();
    expect(w5.plateauReview!.sessions).toHaveLength(3);
    expect(w5.plateauReview!.sessions.map((s) => s.week)).toEqual([1, 3, 5]);
    expect(w5.plateauReview!.suggestedOverride).toEqual({ loadLb: 175, reps: 5 });
    expect(w5.plateauReview!.targetWeek).toBe(6);
    expect(w5.plateauReview!.canAdjust).toBe(true);
    expect(w5.plateauReview!.isApplied).toBe(false);
    // Does not silently alter W6
    expect(plan(state, 6, 'bench-press').planTopLb).toBe(185);
    expect(plan(state, 6, 'bench-press').plateauReview).not.toBeNull();

    // Accepting override marks isApplied: true
    const applied = setTargetOverride(
      state,
      6,
      'Tuesday',
      'bench-press',
      w5.plateauReview!.suggestedOverride!
    );
    expect(plan(applied, 5, 'bench-press').plateauReview?.isApplied).toBe(true);
    expect(plan(applied, 6, 'bench-press').planTopLb).toBe(175);

    // Resuming progress in W6 (185 x 5 @ confirmed RPE 7.5) clears plateauReview automatically
    const resumed = logAllPlanned(state, 6, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    expect(plan(resumed, 6, 'bench-press').effortEfficiencyProgress).not.toBeNull();
    expect(plan(resumed, 6, 'bench-press').plateauReview).toBeNull();
    expect(plan(resumed, 7, 'bench-press').plateauReview).toBeNull();

    // Cross-block plateau spans Block 1 (W10, W11) into Block 2 (W1)
    let b1 = createDefaultTrainingState();
    for (const wk of [10, 11]) {
      b1 = logAllPlanned(b1, wk, 'bench-press', [
        { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
        { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
      ]);
    }
    let b2 = createDefaultTrainingState();
    b2.assumptions.week1Monday = '2027-04-05';
    b2 = logAllPlanned(b2, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const store: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-2',
      blocks: [
        { id: 'block-1', blockNumber: 1, name: 'Block 1', createdAt: 1, updatedAt: 1, state: b1 },
        { id: 'block-2', blockNumber: 2, name: 'Block 2', createdAt: 2, updatedAt: 2, state: b2 },
      ],
    };
    const b2w1 = computeMultiBlockWorkbook(store, 'block-2').exercisePlans.find(
      (e) => e.week === 1 && e.exerciseId === 'bench-press'
    )!;
    expect(b2w1.plateauReview?.sessions.map((s) => `${s.blockId}:${s.week}`)).toEqual([
      'block-1:10',
      'block-1:11',
      'block-2:1',
    ]);
  });

  it('suppresses plateau review for maintenance, estimated RPE, repeated difficulty, and effort-efficiency progress', () => {
    // 1. Maintenance mode
    let maint = createDefaultTrainingState();
    maint.exerciseConfigs['bench-press'].topLoadLb = 225;
    for (const wk of [1, 2, 3]) {
      maint = logAllPlanned(maint, wk, 'bench-press', [
        { lb: 175, reps: 8, rpe: 6.5, rpeSource: 'confirmed' },
        { lb: 190, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 205, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
        { lb: 225, reps: 5, rpe: 8, rpeSource: 'confirmed' },
      ]);
    }
    expect(plan(maint, 3, 'bench-press').inMaintenanceMode).toBe(true);
    expect(plan(maint, 3, 'bench-press').plateauReview).toBeNull();

    // 2. Estimated RPE missing evidence
    let est = createDefaultTrainingState();
    est = logAllPlanned(est, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    est = logAllPlanned(est, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'estimated' },
    ]);
    est = logAllPlanned(est, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(est, 3, 'bench-press').plateauReview).toBeNull();

    // 3. Active repeated-difficulty prompt suppresses plateau review
    let diff = createDefaultTrainingState();
    for (const wk of [1, 2, 3]) {
      diff = logAllPlanned(diff, wk, 'bench-press', [
        { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
        { lb: 185, reps: 5, rpe: 9, rpeSource: 'confirmed' },
      ]);
    }
    expect(plan(diff, 3, 'bench-press').repeatedDifficultyReview).not.toBeNull();
    expect(plan(diff, 3, 'bench-press').plateauReview).toBeNull();

    // 4. Effort-efficiency progress between sessions suppresses plateau review
    let eff = createDefaultTrainingState();
    eff = logAllPlanned(eff, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8.5, rpeSource: 'confirmed' },
    ]);
    eff = logAllPlanned(eff, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    eff = logAllPlanned(eff, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 7.5, rpeSource: 'confirmed' },
    ]);
    expect(plan(eff, 3, 'bench-press').plateauReview).toBeNull();
  });
});
