import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook, sessionKey, setLogKey } from '../calculations';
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

describe('personal records and Mark Done session recap (#24)', () => {
  it('establishes baselines on first logged session with zero PRs and ignores ties', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    const w1 = plan(state, 1, 'bench-press');
    expect(w1.records).toEqual([]);

    // Exact tie on W2 emits zero PRs
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const w2Tie = plan(state, 2, 'bench-press');
    expect(w2Tie.records).toEqual([]);
  });

  it('emits weight, reps, volume, and e1rm PRs for strictly better lifts and deduplicates reps PR to heaviest load', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    // W2 beats reps at BOTH 145 lb and 155 lb, beats weight (190), volume, and e1RM
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 10, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 9, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 190, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    const w2 = plan(state, 2, 'bench-press');
    const kinds = w2.records.map((r) => r.kind).sort();
    expect(kinds).toEqual(['e1rm', 'reps', 'volume', 'weight']);

    // Deduplicated to heaviest load among rep PRs (155 lb beats 145 lb)
    const repsPr = w2.records.find((r) => r.kind === 'reps')!;
    expect(repsPr.loadLb).toBe(155);
    expect(repsPr.reps).toBe(9);
    expect(repsPr.previousValue).toBe(8);

    // Non-Big-3 bodyweight exercise emits only reps PR (never weight/volume/e1rm)
    state = logAllPlanned(state, 1, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 2, 'reverse-crunch', [
      { lb: null, reps: 14, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const rc2 = plan(state, 2, 'reverse-crunch');
    expect(rc2.records.map((r) => r.kind)).toEqual(['reps']);
    expect(rc2.records[0].value).toBe(14);
  });

  it('excludes zero-rep failures and invalid entries from PRs, and allows added sets to earn PRs without altering progression', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);

    // Add set 5 at heavier weight 200 × 3 (e1RM 220 > 215.83) while planned sets just repeat 185 × 5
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
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
      { lb: 200, reps: 3, rpe: 9, rpeSource: 'confirmed' },
    ]);

    const w2 = plan(state, 2, 'bench-press');
    // Progression still reads planned set 4 only (Repeat 185)
    expect(w2.action).toBe('Repeat');
    expect(w2.nextBaseLb).toBe(185);
    // Added set still earns weight, volume, and e1rm PRs
    expect(w2.records.map((r) => r.kind).sort()).toEqual(['e1rm', 'volume', 'weight']);
    const wtPr = w2.records.find((r) => r.kind === 'weight')!;
    expect(wtPr.value).toBe(200);
    expect(wtPr.isAddedSet).toBe(true);

    // Zero-rep failure at 250 lb on W3 never earns a weight PR
    state = logAllPlanned(state, 3, 'bench-press', [
      { lb: 250, reps: 0, rpe: 10, rpeSource: 'confirmed' },
    ]);
    // Invalid negative weight on W3 never earns a PR
    state.setLogs[setLogKey(3, 'bench-press', 2)] = {
      actualLb: -10,
      actualReps: 50,
      rpe: 5,
      rpeSource: 'confirmed',
      notes: '',
    };
    expect(plan(state, 3, 'bench-press').records).toEqual([]);

    // Removing the added set on W2 recalculates PRs immediately
    const removed = {
      ...state,
      setLogs: { ...state.setLogs },
    };
    delete removed.setLogs[setLogKey(2, 'bench-press', 5)];
    expect(plan(removed, 2, 'bench-press').records).toEqual([]);
  });

  it('builds session.recap with totals, deduplicated records, improvements, incomplete work, and overridden next targets', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = setTargetOverride(state, 3, 'Tuesday', 'bench-press', {
      loadLb: 195,
      reps: 5,
    });

    const computed = computeWorkbook(state);
    const session = computed.sessions.find((s) => s.week === 2 && s.day === 'Tuesday')!;
    expect(session.recap).toBeDefined();
    expect(session.recap.completedSets).toBe(4);
    expect(session.recap.plannedSets).toBeGreaterThan(4);
    expect(session.recap.totalVolumeLbReps).toBe(145 * 8 + 155 * 8 + 170 * 6 + 185 * 6);
    expect(session.recap.records.length).toBeGreaterThan(0);
    // Deduplicated: no duplicate (exerciseId, kind) pairs
    const keys = session.recap.records.map((r) => `${r.exerciseId}:${r.kind}`);
    expect(new Set(keys).size).toBe(keys.length);
    // Improvements include bench press
    expect(session.recap.improvements.some((i) => i.exerciseId === 'bench-press')).toBe(true);
    // Incomplete exercises list the unlogged Tuesday lifts (never auto-filled)
    expect(session.recap.incompleteExercises.length).toBeGreaterThan(0);
    expect(session.recap.incompleteExercises.some((i) => i.exerciseId === 'bench-press')).toBe(
      false
    );
    // Next targets reflect the custom override on W3
    const benchNext = session.recap.nextTargets.find((t) => t.exerciseId === 'bench-press');
    expect(benchNext?.nextTargetLabel).toBe('195 lb × 5');
    expect(benchNext?.isTargetOverridden).toBe(true);
  });

  it('summarizes per-set deltas accurately for mixed/matching/regressing sessions and lists exact unlogged sets', () => {
    let state = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    state = logAllPlanned(state, 1, 'reverse-crunch', [
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
    ]);

    // W2 bench: S1 improves (+5 lb), S2 matches -> deltaSummary must be "S1: +5 lb" (not null/blank)
    //           S1 and S3 logged? Let's log S1, S2 on bench (S3, S4 unlogged)
    state = logAllPlanned(state, 2, 'bench-press', [
      { lb: 150, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
    ]);
    // W2 reverse-crunch (different day, Friday — wait, let's check both sessions separately)
    // W2 reverse-crunch regresses on S1 (-1 rep) and S2 matches -> in comparisons, NOT in improvements
    state = logAllPlanned(state, 2, 'reverse-crunch', [
      { lb: null, reps: 11, rpe: 7, rpeSource: 'confirmed' },
      { lb: null, reps: 12, rpe: 7, rpeSource: 'confirmed' },
    ]);

    const computed1 = computeWorkbook(state);
    const tuesday1 = computed1.sessions.find((s) => s.week === 2 && s.day === 'Tuesday')!;
    const benchComp1 = tuesday1.recap.comparisons.find((c) => c.exerciseId === 'bench-press');
    expect(benchComp1?.deltaSummary).toBe('S1: +5 lb');
    expect(benchComp1?.hasImprovement).toBe(true);
    expect(benchComp1?.hasRegression).toBe(false);
    expect(benchComp1?.unloggedSetNumbers).toEqual([3, 4]);

    const rcSession = computed1.sessions.find(
      (s) => s.week === 2 && s.recap.comparisons.some((c) => c.exerciseId === 'reverse-crunch')
    )!;
    const rcComp = rcSession.recap.comparisons.find((c) => c.exerciseId === 'reverse-crunch')!;
    expect(rcComp.deltaSummary).toBe('S1: -1 rep');
    expect(rcComp.hasImprovement).toBe(false);
    expect(rcComp.hasRegression).toBe(true);
    expect(rcSession.recap.improvements.some((c) => c.exerciseId === 'reverse-crunch')).toBe(
      false
    );

    // Mixed bench session: S1 improves (+5 lb), S2 regresses (-1 rep), S3 logged (matching), S4 unlogged
    // Also test non-contiguous unlogged sets: log S1 and S3 only -> unloggedSetNumbers [2, 4]
    state.setLogs[setLogKey(2, 'bench-press', 2)] = {
      actualLb: 155,
      actualReps: 7,
      rpe: 7,
      rpeSource: 'confirmed',
      notes: '',
    };
    const computedMixed = computeWorkbook(state);
    const tuesdayMixed = computedMixed.sessions.find((s) => s.week === 2 && s.day === 'Tuesday')!;
    const benchMixed = tuesdayMixed.recap.comparisons.find((c) => c.exerciseId === 'bench-press');
    expect(benchMixed?.deltaSummary).toBe('S1: +5 lb · S2: -1 rep');
    expect(benchMixed?.hasImprovement).toBe(true);
    expect(benchMixed?.hasRegression).toBe(true);

    // Non-contiguous unlogged sets [2, 4]
    delete state.setLogs[setLogKey(2, 'bench-press', 2)];
    state.setLogs[setLogKey(2, 'bench-press', 3)] = {
      actualLb: 170,
      actualReps: 6,
      rpe: 7.5,
      rpeSource: 'confirmed',
      notes: '',
    };
    const tuesdayGap = computeWorkbook(state).sessions.find(
      (s) => s.week === 2 && s.day === 'Tuesday'
    )!;
    const benchInc = tuesdayGap.recap.incompleteExercises.find(
      (c) => c.exerciseId === 'bench-press'
    );
    expect(benchInc?.unloggedSetNumbers).toEqual([2, 4]);
  });
});
