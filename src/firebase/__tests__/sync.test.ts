import { describe, expect, it } from 'vitest';
import firestoreRules from '../../../firestore.rules?raw';
import { createDefaultTrainingState } from '../../data/templateData';
import { computeWorkbook } from '../../engine/calculations';
import { markVacationWeek } from '../../engine/schedule';
import { validateAndNormalizeState } from '../../engine/storage';
import {
  hasUserLoggedData,
  serializeWorkbookPayload,
  stripUndefinedDeep,
  summarizeTrainingState,
} from '../sync';

describe('Firebase sync serialization helpers', () => {
  it('strips undefined values and converts NaN/Infinity to null recursively', () => {
    const dirty = {
      a: 1,
      b: undefined,
      c: Number.NaN,
      d: Number.POSITIVE_INFINITY,
      nested: {
        ok: 'hi',
        drop: undefined,
        arr: [1, undefined, Number.NaN, { x: 2, y: undefined }],
      },
    };
    const cleaned = stripUndefinedDeep(dirty);
    expect(cleaned).toEqual({
      a: 1,
      c: null,
      d: null,
      nested: {
        ok: 'hi',
        arr: [1, null, null, { x: 2 }],
      },
    });
    expect('b' in cleaned).toBe(false);
    expect('drop' in (cleaned.nested as Record<string, unknown>)).toBe(false);
  });

  it('detects blank vs populated TrainingState accurately', () => {
    const blank = createDefaultTrainingState();
    expect(hasUserLoggedData(blank)).toBe(false);
    expect(summarizeTrainingState(blank)).toEqual({
      sets: 0,
      sessions: 0,
      garminDays: 0,
      treadmillTests: 0,
    });

    const withSet = createDefaultTrainingState();
    withSet.setLogs['w1-bench-press-s1'] = {
      actualLb: 145,
      actualReps: 8,
      rpe: 7,
      notes: '',
    };
    expect(hasUserLoggedData(withSet)).toBe(true);
    expect(summarizeTrainingState(withSet).sets).toBe(1);

    const withAssumption = createDefaultTrainingState();
    withAssumption.assumptions.benchGoalLb = 245;
    expect(hasUserLoggedData(withAssumption)).toBe(true);
  });

  it('round-trips TrainingState with numeric garminDaily & treadmillTests keys cleanly', () => {
    const state = createDefaultTrainingState();
    state.sessionLogs['w1-Monday'] = {
      plannedCardio: undefined,
      planMin: undefined,
      actualMin: 30,
      actualMode: 'Elliptical',
      avgHr: 158,
      hardMin: 8,
      status: 'Done',
      notes: 'Solid start',
    };
    state.garminDaily[0] = {
      rhr: 65,
      hrv: 52,
      vo2: 46.1,
      sleepH: 7.4,
      bodyWtLb: 184,
      fatigue: 2,
      notes: '',
    };
    state.treadmillTests[1] = {
      actualDate: '2027-01-07',
      final5mHr: 146,
      rpe: 5,
      actualSpeed: 3.2,
      actualIncline: 5,
      actualMin: 20,
      notes: '',
    };

    const payload = serializeWorkbookPayload(state, 1798494000000);
    expect(payload.version).toBe(1);
    expect(payload.updatedAt).toBe(1798494000000);
    expect(Object.keys(payload.state).sort()).toEqual([
      'assumptions',
      'exerciseConfigs',
      'exerciseNotes',
      'garminDaily',
      'sessionLogs',
      'setLogs',
      'treadmillTests',
      'version',
    ]);
    // Ensure zero undefined values remain after JSON round-trip (Firestore parity)
    const rawJson = JSON.stringify(payload);
    const parsed = JSON.parse(rawJson);
    const restored = validateAndNormalizeState(parsed.state);
    expect(restored).not.toBeNull();
    expect(restored!.garminDaily[0].rhr).toBe(65);
    expect(restored!.treadmillTests[1].final5mHr).toBe(146);
    expect(restored!.sessionLogs['w1-Monday'].actualMin).toBe(30);
    expect('plannedCardio' in parsed.state.sessionLogs['w1-Monday']).toBe(false);
  });

  it('migrates legacy v1 state and stays strictly within firestore.rules map-size bounds', () => {
    const legacy = {
      version: 1,
      assumptions: {
        week1Monday: '2027-01-04',
        age: 37,
        baselineRhr: 67,
        benchGoalLb: 225,
      },
      exerciseConfigs: {
        'bench-press': {
          loadMode: 'Total',
          topLoadLb: 195,
          incrementLb: 5,
          ratios: [0.784, 0.838, 0.919, 1],
        },
      },
      sessionLogs: {},
      setLogs: {},
      exerciseNotes: {},
      garminDaily: {},
      treadmillTests: {},
    };

    const migrated = validateAndNormalizeState(legacy);
    expect(migrated).not.toBeNull();
    expect(migrated!.assumptions.activeMacroPhase).toBe(1);
    expect(migrated!.assumptions.warmupLoadFactor).toBe(0.7);
    expect(migrated!.assumptions.strengthMaintenanceMinReps).toBe(5);
    expect(migrated!.assumptions.strengthMaintenanceMaxReps).toBe(8);
    expect(migrated!.exerciseConfigs['bench-press'].topLoadLb).toBe(195);

    const payload = serializeWorkbookPayload(migrated!);
    expect(Object.keys(payload.state).sort()).toEqual([
      'assumptions',
      'exerciseConfigs',
      'exerciseNotes',
      'garminDaily',
      'sessionLogs',
      'setLogs',
      'treadmillTests',
      'version',
    ]);
    expect(Object.keys(payload.state.assumptions).length).toBeLessThanOrEqual(40);
    expect(Object.keys(payload.state.exerciseConfigs).length).toBeLessThanOrEqual(50);
    expect(Object.keys(payload.state.sessionLogs).length).toBeLessThanOrEqual(100);
    expect(Object.keys(payload.state.setLogs).length).toBeLessThanOrEqual(1500);
    expect(Object.keys(payload.state.exerciseNotes).length).toBeLessThanOrEqual(400);
    expect(Object.keys(payload.state.garminDaily).length).toBeLessThanOrEqual(120);
    expect(Object.keys(payload.state.treadmillTests).length).toBeLessThanOrEqual(20);
  });

  it('fits a fully logged programme with every possible vacation inside firestore.rules', () => {
    let state = createDefaultTrainingState();
    for (let week = 0; week <= 12; week++) state = markVacationWeek(state, week);
    const computed = computeWorkbook(state);
    const keysToSave: Record<string, string[]> = {
      sessionLogs: computed.sessions.map((s) => s.key),
      setLogs: computed.setLogs.map((s) => s.key),
      exerciseNotes: computed.exercisePlans.map((e) => e.key),
      garminDaily: computed.garminDays.map((d) => String(d.dayIndex)),
      assumptions: Object.keys(state.assumptions),
    };

    for (const [field, keys] of Object.entries(keysToSave)) {
      const bound = new RegExp(`isBoundedMap\\(state\\.${field}, (\\d+)\\)`).exec(firestoreRules);
      expect(new Set(keys).size, field).toBe(keys.length);
      expect(keys.length, field).toBeLessThanOrEqual(Number(bound?.[1]));
    }
  });

  it('round-trips session gymOverride, exerciseSwaps, and scheduledChanges inside the 8 Firestore keys', () => {
    const state = createDefaultTrainingState();
    state.sessionLogs['w2-Friday'] = {
      actualMin: null,
      actualMode: '',
      avgHr: null,
      hardMin: null,
      status: '',
      notes: '',
      gymOverride: 'Apartment',
      exerciseSwaps: {
        'leg-press': {
          kind: 'session',
          variationId: 'smith-squat-lp-apt',
          loadMode: 'Total',
          incrementLb: 5,
          topLoadLb: 185,
        },
        'back-squat': {
          kind: 'history-lock',
          loadMode: 'Total',
          incrementLb: 5,
          topLoadLb: 275,
        },
      },
    };
    state.exerciseConfigs['leg-press'].scheduledChanges = [
      {
        fromWeek: 5,
        variationId: 'cable-leg-press',
        loadMode: 'Total',
        incrementLb: 5,
        topLoadLb: 200,
      },
    ];

    expect(hasUserLoggedData(state)).toBe(true);

    const payload = serializeWorkbookPayload(state, 1798494000000);
    expect(Object.keys(payload.state).sort()).toEqual([
      'assumptions',
      'exerciseConfigs',
      'exerciseNotes',
      'garminDaily',
      'sessionLogs',
      'setLogs',
      'treadmillTests',
      'version',
    ]);

    const restored = validateAndNormalizeState(JSON.parse(JSON.stringify(payload.state)));
    expect(restored).not.toBeNull();
    expect(restored!.sessionLogs['w2-Friday'].gymOverride).toBe('Apartment');
    expect(restored!.sessionLogs['w2-Friday'].exerciseSwaps?.['leg-press']).toEqual({
      kind: 'session',
      variationId: 'smith-squat-lp-apt',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 185,
    });
    expect(restored!.sessionLogs['w2-Friday'].exerciseSwaps?.['back-squat']).toEqual({
      kind: 'history-lock',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 275,
    });
    expect(restored!.exerciseConfigs['leg-press'].scheduledChanges).toEqual([
      {
        fromWeek: 5,
        variationId: 'cable-leg-press',
        loadMode: 'Total',
        incrementLb: 5,
        topLoadLb: 200,
      },
    ]);

    // gymOverride alone counts as user data
    const gymOnly = createDefaultTrainingState();
    gymOnly.sessionLogs['w3-Tuesday'] = {
      actualMin: null,
      actualMode: '',
      avgHr: null,
      hardMin: null,
      status: '',
      notes: '',
      gymOverride: 'Apartment',
    };
    expect(hasUserLoggedData(gymOnly)).toBe(true);
  });

  it('locks legacy Total chest-supported-row logged weeks as history-lock on migration', () => {
    const legacy = {
      version: 1,
      assumptions: { week1Monday: '2027-01-04', age: 37, baselineRhr: 67 },
      exerciseConfigs: {
        'chest-supported-row': {
          loadMode: 'Total',
          topLoadLb: 135,
          incrementLb: 5,
          ratios: [0.75, 0.85, 0.92, 1],
        },
      },
      sessionLogs: {},
      setLogs: {
        'w1-chest-supported-row-s4': {
          actualLb: 135,
          actualReps: 8,
          rpe: 7.5,
          notes: '',
        },
      },
      exerciseNotes: {},
      garminDaily: {},
      treadmillTests: {},
    };

    const migrated = validateAndNormalizeState(legacy)!;
    expect(migrated.sessionLogs['w1-Wednesday'].exerciseSwaps?.['chest-supported-row']).toEqual({
      kind: 'history-lock',
      customName: 'Chest-supported row',
      loadMode: 'Total',
      incrementLb: 5,
      topLoadLb: 135,
    });
    expect(migrated.sessionLogs['w2-Wednesday']).toBeUndefined();
  });
});
