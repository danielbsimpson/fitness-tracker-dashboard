import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import {
  computeWorkbook,
  findResumeTarget,
  sessionKey,
  setLogKey,
} from '../calculations';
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

describe('live set-by-set feedback, next-set guidance, and resume (#22)', () => {
  it('computes comparisonDelta vs previous comparable set and omits RPE delta when either RPE is estimated', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'estimated' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    // First session has no previous comparable -> comparisonDelta is null
    const w1 = plan(state, 1, 'bench-press');
    expect(w1.sets[0].comparisonDelta).toBeNull();

    // W2: set 1 improves load/reps/RPE (confirmed vs confirmed)
    //     set 2 matches load/reps, previous RPE was estimated -> omit RPE delta -> "Matched last"
    //     set 3 current RPE is estimated -> omit RPE delta, show +5 lb and +1 rep
    //     set 4 unlogged -> null
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 150, reps: 9, rpe: 6.5, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 8, rpeSource: 'confirmed' },
      { lb: 175, reps: 7, rpe: 6, rpeSource: 'estimated' },
    ]);

    const w2 = plan(state, 2, 'bench-press');
    expect(w2.sets[0].comparisonDelta).toEqual({
      loadDeltaLb: 5,
      repsDelta: 1,
      rpeDelta: -0.5,
      summary: '+5 lb · +1 rep · -0.5 RPE',
    });
    expect(w2.sets[1].comparisonDelta).toEqual({
      loadDeltaLb: 0,
      repsDelta: 0,
      rpeDelta: null,
      summary: 'Matched last',
    });
    expect(w2.sets[2].comparisonDelta).toEqual({
      loadDeltaLb: 5,
      repsDelta: 1,
      rpeDelta: null,
      summary: '+5 lb · +1 rep',
    });
    expect(w2.sets[3].comparisonDelta).toBeNull();

    // Bodyweight delta shows reps only
    state = logAllPlanned(state, 1, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 2, 'reverse-crunch', [
      { lb: null, reps: 14, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const rc2 = plan(state, 2, 'reverse-crunch');
    expect(rc2.sets[0].comparisonDelta).toEqual({
      loadDeltaLb: null,
      repsDelta: 2,
      rpeDelta: 0,
      summary: '+2 reps',
    });
  });

  it('tracks liveFeedback across unstarted, partial, completed, added-set, and edited/cleared states', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    // Unstarted W2
    const w2Start = plan(state, 2, 'bench-press');
    expect(w2Start.liveFeedback.isProvisional).toBe(false);
    expect(w2Start.liveFeedback.remainingPlannedSets).toBe(4);
    expect(w2Start.liveFeedback.nextSetNumber).toBe(1);
    expect(w2Start.liveFeedback.nextSetKey).toBe(setLogKey(2, 'bench-press', 1));
    expect(w2Start.liveFeedback.nextSetLabel).toContain('Set 1:');
    expect(w2Start.liveFeedback.latestDeltaLabel).toBeNull();

    // Partial (1/4 logged)
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 9, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const w2Partial = plan(state, 2, 'bench-press');
    expect(w2Partial.liveFeedback.isProvisional).toBe(true);
    expect(w2Partial.liveFeedback.remainingPlannedSets).toBe(3);
    expect(w2Partial.liveFeedback.nextSetNumber).toBe(2);
    expect(w2Partial.liveFeedback.latestDeltaLabel).toBe('+1 rep');

    // Completed (4/4 logged) + added set doesn't re-open provisional state
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 9, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = {
      ...state,
      sessionLogs: {
        ...state.sessionLogs,
        [sessionKey(2, 'Tuesday')]: {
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
    const w2Done = plan(state, 2, 'bench-press');
    expect(w2Done.liveFeedback.isProvisional).toBe(false);
    expect(w2Done.liveFeedback.remainingPlannedSets).toBe(0);
    expect(w2Done.liveFeedback.nextSetNumber).toBeNull();
    expect(w2Done.liveFeedback.nextSetKey).toBeNull();
    expect(w2Done.liveFeedback.latestDeltaLabel).toBe('+1 rep');

    // Clearing set 2 immediately updates remaining work, next set, and provisional flag
    const cleared = {
      ...state,
      setLogs: { ...state.setLogs },
    };
    delete cleared.setLogs[setLogKey(2, 'bench-press', 2)];
    const w2AfterClear = plan(cleared, 2, 'bench-press');
    expect(w2AfterClear.liveFeedback.isProvisional).toBe(true);
    expect(w2AfterClear.liveFeedback.remainingPlannedSets).toBe(1);
    expect(w2AfterClear.liveFeedback.nextSetNumber).toBe(2);
    expect(w2AfterClear.sets[1].comparisonDelta).toBeNull();
  });

  it('finds resume target for partial current session and earlier in-progress session across days', () => {
    // Fresh state -> null
    const fresh = createDefaultTrainingState();
    expect(findResumeTarget(computeWorkbook(fresh), 1, 'Tuesday')).toBeNull();

    // Partial current session -> jumps to first unfinished planned set on current session
    const partialCurrent = logAllPlanned(fresh, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const currentResume = findResumeTarget(computeWorkbook(partialCurrent), 1, 'Tuesday');
    expect(currentResume).toMatchObject({
      week: 1,
      day: 'Tuesday',
      exerciseId: 'bench-press',
      setNumber: 2,
      setKey: setLogKey(1, 'bench-press', 2),
      isCurrentSession: true,
    });

    // Viewing another day -> finds the unfinished Tuesday session
    const otherDayResume = findResumeTarget(computeWorkbook(partialCurrent), 1, 'Wednesday');
    expect(otherDayResume).toMatchObject({
      week: 1,
      day: 'Tuesday',
      exerciseId: 'bench-press',
      setNumber: 2,
      isCurrentSession: false,
    });

    // Skipped or Done session is ignored for resume
    const skipped: TrainingState = {
      ...partialCurrent,
      sessionLogs: {
        ...partialCurrent.sessionLogs,
        [sessionKey(1, 'Tuesday')]: {
          actualMin: null,
          actualMode: '',
          avgHr: null,
          hardMin: null,
          status: 'Skipped',
          notes: '',
        },
      },
    };
    expect(findResumeTarget(computeWorkbook(skipped), 1, 'Wednesday')).toBeNull();
  });
});
