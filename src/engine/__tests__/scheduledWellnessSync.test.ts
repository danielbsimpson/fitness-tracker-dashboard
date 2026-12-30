import { describe, expect, it } from 'vitest';
import firestoreRules from '../../../firestore.rules?raw';
import { createDefaultTrainingState } from '../../data/templateData';
import {
  formatAggregateSyncLog,
  mergeActiveBlockGarminDaily,
  parseIntervalsWellnessJson,
  runScheduledWellnessSync,
} from '../../../scripts/lib/intervalsSyncCore.mjs';
import {
  defaultWellnessSyncConfig,
  serializeWellnessSyncConfig,
} from '../../firebase/sync';
import type { TrainingState } from '../types';

function createMockFirestore(initialDocs: Record<string, Record<string, unknown>>) {
  const store = new Map<string, Record<string, unknown>>();
  for (const [path, data] of Object.entries(initialDocs)) {
    store.set(path, structuredClone(data));
  }
  const writes: Array<{ op: 'set' | 'update'; path: string; data: Record<string, unknown> }> = [];

  const applyDotUpdates = (target: Record<string, unknown>, patch: Record<string, unknown>) => {
    const next = structuredClone(target);
    for (const [k, v] of Object.entries(patch)) {
      if (k.includes('.')) {
        const parts = k.split('.');
        let cur: Record<string, unknown> = next;
        for (let i = 0; i < parts.length - 1; i++) {
          const p = parts[i];
          if (!cur[p] || typeof cur[p] !== 'object') cur[p] = {};
          cur = cur[p] as Record<string, unknown>;
        }
        cur[parts[parts.length - 1]] = structuredClone(v);
      } else {
        next[k] = structuredClone(v);
      }
    }
    return next;
  };

  const makeRef = (path: string) => ({
    path,
    async get() {
      const data = store.get(path);
      return {
        exists: data !== undefined,
        data: () => (data ? structuredClone(data) : undefined),
      };
    },
    async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
      const prev = store.get(path) ?? {};
      const next = opts?.merge ? applyDotUpdates(prev, data) : structuredClone(data);
      store.set(path, next);
      writes.push({ op: 'set', path, data: structuredClone(data) });
    },
    async update(patch: Record<string, unknown>) {
      const prev = store.get(path);
      if (!prev) throw new Error(`Missing doc ${path}`);
      store.set(path, applyDotUpdates(prev, patch));
      writes.push({ op: 'update', path, data: structuredClone(patch) });
    },
  });

  const db = {
    doc: (path: string) => makeRef(path),
    async runTransaction<T>(fn: (tx: {
      get: (ref: ReturnType<typeof makeRef>) => ReturnType<ReturnType<typeof makeRef>['get']>;
      set: (ref: ReturnType<typeof makeRef>, data: Record<string, unknown>, opts?: { merge?: boolean }) => void;
      update: (ref: ReturnType<typeof makeRef>, patch: Record<string, unknown>) => void;
    }) => Promise<T>): Promise<T> {
      const pending: Array<() => void> = [];
      const tx = {
        get: (ref: ReturnType<typeof makeRef>) => ref.get(),
        set: (ref: ReturnType<typeof makeRef>, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          pending.push(() => {
            const prev = store.get(ref.path) ?? {};
            const next = opts?.merge ? applyDotUpdates(prev, data) : structuredClone(data);
            store.set(ref.path, next);
            writes.push({ op: 'set', path: ref.path, data: structuredClone(data) });
          });
        },
        update: (ref: ReturnType<typeof makeRef>, patch: Record<string, unknown>) => {
          pending.push(() => {
            const prev = store.get(ref.path);
            if (!prev) throw new Error(`Missing doc ${ref.path}`);
            store.set(ref.path, applyDotUpdates(prev, patch));
            writes.push({ op: 'update', path: ref.path, data: structuredClone(patch) });
          });
        },
      };
      const result = await fn(tx);
      for (const apply of pending) apply();
      return result;
    },
  };

  return { db, store, writes };
}

const UID = 'secret-uid-999';
const API_KEY = 'secret-icu-key-xyz';
const ROOT_PATH = `users/${UID}/workbooks/hybrid12`;
const BLOCK1_PATH = `${ROOT_PATH}/blocks/block-1`;
const BLOCK2_PATH = `${ROOT_PATH}/blocks/block-2`;
const SYNC_PATH = `${ROOT_PATH}/integrations/wellnessSync`;

function makeV2Docs(options?: {
  enabled?: boolean;
  mergeMode?: 'overwrite-biometrics' | 'fill-empty';
  b2State?: TrainingState;
  lastStatus?: string;
}) {
  const b1State = createDefaultTrainingState();
  const b2State = options?.b2State ?? createDefaultTrainingState();
  b2State.assumptions.week1Monday = '2027-01-04';
  const docs: Record<string, Record<string, unknown>> = {
    [ROOT_PATH]: {
      version: 2,
      updatedAt: 1000,
      activeBlockId: 'block-2',
      blockOrder: ['block-1', 'block-2'],
    },
    [BLOCK1_PATH]: {
      version: 1,
      id: 'block-1',
      blockNumber: 1,
      name: 'Block 1',
      createdAt: 900,
      updatedAt: 900,
      state: b1State,
    },
    [BLOCK2_PATH]: {
      version: 1,
      id: 'block-2',
      blockNumber: 2,
      name: 'Block 2',
      createdAt: 1000,
      updatedAt: 1000,
      state: b2State,
    },
  };
  if (options?.enabled !== undefined) {
    docs[SYNC_PATH] = {
      version: 1,
      enabled: options.enabled,
      mergeMode: options.mergeMode ?? 'overwrite-biometrics',
      updatedAt: 1000,
      lastSyncAt: null,
      lastStatus: options.lastStatus ?? 'never',
      lastSummary: '',
      lastError: null,
      lastDaysUpdated: 0,
      lastFieldsUpdated: 0,
    };
  }
  return docs;
}

describe('opt-in scheduled daily wellness sync via Firebase (#29)', () => {
  it('exits cleanly with 0 fetches and 0 writes when missing or disabled', async () => {
    let fetchCalls = 0;
    const mockFetch = async () => {
      fetchCalls++;
      throw new Error('Should not be called');
    };

    // Missing opt-in doc
    const missing = createMockFirestore(makeV2Docs({ enabled: undefined }));
    const res1 = await runScheduledWellnessSync({
      db: missing.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: mockFetch,
      nowMs: 2000,
      todayIso: '2027-01-06',
    });
    expect(res1.status).toBe('disabled');
    expect(res1.writes).toBe(0);
    expect(fetchCalls).toBe(0);
    expect(missing.writes).toHaveLength(0);

    // Explicitly disabled doc
    const disabled = createMockFirestore(makeV2Docs({ enabled: false }));
    const res2 = await runScheduledWellnessSync({
      db: disabled.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: mockFetch,
      nowMs: 2000,
      todayIso: '2027-01-06',
    });
    expect(res2.status).toBe('disabled');
    expect(res2.writes).toBe(0);
    expect(fetchCalls).toBe(0);
    expect(disabled.writes).toHaveLength(0);
  });

  it('merges valid biometrics into active v2 block only, preserves manual fields, respects bounds, and stays idempotent', async () => {
    const b2State = createDefaultTrainingState();
    b2State.assumptions.vacationWeeks = [3]; // extends timeline end by 14 days
    b2State.setLogs['w1-bench-press-s1'] = {
      actualLb: 145,
      actualReps: 8,
      rpe: 7,
      rpeSource: 'confirmed',
      notes: 'Keep me',
    };
    b2State.sessionLogs['w1-Tuesday'] = {
      actualMin: 30,
      actualMode: 'Elliptical',
      avgHr: 150,
      hardMin: 0,
      status: 'Done',
      notes: 'Keep session',
    };
    b2State.exerciseNotes['w1-bench-press'] = 'Keep note';
    b2State.treadmillTests[1] = {
      actualDate: '2027-01-07',
      final5mHr: 146,
      rpe: 5,
      actualSpeed: 3.2,
      actualIncline: 5,
      actualMin: 20,
      notes: 'Keep test',
    };
    b2State.garminDaily[0] = {
      rhr: 66,
      hrv: 49,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: 4,
      notes: 'Tired after flight',
    };
    // Pre-existing out-of-range entry with manual note/fatigue must NOT be silently deleted
    b2State.garminDaily[-20] = {
      rhr: 64,
      hrv: null,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: 3,
      notes: 'Historical manual entry',
    };

    const { db, store, writes } = createMockFirestore(
      makeV2Docs({ enabled: true, mergeMode: 'overwrite-biometrics', b2State })
    );

    const apiRows = [
      {
        id: '2027-01-04', // dayIndex 0
        restingHR: 61,
        hrv: 54.4,
        vo2max: 47.25,
        sleepSecs: 27000, // 7.5 h
        weight: 83.5, // 184.1 lb
      },
      {
        id: '2027-01-05', // dayIndex 1 — bad/zero/negative values ignored
        restingHR: 0,
        hrv: -5,
        vo2max: null,
        sleepSecs: 0,
        weight: 82.0, // 180.8 lb
      },
      { id: 'bad-date', restingHR: 60 },
      null,
      { id: '2020-01-01', restingHR: 55 }, // out of range
    ];

    let capturedAuth = '';
    const mockFetch = async (_url: string, init?: { headers?: Record<string, string> }) => {
      capturedAuth = init?.headers?.Authorization ?? '';
      return {
        ok: true,
        status: 200,
        async json() {
          return apiRows;
        },
      };
    };

    const res = await runScheduledWellnessSync({
      db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: mockFetch,
      nowMs: 5000,
      todayIso: '2027-01-06',
    });

    expect(res.status).toBe('success');
    expect(res.daysUpdated).toBe(2);
    expect(res.skippedInvalidDate).toBe(1);
    expect(res.skippedMalformed).toBe(1);
    expect(res.skippedOutOfRange).toBe(1);
    expect(capturedAuth).toBe(`Basic ${Buffer.from(`API_KEY:${API_KEY}`).toString('base64')}`);

    // Block 1 untouched
    expect((store.get(BLOCK1_PATH)!.state as TrainingState).garminDaily).toEqual({});
    // Block 2 merged & manual fields/workouts preserved
    const updatedB2 = store.get(BLOCK2_PATH)!.state as TrainingState;
    expect(updatedB2.garminDaily[0]).toEqual({
      rhr: 61,
      hrv: 54,
      vo2: 47.3,
      sleepH: 7.5,
      bodyWtLb: 184.1,
      fatigue: 4,
      notes: 'Tired after flight',
    });
    expect(updatedB2.garminDaily[1].bodyWtLb).toBe(180.8);
    expect(updatedB2.garminDaily[1].rhr).toBeNull();
    expect(updatedB2.setLogs['w1-bench-press-s1']?.actualLb).toBe(145);
    expect(updatedB2.sessionLogs['w1-Tuesday']?.notes).toBe('Keep session');
    expect(updatedB2.exerciseNotes['w1-bench-press']).toBe('Keep note');
    expect(updatedB2.treadmillTests[1]?.final5mHr).toBe(146);
    expect(updatedB2.garminDaily[-20]?.notes).toBe('Historical manual entry');
    expect(Object.keys(updatedB2.garminDaily).length).toBeLessThanOrEqual(280);

    // Sync status doc updated with aggregate summary
    const syncDoc = store.get(SYNC_PATH)!;
    expect(syncDoc.lastStatus).toBe('success');
    expect(syncDoc.lastError).toBeNull();
    expect(syncDoc.lastDaysUpdated).toBe(2);

    // Privacy check: logs and summaries NEVER contain secrets, UIDs, or personal biometric values
    const logLine = formatAggregateSyncLog(res);
    for (const secret of [API_KEY, UID, '184.1', '83.5', '61', '54', '47.3', 'Tired after flight']) {
      expect(logLine).not.toContain(secret);
      expect(String(syncDoc.lastSummary)).not.toContain(secret);
    }

    // Re-running with identical data is strictly idempotent (0 writes!)
    const writesBefore = writes.length;
    const retryRes = await runScheduledWellnessSync({
      db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: mockFetch,
      nowMs: 6000,
      todayIso: '2027-01-06',
    });
    expect(retryRes.status).toBe('no-change');
    expect(retryRes.writes).toBe(0);
    expect(writes.length).toBe(writesBefore);

    // Dry-run performs 0 writes
    const dryRes = await runScheduledWellnessSync({
      db,
      uid: UID,
      apiKey: API_KEY,
      dryRun: true,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        async json() {
          return [{ id: '2027-01-04', restingHR: 59 }];
        },
      }),
      nowMs: 7000,
      todayIso: '2027-01-06',
    });
    expect(dryRes.status).toBe('dry-run');
    expect(dryRes.writes).toBe(0);
    expect(writes.length).toBe(writesBefore);
  });

  it('supports legacy v1 docs, aborts on concurrent disable during fetch, and handles API errors/retries safely', async () => {
    // 1. Legacy v1 workbook
    const legacyState = createDefaultTrainingState();
    legacyState.assumptions.week1Monday = '2027-01-04';
    const v1 = createMockFirestore({
      [ROOT_PATH]: { version: 1, updatedAt: 1000, state: legacyState },
      [SYNC_PATH]: {
        version: 1,
        enabled: true,
        mergeMode: 'fill-empty',
        updatedAt: 1000,
        lastSyncAt: null,
        lastStatus: 'never',
        lastSummary: '',
        lastError: null,
        lastDaysUpdated: 0,
        lastFieldsUpdated: 0,
      },
    });
    const v1Res = await runScheduledWellnessSync({
      db: v1.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        async json() {
          return [{ id: '2027-01-04', restingHR: 62 }];
        },
      }),
      nowMs: 2000,
      todayIso: '2027-01-06',
    });
    expect(v1Res.status).toBe('success');
    expect((v1.store.get(ROOT_PATH)!.state as TrainingState).garminDaily[0].rhr).toBe(62);

    // 2. Concurrent disable during fetch aborts inside transaction with 0 writes
    const race = createMockFirestore(makeV2Docs({ enabled: true }));
    const raceRes = await runScheduledWellnessSync({
      db: race.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: async () => {
        // User disables sync while Intervals.icu request is in flight
        race.store.set(SYNC_PATH, { ...race.store.get(SYNC_PATH)!, enabled: false });
        return {
          ok: true,
          status: 200,
          async json() {
            return [{ id: '2027-01-04', restingHR: 58 }];
          },
        };
      },
      nowMs: 3000,
      todayIso: '2027-01-06',
    });
    expect(raceRes.status).toBe('disabled');
    expect(raceRes.writes).toBe(0);
    expect(race.writes).toHaveLength(0);

    // 3. API failure records sanitized error without touching workbook; next retry clears it
    const errCase = createMockFirestore(makeV2Docs({ enabled: true }));
    const errRes = await runScheduledWellnessSync({
      db: errCase.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: async () => ({
        ok: false,
        status: 503,
        async json() {
          return { error: `Upstream failed for ${API_KEY} ${UID}` };
        },
      }),
      nowMs: 4000,
      todayIso: '2027-01-06',
    });
    expect(errRes.status).toBe('error');
    expect(errCase.store.get(SYNC_PATH)!.lastStatus).toBe('error');
    expect(String(errCase.store.get(SYNC_PATH)!.lastError)).not.toContain(API_KEY);
    expect(String(errCase.store.get(SYNC_PATH)!.lastError)).not.toContain(UID);
    expect((errCase.store.get(BLOCK2_PATH)!.state as TrainingState).garminDaily).toEqual({});

    const retryOk = await runScheduledWellnessSync({
      db: errCase.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        async json() {
          return [{ id: '2027-01-04', restingHR: 60 }];
        },
      }),
      nowMs: 5000,
      todayIso: '2027-01-06',
    });
    expect(retryOk.status).toBe('success');
    expect(errCase.store.get(SYNC_PATH)!.lastError).toBeNull();

    // 4. Concurrent disable during a FAILING fetch must NOT re-enable sync
    const raceFail = createMockFirestore(makeV2Docs({ enabled: true }));
    const raceFailRes = await runScheduledWellnessSync({
      db: raceFail.db,
      uid: UID,
      apiKey: API_KEY,
      fetchImpl: async () => {
        raceFail.store.set(SYNC_PATH, { ...raceFail.store.get(SYNC_PATH)!, enabled: false });
        return {
          ok: false,
          status: 503,
          async json() {
            return {};
          },
        };
      },
      nowMs: 6000,
      todayIso: '2027-01-06',
    });
    expect(raceFailRes.status).toBe('disabled');
    expect(raceFailRes.writes).toBe(0);
    expect(raceFail.store.get(SYNC_PATH)!.enabled).toBe(false);
  });

  it('parses malformed rows cleanly, preserves biometrics in fill-empty, enforces 280-key cap, and aligns config schema', () => {
    const parsed = parseIntervalsWellnessJson([
      { id: '2027-01-04', restingHR: 62, sleepSecs: 25200, weight: 80 },
      { id: '2027-02-30', restingHR: 60 },
      'not-an-object',
    ]);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.skippedInvalidDate).toBe(1);
    expect(parsed.skippedMalformed).toBe(1);

    const state = createDefaultTrainingState();
    state.assumptions.week1Monday = '2027-01-04';
    state.garminDaily[0] = {
      rhr: 68, // already filled -> kept in fill-empty
      hrv: null,
      vo2: null,
      sleepH: null,
      bodyWtLb: null,
      fatigue: 2,
      notes: 'Keep',
    };
    const merged = mergeActiveBlockGarminDaily(state, parsed, 'fill-empty');
    expect(merged.daysUpdated).toBe(1);
    expect(merged.nextGarminDaily[0]).toEqual({
      rhr: 68,
      hrv: null,
      vo2: null,
      sleepH: 7,
      bodyWtLb: 176.4,
      fatigue: 2,
      notes: 'Keep',
    });

    // 280-key cap error path
    const bloated = createDefaultTrainingState();
    bloated.assumptions.week1Monday = '2027-01-04';
    for (let i = -300; i < -20; i++) {
      bloated.garminDaily[i] = {
        rhr: 60,
        hrv: null,
        vo2: null,
        sleepH: null,
        bodyWtLb: null,
        fatigue: null,
        notes: '',
      };
    }
    const capped = mergeActiveBlockGarminDaily(bloated, parsed, 'overwrite-biometrics');
    expect(capped.ok).toBe(false);
    expect(capped.error).toContain('280');

    const cfg = serializeWellnessSyncConfig(defaultWellnessSyncConfig(), 1798494000000);
    expect(Object.keys(cfg).sort()).toEqual([
      'enabled',
      'lastDaysUpdated',
      'lastError',
      'lastFieldsUpdated',
      'lastStatus',
      'lastSummary',
      'lastSyncAt',
      'mergeMode',
      'updatedAt',
      'version',
    ]);
    expect(firestoreRules).toMatch(/match \/integrations\/\{integrationId\}/);
    expect(firestoreRules).toMatch(/isValidWellnessSyncConfig/);
  });
});
