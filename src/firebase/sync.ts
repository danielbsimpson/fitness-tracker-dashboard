import {
  doc,
  getDoc,
  onSnapshot,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { createDefaultTrainingState } from '../data/templateData';
import { validateAndNormalizeState } from '../engine/storage';
import type { TrainingState } from '../engine/types';
import { db } from './config';

export const WORKBOOK_DOC_ID = 'hybrid12';

export interface CloudWorkbookDoc {
  version: 1;
  updatedAt: number;
  state: TrainingState;
}

export interface DataSummary {
  sets: number;
  sessions: number;
  garminDays: number;
  treadmillTests: number;
}

export function summarizeTrainingState(state: TrainingState): DataSummary {
  let sets = 0;
  for (const s of Object.values(state.setLogs)) {
    if (s && (s.actualLb !== null || s.actualReps !== null || s.rpe !== null || s.notes)) {
      sets++;
    }
  }
  let sessions = 0;
  for (const s of Object.values(state.sessionLogs)) {
    if (
      s &&
      (s.actualMin !== null ||
        s.actualMode ||
        s.avgHr !== null ||
        s.hardMin !== null ||
        s.status ||
        s.notes ||
        s.gymOverride ||
        (s.exerciseSwaps && Object.keys(s.exerciseSwaps).length > 0) ||
        (s.addedSets && Object.keys(s.addedSets).length > 0) ||
        (s.targetOverrides && Object.keys(s.targetOverrides).length > 0))
    ) {
      sessions++;
    }
  }
  let garminDays = 0;
  for (const g of Object.values(state.garminDaily)) {
    if (
      g &&
      (g.rhr !== null ||
        g.hrv !== null ||
        g.vo2 !== null ||
        g.sleepH !== null ||
        g.bodyWtLb !== null ||
        g.fatigue !== null ||
        g.notes)
    ) {
      garminDays++;
    }
  }
  let treadmillTests = 0;
  for (const t of Object.values(state.treadmillTests)) {
    if (
      t &&
      (t.final5mHr !== null ||
        t.actualDate ||
        t.rpe !== null ||
        t.actualSpeed !== null ||
        t.actualIncline !== null ||
        t.actualMin !== null ||
        t.notes)
    ) {
      treadmillTests++;
    }
  }
  return { sets, sessions, garminDays, treadmillTests };
}

export function hasUserLoggedData(state: TrainingState): boolean {
  const summary = summarizeTrainingState(state);
  if (
    summary.sets > 0 ||
    summary.sessions > 0 ||
    summary.garminDays > 0 ||
    summary.treadmillTests > 0
  ) {
    return true;
  }
  if (Object.values(state.exerciseNotes).some((n) => Boolean(n && n.trim()))) {
    return true;
  }
  const defaults = createDefaultTrainingState();
  if (JSON.stringify(state.assumptions) !== JSON.stringify(defaults.assumptions)) {
    return true;
  }
  if (JSON.stringify(state.exerciseConfigs) !== JSON.stringify(defaults.exerciseConfigs)) {
    return true;
  }
  return false;
}

/**
 * Recursively strips `undefined` object properties and converts `NaN`/`Infinity`
 * numbers to `null`, because Firestore rejects `undefined` values.
 * Numeric object keys (e.g. `garminDaily[0]`) become string keys in Firestore maps.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) {
    return null as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : null) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

export function serializeWorkbookPayload(
  state: TrainingState,
  updatedAt = Date.now()
): CloudWorkbookDoc {
  const cleanState: TrainingState = {
    version: 1,
    assumptions: stripUndefinedDeep(state.assumptions),
    exerciseConfigs: stripUndefinedDeep(state.exerciseConfigs),
    sessionLogs: stripUndefinedDeep(state.sessionLogs),
    setLogs: stripUndefinedDeep(state.setLogs),
    exerciseNotes: stripUndefinedDeep(state.exerciseNotes),
    garminDaily: stripUndefinedDeep(state.garminDaily),
    treadmillTests: stripUndefinedDeep(state.treadmillTests),
  };
  return {
    version: 1,
    updatedAt: Math.max(1, Math.round(updatedAt)),
    state: cleanState,
  };
}

function workbookRef(uid: string) {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  return doc(db, 'users', uid, 'workbooks', WORKBOOK_DOC_ID);
}

/**
 * Using standard `getDoc` / `setDoc` / `onSnapshot` (rather than pipelines)
 * because this app requires real-time cross-device updates and offline
 * IndexedDB caching during gym sessions with spotty signal.
 */
export async function fetchCloudWorkbook(
  uid: string
): Promise<CloudWorkbookDoc | null> {
  if (!db) return null;
  const snap = await getDoc(workbookRef(uid));
  if (!snap.exists()) return null;
  const data = snap.data() as Record<string, unknown>;
  const normalized = validateAndNormalizeState(data.state);
  if (!normalized) return null;
  const updatedAt =
    typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt)
      ? data.updatedAt
      : Date.now();
  return {
    version: 1,
    updatedAt,
    state: normalized,
  };
}

export async function saveCloudWorkbook(
  uid: string,
  state: TrainingState
): Promise<number> {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  const payload = serializeWorkbookPayload(state);
  await setDoc(workbookRef(uid), payload);
  return payload.updatedAt;
}

export function subscribeCloudWorkbook(
  uid: string,
  onRemote: (doc: CloudWorkbookDoc) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  return onSnapshot(
    workbookRef(uid),
    (snapshot) => {
      // Skip local optimistic echoes so rapid typing on mobile never gets overwritten
      if (snapshot.metadata.hasPendingWrites) return;
      if (!snapshot.exists()) return;
      const data = snapshot.data() as Record<string, unknown>;
      const normalized = validateAndNormalizeState(data.state);
      if (!normalized) return;
      const updatedAt =
        typeof data.updatedAt === 'number' && Number.isFinite(data.updatedAt)
          ? data.updatedAt
          : Date.now();
      onRemote({ version: 1, updatedAt, state: normalized });
    },
    (err) => onError(err)
  );
}
