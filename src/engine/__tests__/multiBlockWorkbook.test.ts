import { describe, expect, it } from 'vitest';
import firestoreRules from '../../../firestore.rules?raw';
import { createDefaultTrainingState } from '../../data/templateData';
import {
  appendBlock,
  createDefaultMultiBlockState,
  createInitialBlock,
  getActiveBlock,
  getBlockById,
  migrateToMultiBlockState,
  setActiveBlockId,
  updateBlockState,
} from '../blocks';
import { computeMultiBlockWorkbook, computeWorkbook, sessionKey, setLogKey } from '../calculations';
import { buildWorkbookForXlsx } from '../excelExport';
import { setTargetOverride } from '../targetOverrides';
import {
  parseImportedWorkbookJson,
  popRealWorkbookAfterDemo,
  stashRealWorkbookForDemo,
  validateAndNormalizeState,
} from '../storage';
import {
  deserializeMultiBlockCloudDocs,
  mergeConcurrentMultiBlockStores,
  serializeMultiBlockCloudPayload,
} from '../../firebase/sync';
import type { MultiBlockWorkbookState, SetLogInput, TrainingBlock, TrainingState } from '../types';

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

function makeBlock(id: string, blockNumber: number, name: string, state: TrainingState): TrainingBlock {
  return {
    id,
    blockNumber,
    name,
    createdAt: 1798494000000 + blockNumber * 1000,
    updatedAt: 1798494000000 + blockNumber * 1000,
    state,
  };
}

describe('multi-block workbook storage, legacy migration, and history browser (#27)', () => {
  it('scopes logs, schedules, exercise configs, and overrides independently per block', () => {
    let store = createDefaultMultiBlockState();
    const block1 = getActiveBlock(store);
    expect(block1.id).toBe('block-1');

    // Customize Block 1
    let b1State = logAllPlanned(block1.state, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    b1State = setTargetOverride(b1State, 2, 'Tuesday', 'bench-press', {
      loadLb: 190,
      reps: 5,
    });
    store = updateBlockState(store, block1.id, b1State);

    // Append Block 2 with its own starting load and schedule
    const b2State = createDefaultTrainingState();
    b2State.assumptions.week1Monday = '2027-04-05';
    b2State.assumptions.vacationWeeks = [3];
    b2State.exerciseConfigs['bench-press'].topLoadLb = 200;
    const block2 = makeBlock('block-2', 2, 'Block 2', b2State);
    store = appendBlock(store, block2, true);
    expect(store.blocks).toHaveLength(2);
    expect(store.activeBlockId).toBe('block-2');

    // Retry with same block id is idempotent (no duplicate block created)
    const retried = appendBlock(store, block2, true);
    expect(retried.blocks).toHaveLength(2);

    // Editing Block 2 does not touch Block 1
    const b2Updated = logAllPlanned(getActiveBlock(store).state, 1, 'bench-press', [
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
    ]);
    store = updateBlockState(store, 'block-2', b2Updated);

    const b1After = getBlockById(store, 'block-1')!;
    expect(b1After.state.exerciseConfigs['bench-press'].topLoadLb).toBe(185);
    expect(b1After.state.assumptions.vacationWeeks).toEqual([]);
    expect(b1After.state.sessionLogs[sessionKey(2, 'Tuesday')]?.targetOverrides?.['bench-press']).toEqual({
      loadLb: 190,
      reps: 5,
    });
    expect(getBlockById(store, 'block-2')!.state.sessionLogs[sessionKey(2, 'Tuesday')]).toBeUndefined();

    // Switching active block back/forth preserves both
    const switched = setActiveBlockId(store, 'block-1');
    expect(switched.activeBlockId).toBe('block-1');
    expect(getBlockById(switched, 'block-2')!.state.setLogs[setLogKey(1, 'bench-press', 1)]?.actualLb).toBe(155);
  });

  it('migrates legacy v1 single-block state into Block 1 without altering logged values or progression decisions', () => {
    const legacyRaw = {
      version: 1,
      assumptions: {
        week1Monday: '2027-01-04',
        age: 37,
        baselineRhr: 67,
        benchGoalLb: 225,
        vacationWeeks: [6],
        breakDays: { w2: [2] },
      },
      exerciseConfigs: {
        'bench-press': {
          loadMode: 'Total',
          topLoadLb: 185,
          incrementLb: 5,
          ratios: [0.784, 0.838, 0.919, 1],
        },
        'chest-supported-row': {
          loadMode: 'Total',
          topLoadLb: 135,
          incrementLb: 5,
          ratios: [0.75, 0.85, 0.92, 1],
        },
      },
      sessionLogs: {
        'w2-Tuesday': {
          actualMin: null,
          actualMode: '',
          avgHr: null,
          hardMin: null,
          status: '',
          notes: '',
          targetOverrides: { 'bench-press': { loadLb: 195, reps: 6 } },
        },
      },
      setLogs: {
        'w1-bench-press-s1': { actualLb: 145, actualReps: 8, rpe: 7, rpeSource: 'confirmed', notes: '' },
        'w1-bench-press-s2': { actualLb: 155, actualReps: 8, rpe: 7, rpeSource: 'confirmed', notes: '' },
        'w1-bench-press-s3': { actualLb: 170, reps: 6, actualReps: 6, rpe: 7.5, rpeSource: 'confirmed', notes: '' },
        'w1-bench-press-s4': { actualLb: 185, actualReps: 6, rpe: 8, rpeSource: 'confirmed', notes: '' },
        'w1-chest-supported-row-s4': { actualLb: 135, actualReps: 8, rpe: 7.5, notes: '' },
      },
      exerciseNotes: { 'w1-bench-press': 'Paused nicely' },
      garminDaily: { 0: { rhr: 65, hrv: 52, vo2: 46, sleepH: 7.4, bodyWtLb: 184, fatigue: 2, notes: '' } },
      treadmillTests: {},
    };

    const legacyState = validateAndNormalizeState(legacyRaw)!;
    const migrated = migrateToMultiBlockState(legacyRaw)!;
    expect(migrated.version).toBe(2);
    expect(migrated.activeBlockId).toBe('block-1');
    expect(migrated.blocks).toHaveLength(1);
    expect(migrated.blocks[0].state).toEqual(legacyState);
    expect(migrated.blocks[0].state.sessionLogs['w1-Wednesday'].exerciseSwaps?.['chest-supported-row']).toMatchObject({
      kind: 'history-lock',
      loadMode: 'Total',
      topLoadLb: 135,
    });

    const singleComputed = computeWorkbook(legacyState);
    const multiComputed = computeMultiBlockWorkbook(migrated, 'block-1');
    const sBench1 = singleComputed.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    const mBench1 = multiComputed.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    expect(mBench1.action).toBe(sBench1.action);
    expect(mBench1.nextBaseLb).toBe(sBench1.nextBaseLb);
    expect(mBench1.nextRegularTarget?.label).toBe(sBench1.nextRegularTarget?.label);
  });

  it('traverses prior blocks for comparable history, PR baselines, and repeated-difficulty reviews without leaking configs', () => {
    // Block 1: W10 clean, W11 confirmed RPE 9 (difficulty), W12 Reassess (ignored as regular comparable)
    let b1State = createDefaultTrainingState();
    b1State = logAllPlanned(b1State, 10, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 5, rpe: 8, rpeSource: 'confirmed' },
    ]);
    b1State = logAllPlanned(b1State, 11, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 190, reps: 5, rpe: 9, rpeSource: 'confirmed' },
    ]);
    b1State = logAllPlanned(b1State, 12, 'bench-press', [
      { lb: 135, reps: 6, rpe: 6, rpeSource: 'confirmed' },
      { lb: 145, reps: 5, rpe: 6, rpeSource: 'confirmed' },
    ]);

    // Block 2: starts with its own configured topLoadLb = 195, logs W1 at 190 x 5 @ RPE 9 (ties B1 weight -> no PR; triggers repeated-difficulty with B1 W11!)
    let b2State = createDefaultTrainingState();
    b2State.assumptions.week1Monday = '2027-04-05';
    b2State.exerciseConfigs['bench-press'].topLoadLb = 195;
    b2State = logAllPlanned(b2State, 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 8, rpeSource: 'confirmed' },
      { lb: 190, reps: 5, rpe: 9, rpeSource: 'confirmed' },
    ]);

    const store: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-2',
      blocks: [
        makeBlock('block-1', 1, 'Block 1', b1State),
        makeBlock('block-2', 2, 'Block 2', b2State),
      ],
    };

    const b2Computed = computeMultiBlockWorkbook(store, 'block-2');
    const b2w1 = b2Computed.exercisePlans.find((e) => e.week === 1 && e.exerciseId === 'bench-press')!;
    // Block 2's own configured topLoadLb stays 195 (not overwritten by Block 1's 190)
    expect(b2w1.planTopLb).toBe(195);
    // Finds Block 1 Week 11 (skipping Block 1 Week 12 Reassess!)
    expect(b2w1.previousComparable?.blockId).toBe('block-1');
    expect(b2w1.previousComparable?.blockName).toBe('Block 1');
    expect(b2w1.previousComparable?.week).toBe(11);
    expect(b2w1.previousComparable?.finalLb).toBe(190);
    // Tying Block 1's 190 lb emits NO weight PR
    expect(b2w1.records.some((r) => r.kind === 'weight')).toBe(false);
    // Cross-block repeated difficulty links B1 W11 & B2 W1
    expect(b2w1.repeatedDifficultyReview).not.toBeNull();
    expect(b2w1.repeatedDifficultyReview!.sessions.map((s) => `${s.blockId}:${s.week}`)).toEqual([
      'block-1:11',
      'block-2:1',
    ]);

    // Beating Block 1's weight PR (200 > 190) in Block 2 W2 DOES fire a weight PR
    const b2Beaten = updateBlockState(
      store,
      'block-2',
      logAllPlanned(b2State, 2, 'bench-press', [
        { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 165, reps: 8, rpe: 7, rpeSource: 'confirmed' },
        { lb: 180, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
        { lb: 200, reps: 5, rpe: 8, rpeSource: 'confirmed' },
      ])
    );
    const b2w2 = computeMultiBlockWorkbook(b2Beaten, 'block-2').exercisePlans.find(
      (e) => e.week === 2 && e.exerciseId === 'bench-press'
    )!;
    expect(b2w2.records.some((r) => r.kind === 'weight' && r.value === 200)).toBe(true);

    // Block 1 remains completely untouched when viewed
    const b1Computed = computeMultiBlockWorkbook(b2Beaten, 'block-1');
    const b1w11 = b1Computed.exercisePlans.find((e) => e.week === 11 && e.exerciseId === 'bench-press')!;
    expect(b1w11.previousComparable?.blockId).toBeUndefined();
    expect(b1w11.repeatedDifficultyReview).toBeNull();
  });

  it('round-trips v2 JSON backups, imports legacy v1 JSON, and isolates Sample Data Preview across all blocks', () => {
    const b1 = createInitialBlock(createDefaultTrainingState());
    const b2State = createDefaultTrainingState();
    b2State.assumptions.week1Monday = '2027-04-05';
    const b2 = makeBlock('block-2', 2, 'Block 2', b2State);
    const realStore: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-2',
      blocks: [b1, b2],
    };

    const parsedV2 = parseImportedWorkbookJson(JSON.stringify(realStore));
    expect(parsedV2.version).toBe(2);
    expect(parsedV2.activeBlockId).toBe('block-2');
    expect(parsedV2.blocks.map((b) => b.id)).toEqual(['block-1', 'block-2']);

    // Legacy v1 JSON still imports as Block 1
    const legacyJson = JSON.stringify(createDefaultTrainingState());
    const parsedV1 = parseImportedWorkbookJson(legacyJson);
    expect(parsedV1.version).toBe(2);
    expect(parsedV1.activeBlockId).toBe('block-1');
    expect(parsedV1.blocks).toHaveLength(1);

    // Sample Data stash/restore preserves all real blocks (stub localStorage for Node env)
    const mem = new Map<string, string>();
    const prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => void mem.set(k, String(v)),
        removeItem: (k: string) => void mem.delete(k),
        clear: () => mem.clear(),
        key: (i: number) => [...mem.keys()][i] ?? null,
        get length() {
          return mem.size;
        },
      },
    });
    try {
      stashRealWorkbookForDemo(realStore);
      const restored = popRealWorkbookAfterDemo()!;
      expect(restored.activeBlockId).toBe('block-2');
      expect(restored.blocks.map((b) => b.id)).toEqual(['block-1', 'block-2']);
    } finally {
      Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: prevStorage,
      });
    }
  });

  it('serializes/deserializes multi-block cloud docs, handles concurrent block merges, and stays inside firestore.rules', () => {
    const b1State = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
    ]);
    const b2State = createDefaultTrainingState();
    b2State.assumptions.week1Monday = '2027-04-05';
    const store: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-2',
      blocks: [
        makeBlock('block-1', 1, 'Block 1', b1State),
        makeBlock('block-2', 2, 'Block 2', b2State),
      ],
    };

    const payload = serializeMultiBlockCloudPayload(store, 1798494005000);
    expect(payload.indexDoc).toEqual({
      version: 2,
      updatedAt: 1798494005000,
      activeBlockId: 'block-2',
      blockOrder: ['block-1', 'block-2'],
    });
    expect(payload.blockDocs).toHaveLength(2);
    for (const doc of payload.blockDocs) {
      expect(Object.keys(doc).sort()).toEqual([
        'blockNumber',
        'createdAt',
        'id',
        'name',
        'state',
        'updatedAt',
        'version',
      ]);
      expect(Object.keys(doc.state).sort()).toEqual([
        'assumptions',
        'exerciseConfigs',
        'exerciseNotes',
        'garminDaily',
        'sessionLogs',
        'setLogs',
        'treadmillTests',
        'version',
      ]);
    }

    // Round-trip through deserializeMultiBlockCloudDocs (JSON-serialized to mirror Firestore)
    const roundTripped = deserializeMultiBlockCloudDocs(
      JSON.parse(JSON.stringify(payload.indexDoc)),
      JSON.parse(JSON.stringify(payload.blockDocs))
    );
    expect(roundTripped).not.toBeNull();
    expect(roundTripped!.store.activeBlockId).toBe('block-2');
    expect(roundTripped!.store.blocks.map((b) => b.id)).toEqual(['block-1', 'block-2']);

    // Legacy v1 cloud doc migrates seamlessly
    const legacyCloud = deserializeMultiBlockCloudDocs(
      { version: 1, updatedAt: 1798494000000, state: b1State },
      []
    );
    expect(legacyCloud).not.toBeNull();
    expect(legacyCloud!.store.blocks).toHaveLength(1);
    expect(legacyCloud!.migratedFromLegacy).toBe(true);

    // Concurrent merge keeps extra block created on another device
    const b3 = makeBlock('block-3', 3, 'Block 3', createDefaultTrainingState());
    const remoteStore: MultiBlockWorkbookState = {
      version: 2,
      activeBlockId: 'block-3',
      blocks: [store.blocks[0], b3],
    };
    const merged = mergeConcurrentMultiBlockStores(store, remoteStore);
    expect(merged.blocks.map((b) => b.id).sort()).toEqual(['block-1', 'block-2', 'block-3']);

    // Verify firestore.rules covers v2 index docs & /blocks/{blockId} subcollection
    expect(firestoreRules).toMatch(/match \/blocks\/\{blockId\}/);
    expect(firestoreRules).toMatch(/isBoundedMap\(state\.sessionLogs, 140\)/);
  });

  it('exports the selected block to Excel with block label and progression targets/reasons', () => {
    const b1State = logAllPlanned(createDefaultTrainingState(), 1, 'bench-press', [
      { lb: 145, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 155, reps: 8, rpe: 7, rpeSource: 'confirmed' },
      { lb: 170, reps: 6, rpe: 7.5, rpeSource: 'confirmed' },
      { lb: 185, reps: 6, rpe: 8, rpeSource: 'confirmed' },
    ]);
    const block = makeBlock('block-1', 1, 'Block 1 · Spring', b1State);
    const computed = computeWorkbook(b1State);
    const wb = buildWorkbookForXlsx(b1State, computed, block);

    expect(wb.SheetNames).toContain('Exercise Plan');
    expect(wb.SheetNames).toContain('Dashboard');
    const dashA1 = wb.Sheets['Dashboard']['A1']?.v;
    expect(String(dashA1)).toContain('Block 1 · Spring');
    const epSheet = wb.Sheets['Exercise Plan'];
    const headers: string[] = [];
    for (let c = 0; c < 30; c++) {
      const addr = `${String.fromCharCode(65 + c)}1`;
      if (epSheet[addr]) headers.push(String(epSheet[addr].v));
    }
    expect(headers).toContain('Planned target');
    expect(headers).toContain('Increase threshold');
    expect(headers).toContain('Next regular target');
    expect(headers).toContain('Decision reason');
  });
});

it('preserves the first calibration week and gives later blocks three light sessions', () => {
  const store = createDefaultMultiBlockState();
  const initial = computeMultiBlockWorkbook(store);
  expect(initial.sessions.filter((s) => s.week === 0)).toHaveLength(5);
  expect(initial.exercisePlans.filter((ep) => ep.week === 0)).toHaveLength(29);

  const second = makeBlock('second', 2, 'Second', createDefaultTrainingState());
  store.blocks.push(second);
  const later = computeMultiBlockWorkbook(store, second.id);
  expect(later.sessions.filter((s) => s.week === 0).map((s) => s.day))
    .toEqual(['Tuesday', 'Wednesday', 'Friday']);
  expect(later.weeklyMetrics[0]).toMatchObject({ plannedSets: 30, planMin: 45 });
  expect(later.sessions.filter((s) => s.week === 1)).toHaveLength(5);
});
