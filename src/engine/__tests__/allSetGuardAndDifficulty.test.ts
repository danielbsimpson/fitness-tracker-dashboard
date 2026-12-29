import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, sessionKey, setLogKey } from '../calculations';
import { markVacationWeek, returnWeekId } from '../schedule';
import { setTargetOverride } from '../targetOverrides';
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

describe('all-set progression guard and repeated-difficulty review (#25)', () => {
  it('blocks Increase when an earlier planned set misses reps and explains the hold', () => {
    const state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 6, rpe: 8, rpeSource: 'confirmed' }, // plan 8 -> miss
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' }, // would otherwise earn 190
    ]);

    const w1 = plan(state, 1, 'bench-press');
    expect(w1.heldByEarlierSet).toBe(true);
    expect(w1.earlierSetIssues).toEqual(['Set 2: 6/8 reps']);
    expect(w1.action).toBe('Repeat');
    expect(w1.nextBaseLb).toBe(185);
    expect(w1.nextTargetFinalReps).toBe(5);
    expect(w1.decisionReason).toContain('Set 2');
    expect(w1.decisionReason).toContain('6/8');
  });

  it('blocks Increase on earlier confirmed RPE 10 but not estimated RPE 10', () => {
    const confirmedRpe10 = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 10, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w1Confirmed = plan(confirmedRpe10, 1, 'bench-press');
    expect(w1Confirmed.heldByEarlierSet).toBe(true);
    expect(w1Confirmed.earlierSetIssues).toEqual(['Set 2: RPE 10']);
    expect(w1Confirmed.action).toBe('Repeat');
    expect(w1Confirmed.nextBaseLb).toBe(185);
    expect(w1Confirmed.decisionReason).toContain('Set 2');
    expect(w1Confirmed.decisionReason).toContain('RPE 10');

    const estimatedRpe10 = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 10, rpeSource: 'estimated' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w1Est = plan(estimatedRpe10, 1, 'bench-press');
    expect(w1Est.heldByEarlierSet).toBe(false);
    expect(w1Est.earlierSetIssues).toEqual([]);
    expect(w1Est.action).toBe('Increase');
    expect(w1Est.nextBaseLb).toBe(190);
  });

  it('preserves final-set reductions, maintenance mode, and ignores added-set misses', () => {
    // Final-set miss still reduces even with an earlier miss
    const finalMiss = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 8, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 4, rpe: 9, rpeSource: 'confirmed' },
    ]);
    expect(plan(finalMiss, 1, 'bench-press').action).toBe('Reduce');

    // Maintenance mode preserved
    const maintBase = createDefaultTrainingState();
    maintBase.exerciseConfigs['bench-press'].topLoadLb = 225;
    const maint = logAllPlanned(maintBase, 1, 'bench-press', [
      { lb: 175, reps: 6, rpe: 7, rpeSource: 'confirmed' },
      { lb: 190, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 205, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 225, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(maint, 1, 'bench-press').action).toBe('Maintain');

    // Added-set miss never blocks Increase
    let addedMiss = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 1, rpe: 10, rpeSource: 'confirmed' },
    ]);
    addedMiss = {
      ...addedMiss,
      sessionLogs: {
        ...addedMiss.sessionLogs,
        [sessionKey(1, 'Tuesday')]: {
          actualMin: null,
          actualMode: '',
          avgHr: null,
          hardMin: null,
          status: '',
          notes: '',
          addedSets: { 'bench-press': 1 },
        },
      },
    };
    const w1Added = plan(addedMiss, 1, 'bench-press');
    expect(w1Added.heldByEarlierSet).toBe(false);
    expect(w1Added.action).toBe('Increase');
  });

  it('distinguishes isolated misses from repeated difficulty and spans light weeks without counting missed weeks', () => {
    let state = createDefaultTrainingState();
    // Single session with confirmed RPE 9 -> NO review flag
    state = logAllPlanned(state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 9, rpeSource: 'confirmed' },
    ]);
    expect(plan(state, 1, 'bench-press').repeatedDifficultyReview).toBeNull();
    expect(plan(state, 2, 'bench-press').repeatedDifficultyReview).toBeNull();

    // Skip W2, take vacation before W5 (so Deload W4 + Vacation + Return W4.5 sit between W3 and W5)
    state = markVacationWeek(state, 5);
    state = logAllPlanned(state, returnWeekId(5), 'bench-press', [
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
      { lb: 130, reps: 8, rpe: 5.5, rpeSource: 'confirmed' },
    ]);
    // Log W3 as clean -> no repeated difficulty
    const cleanW3 = logAllPlanned(state, 3, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    expect(plan(cleanW3, 3, 'bench-press').repeatedDifficultyReview).toBeNull();

    // Log W5 (after W4 Deload + vacation + return) with confirmed final RPE 9 -> consecutive with W1!
    const repeatDiff = logAllPlanned(state, 5, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 9, rpeSource: 'confirmed' },
    ]);
    const w5 = plan(repeatDiff, 5, 'bench-press');
    expect(w5.repeatedDifficultyReview).not.toBeNull();
    expect(w5.repeatedDifficultyReview!.sessions.map((s) => s.week)).toEqual([1, 5]);
    expect(w5.repeatedDifficultyReview!.alreadyReduced).toBe(false);
    expect(w5.repeatedDifficultyReview!.suggestedOverride).toEqual({
      loadLb: 175,
      reps: 5,
    });
    expect(w5.repeatedDifficultyReview!.targetWeek).toBe(6);
    expect(w5.repeatedDifficultyReview!.canApply).toBe(true);
    expect(w5.repeatedDifficultyReview!.isApplied).toBe(false);

    // W6 preview also carries the review flag before W6 is logged
    const w6 = plan(repeatDiff, 6, 'bench-press');
    expect(w6.repeatedDifficultyReview).not.toBeNull();
    expect(w6.repeatedDifficultyReview!.targetWeek).toBe(6);
    expect(w6.repeatedDifficultyReview!.canApply).toBe(true);

    // Accepting suggested override marks isApplied: true
    const applied = setTargetOverride(
      repeatDiff,
      6,
      'Tuesday',
      'bench-press',
      w5.repeatedDifficultyReview!.suggestedOverride!
    );
    expect(plan(applied, 5, 'bench-press').repeatedDifficultyReview?.isApplied).toBe(true);
    expect(plan(applied, 6, 'bench-press').planTopLb).toBe(175);
  });

  it('does not stack an extra reduction when an automatic reduction was already applied, and clears on a clean session', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 9, rpeSource: 'confirmed' },
    ]);
    // W2 misses final set -> automatic Reduce already fires (185 -> 175)
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 185, reps: 4, rpe: 9.5, rpeSource: 'confirmed' },
    ]);
    const w2 = plan(state, 2, 'bench-press');
    expect(w2.action).toBe('Reduce');
    expect(w2.repeatedDifficultyReview).not.toBeNull();
    expect(w2.repeatedDifficultyReview!.alreadyReduced).toBe(true);
    expect(w2.repeatedDifficultyReview!.suggestedOverride).toBeNull();
    expect(w2.repeatedDifficultyReview!.canApply).toBe(false);

    // W3 completes cleanly -> review flag clears automatically without altering W1/W2 logs
    const cleared = logAllPlanned(state, 3, 'bench-press', [
      { lb: 135, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 160, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 175, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const wb = computeWorkbook(cleared);
    const w3 = wb.exercisePlans.find((e) => e.week === 3 && e.exerciseId === 'bench-press')!;
    const w4 = wb.exercisePlans.find((e) => e.week === 4 && e.exerciseId === 'bench-press')!;
    const w5 = wb.exercisePlans.find((e) => e.week === 5 && e.exerciseId === 'bench-press')!;
    expect(w3.repeatedDifficultyReview).toBeNull();
    expect(w4.repeatedDifficultyReview).toBeNull();
    expect(w5.repeatedDifficultyReview).toBeNull();
    // Original W2 log untouched
    expect(cleared.setLogs[setLogKey(2, 'bench-press', 4)]?.actualReps).toBe(4);
  });

  it('offers a rep reduction for bodyweight repeated difficulty', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'reverse-crunch', [
      { lb: null, reps: 10, rpe: 8, rpeSource: 'confirmed' }, // miss 10/12
      { lb: null, reps: 12, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 2, 'reverse-crunch', [
      { lb: null, reps: 11, rpe: 8, rpeSource: 'confirmed' }, // miss 11/12
      { lb: null, reps: 12, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w2 = plan(state, 2, 'reverse-crunch');
    expect(w2.repeatedDifficultyReview).not.toBeNull();
    expect(w2.repeatedDifficultyReview!.alreadyReduced).toBe(false);
    expect(w2.repeatedDifficultyReview!.suggestedOverride).toEqual({
      loadLb: null,
      reps: 11,
    });
    expect(w2.repeatedDifficultyReview!.suggestedLabel).toBe('BW × 11');
  });
});
