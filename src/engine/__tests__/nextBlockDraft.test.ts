import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { createInitialBlock } from '../blocks';
import {
  computeMultiBlockWorkbook,
  computeWorkbook,
  setLogKey,
} from '../calculations';
import { confirmNextBlockDraft, generateNextBlockDraft } from '../nextBlockDraft';
import { markVacationWeek } from '../schedule';
import { validateAndNormalizeMultiBlockState } from '../storage';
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
      actualLb: isBw ? null : isFinal ? opts.finalLb : (sl.planLb ?? opts.finalLb),
      actualReps: isFinal ? opts.finalReps : (opts.earlierReps ?? sl.planReps ?? opts.finalReps),
      rpe: isFinal ? opts.finalRpe : (opts.earlierRpe ?? 7),
      rpeSource: opts.rpeSource ?? 'confirmed',
      notes: '',
    };
  }
  return { ...state, setLogs: nextSetLogs };
}

function makeStore(state: TrainingState): MultiBlockWorkbookState {
  return {
    version: 2,
    activeBlockId: 'block-1',
    blocks: [createInitialBlock(state, 1000)],
  };
}

describe('Reassess draft next-block generator and confirmation (#31)', () => {
  it('seeds dates (accounting for vacations), loads, reps, variations, limits, goals, flags, and focus suggestions', () => {
    let b1 = createDefaultTrainingState();
    b1.assumptions.week1Monday = '2027-01-04';
    b1.assumptions.benchGoalLb = 235;
    b1.assumptions.noRackPressLimitLb = 140;
    b1 = markVacationWeek(b1, 5); // adds 14 days to block end

    // Permanent variation change on seated-shoulder-press should carry forward
    b1 = applyExerciseSwap(b1, {
      slotId: 'incline-db-press',
      scope: 'remaining',
      week: 5,
      day: 'Tuesday',
      variationId: 'incline-barbell-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 155,
    });

    // One-day swap on bench W3 must NOT replace Barbell bench press in the next block
    b1 = applyExerciseSwap(b1, {
      slotId: 'bench-press',
      scope: 'session',
      week: 3,
      day: 'Tuesday',
      variationId: 'barbell-floor-press',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 140,
    });

    // Bench progresses cleanly: W11 195x6@7.5 -> earns 200 lb
    b1 = logAllPlannedSets(b1, 11, 'bench-press', {
      finalLb: 195,
      finalReps: 6,
      finalRpe: 7.5,
    });

    // Deadlift repeated difficulty ALREADY auto-reduced (missed reps in W10 & W11) -> must NOT double-reduce
    b1 = logAllPlannedSets(b1, 10, 'deadlift', {
      finalLb: 260,
      finalReps: 4,
      finalRpe: 9.5,
    });
    b1 = logAllPlannedSets(b1, 11, 'deadlift', {
      finalLb: 260,
      finalReps: 4,
      finalRpe: 9.5,
    });

    // Seated shoulder press 3-session plateau (W9, W10, W11)
    for (const w of [9, 10, 11]) {
      b1 = logAllPlannedSets(b1, w, 'seated-shoulder-press', {
        finalLb: 50,
        finalReps: 6,
        finalRpe: 8.5,
      });
    }

    const store = makeStore(b1);
    const beforeSnapshot = JSON.stringify(store);

    const draft = generateNextBlockDraft(store, 'block-1');

    // Pure generation must never mutate store
    expect(JSON.stringify(store)).toBe(beforeSnapshot);
    expect(draft.blockNumber).toBe(2);
    expect(draft.draftBlockId).toBe('block-2');
    expect(draft.draftBlockId).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
    expect(draft.name).toBe('Block 2');
    // 12 weeks after 2027-01-04 = 2027-03-29; + 14 days for vacation = 2027-04-12
    expect(draft.week1Monday).toBe('2027-04-12');
    expect(draft.benchGoalLb).toBe(235);
    expect(draft.noRackPressLimitLb).toBe(140);
    expect(draft.alreadyGeneratedBlockId).toBeNull();

    const benchSeed = draft.exercises.find((e) => e.exerciseId === 'bench-press')!;
    expect(benchSeed.activeVariationId).toBe('bench-press');
    expect(benchSeed.startingTopLoadLb).toBe(200);
    expect(benchSeed.startingFinalReps).toBe(5);

    const inclineSeed = draft.exercises.find((e) => e.exerciseId === 'incline-db-press')!;
    expect(inclineSeed.activeVariationId).toBe('incline-barbell-press');
    expect(inclineSeed.loadMode).toBe('Total');
    expect(inclineSeed.startingTopLoadLb).toBe(155);

    const deadliftSeed = draft.exercises.find((e) => e.exerciseId === 'deadlift')!;
    expect(deadliftSeed.hasUnresolvedDifficulty).toBe(true);
    expect(deadliftSeed.alreadyReduced).toBe(true);
    // Single 5% auto-reduction from 260 (247 -> 245 lb), NOT double-reduced again
    expect(deadliftSeed.startingTopLoadLb).toBe(245);
    expect(deadliftSeed.adjustmentNote).toBeTruthy();

    const pressSeed = draft.exercises.find((e) => e.exerciseId === 'seated-shoulder-press')!;
    expect(pressSeed.hasUnresolvedPlateau).toBe(true);
    expect(pressSeed.adjustmentNote).toBeTruthy();

    expect(draft.focusSuggestions.length).toBeGreaterThan(0);
    expect(draft.focusSuggestions.some((s) => s.toLowerCase().includes('deadlift') || s.toLowerCase().includes('difficulty'))).toBe(true);
  });

  it('applies user edits on confirm, keeps cancellation untouched, and prevents duplicates on retry', () => {
    const b1 = createDefaultTrainingState();
    const store = makeStore(b1);
    const originalSnapshot = JSON.stringify(store);

    const draft = generateNextBlockDraft(store, 'block-1');
    // Canceling (never confirming) leaves store untouched
    expect(JSON.stringify(store)).toBe(originalSnapshot);

    const edited = {
      ...draft,
      name: 'Spring Hybrid Block 2',
      week1Monday: '2027-04-05',
      activeMacroPhase: 2 as const,
      benchGoalLb: 245,
      noRackPressLimitLb: 135,
      focusSuggestions: ['Prioritize Zone 2 aerobic base', 'Keep deadlift RPE crisp'],
      exercises: draft.exercises.map((e) =>
        e.exerciseId === 'bench-press'
          ? { ...e, startingTopLoadLb: 205, startingFinalReps: 6 }
          : e.exerciseId === 'reverse-crunch'
            ? { ...e, startingFinalReps: 14 }
            : e
      ),
    };

    const firstConfirm = confirmNextBlockDraft(store, edited, 5000);
    expect(firstConfirm.alreadyExisted).toBe(false);
    expect(firstConfirm.nextStore.blocks).toHaveLength(2);
    expect(firstConfirm.nextStore.activeBlockId).toBe('block-2');
    expect(firstConfirm.createdBlock.name).toBe('Spring Hybrid Block 2');
    expect(firstConfirm.createdBlock.state.assumptions.week1Monday).toBe('2027-04-05');
    expect(firstConfirm.createdBlock.state.assumptions.activeMacroPhase).toBe(2);
    expect(firstConfirm.createdBlock.state.assumptions.benchGoalLb).toBe(245);
    expect(firstConfirm.createdBlock.state.assumptions.noRackPressLimitLb).toBe(135);
    expect(firstConfirm.createdBlock.state.sessionLogs['w1-Monday']?.notes).toContain(
      'Prioritize Zone 2 aerobic base'
    );

    // Must validate cleanly through multi-block storage normalizer
    expect(validateAndNormalizeMultiBlockState(firstConfirm.nextStore)).not.toBeNull();

    // Idempotent retry / duplicate confirmation must NOT create a third block
    const secondConfirm = confirmNextBlockDraft(firstConfirm.nextStore, edited, 6000);
    expect(secondConfirm.alreadyExisted).toBe(true);
    expect(secondConfirm.nextStore.blocks).toHaveLength(2);
    expect(secondConfirm.nextStore.activeBlockId).toBe('block-2');
    expect(secondConfirm.createdBlock.id).toBe('block-2');

    // Original block 1 remains completely untouched
    expect(JSON.stringify(firstConfirm.nextStore.blocks[0])).toBe(
      JSON.stringify(store.blocks[0])
    );
  });

  it('preserves prior block history and compares Block 2 Week 1 against Block 1 last comparable workout', () => {
    let b1 = createDefaultTrainingState();
    b1.assumptions.week1Monday = '2027-01-04';
    b1 = logAllPlannedSets(b1, 11, 'bench-press', {
      finalLb: 195,
      finalReps: 6,
      finalRpe: 8,
    });
    const store = makeStore(b1);
    const b1Before = computeMultiBlockWorkbook(store, 'block-1');

    const draft = generateNextBlockDraft(store, 'block-1');
    const edited = {
      ...draft,
      exercises: draft.exercises.map((e) =>
        e.exerciseId === 'reverse-crunch' ? { ...e, startingFinalReps: 15 } : e
      ),
    };
    const { nextStore } = confirmNextBlockDraft(store, edited, 9000);

    // Block 1 history unchanged
    const b1After = computeMultiBlockWorkbook(nextStore, 'block-1');
    expect(b1After.dashboard.strengthMilestones).toEqual(b1Before.dashboard.strengthMilestones);
    expect(b1After.reassess.consistency).toEqual(b1Before.reassess.consistency);

    // Block 2 Week 1 compares against Block 1 Week 11
    const b2 = computeMultiBlockWorkbook(nextStore, 'block-2');
    const b2BenchW1 = b2.exercisePlans.find(
      (ep) => ep.week === 1 && ep.exerciseId === 'bench-press'
    )!;
    expect(b2BenchW1.planTopLb).toBe(200);
    expect(b2BenchW1.previousComparable?.blockId).toBe('block-1');
    expect(b2BenchW1.previousComparable?.blockName).toBe('Block 1');
    expect(b2BenchW1.previousComparable?.week).toBe(11);
    expect(b2BenchW1.previousComparable?.finalLb).toBe(195);

    // Custom carried baseline rep target applies cleanly without showing as manual override
    const b2CrunchW1 = b2.exercisePlans.find(
      (ep) => ep.week === 1 && ep.exerciseId === 'reverse-crunch'
    )!;
    expect(b2CrunchW1.targetFinalReps).toBe(15);
    expect(b2CrunchW1.isTargetOverridden).toBe(false);
  });

  it('assigns maxBlockNumber + 1 when drafting from an older block after Block 2 already exists', () => {
    const store = makeStore(createDefaultTrainingState());
    const d2 = generateNextBlockDraft(store, 'block-1');
    const { nextStore } = confirmNextBlockDraft(store, d2, 2000);
    expect(nextStore.blocks.map((b) => b.id)).toEqual(['block-1', 'block-2']);

    const d3FromBlock1 = generateNextBlockDraft(nextStore, 'block-1');
    expect(d3FromBlock1.blockNumber).toBe(3);
    expect(d3FromBlock1.draftBlockId).toBe('block-3');
    expect(d3FromBlock1.alreadyGeneratedBlockId).toBeNull();
  });

  it('carries forward longTermVo2Target edits and suggests advancing phase when VO2 target is reached', () => {
    const b1 = createDefaultTrainingState();
    b1.assumptions.activeMacroPhase = 1;
    b1.assumptions.baselineVo2Max = 42;
    b1.assumptions.longTermVo2Target = 52;
    // Phase 1 target from 42 -> 52 is 45.0
    b1.garminDaily[50] = {
      rhr: 55,
      hrv: 50,
      vo2: 45.5,
      sleepH: 7.5,
      bodyWtLb: null,
      fatigue: 2,
      notes: '',
    };
    const store = makeStore(b1);
    const draft = generateNextBlockDraft(store, 'block-1');
    expect(draft.activeMacroPhase).toBe(2);
    expect(draft.longTermVo2Target).toBe(52);

    const edited = { ...draft, longTermVo2Target: 55 };
    const { createdBlock } = confirmNextBlockDraft(store, edited, 4000);
    expect(createdBlock.state.assumptions.longTermVo2Target).toBe(55);
  });
});
