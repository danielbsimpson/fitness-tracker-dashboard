import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { createDefaultTrainingState } from '../data/templateData';
import {
  hasUntouchedLegacyCardioDefaults,
  makeInitialTrainingBlock,
  validateAndNormalizeState,
} from '../engine/storage';
import type {
  MultiBlockWorkbookState,
  TrainingBlock,
  TrainingState,
  WellnessSyncConfig,
  WellnessSyncStatus,
} from '../engine/types';
import { db } from './config';

export const WORKBOOK_DOC_ID = 'hybrid12';
export const BLOCKS_SUBCOLLECTION = 'blocks';
export const INTEGRATIONS_SUBCOLLECTION = 'integrations';
export const WELLNESS_SYNC_DOC_ID = 'wellnessSync';

export interface CloudWorkbookDoc {
  version: 1;
  updatedAt: number;
  state: TrainingState;
}

export interface CloudWorkbookIndexDoc {
  version: 2;
  updatedAt: number;
  activeBlockId: string;
  blockOrder: string[];
}

export interface CloudBlockDoc {
  version: 1;
  id: string;
  blockNumber: number;
  name: string;
  createdAt: number;
  updatedAt: number;
  state: TrainingState;
}

export interface MultiBlockCloudPayload {
  indexDoc: CloudWorkbookIndexDoc;
  blockDocs: CloudBlockDoc[];
}

export interface CloudMultiBlockWorkbookDoc {
  version: 2;
  updatedAt: number;
  store: MultiBlockWorkbookState;
  migratedFromLegacy: boolean;
  migratedAssumptions?: boolean;
}

export interface DataSummary {
  sets: number;
  sessions: number;
  garminDays: number;
  treadmillTests: number;
  blocks?: number;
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
        s.cardioSwap ||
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
  return {
    version: 1,
    updatedAt: Math.max(1, Math.round(updatedAt)),
    state: cleanTrainingStateForFirestore(state),
  };
}

export function summarizeMultiBlockState(store: MultiBlockWorkbookState): DataSummary {
  let sets = 0;
  let sessions = 0;
  let garminDays = 0;
  let treadmillTests = 0;
  for (const block of store.blocks) {
    const s = summarizeTrainingState(block.state);
    sets += s.sets;
    sessions += s.sessions;
    garminDays += s.garminDays;
    treadmillTests += s.treadmillTests;
  }
  return { sets, sessions, garminDays, treadmillTests, blocks: store.blocks.length };
}

export function hasUserLoggedMultiBlockData(store: MultiBlockWorkbookState): boolean {
  if (store.blocks.length > 1) return true;
  return store.blocks.some((block) => hasUserLoggedData(block.state));
}

function cleanTrainingStateForFirestore(state: TrainingState): TrainingState {
  return {
    version: 1,
    assumptions: stripUndefinedDeep(state.assumptions),
    exerciseConfigs: stripUndefinedDeep(state.exerciseConfigs),
    sessionLogs: stripUndefinedDeep(state.sessionLogs),
    setLogs: stripUndefinedDeep(state.setLogs),
    exerciseNotes: stripUndefinedDeep(state.exerciseNotes),
    garminDaily: stripUndefinedDeep(state.garminDaily),
    treadmillTests: stripUndefinedDeep(state.treadmillTests),
  };
}

export function serializeMultiBlockCloudPayload(
  store: MultiBlockWorkbookState,
  updatedAt = Date.now()
): MultiBlockCloudPayload {
  const safeNow = Math.max(1, Math.round(updatedAt));
  const ordered = [...store.blocks].sort((a, b) => a.blockNumber - b.blockNumber);
  const blockDocs: CloudBlockDoc[] = ordered.map((b) => ({
    version: 1,
    id: b.id,
    blockNumber: Math.max(1, Math.min(100, Math.round(b.blockNumber))),
    name: (b.name.trim() || `Block ${b.blockNumber}`).slice(0, 80),
    createdAt: Math.max(1, Math.round(b.createdAt || safeNow)),
    updatedAt: Math.max(1, Math.round(b.updatedAt || safeNow)),
    state: cleanTrainingStateForFirestore(b.state),
  }));
  const blockOrder = blockDocs.map((b) => b.id);
  const activeBlockId = blockOrder.includes(store.activeBlockId)
    ? store.activeBlockId
    : blockOrder[blockOrder.length - 1];
  return {
    indexDoc: {
      version: 2,
      updatedAt: safeNow,
      activeBlockId,
      blockOrder,
    },
    blockDocs,
  };
}

export function deserializeMultiBlockCloudDocs(
  rootData: Record<string, unknown> | null | undefined,
  rawBlockDocs: Array<Record<string, unknown>>
): CloudMultiBlockWorkbookDoc | null {
  if (!rootData || typeof rootData !== 'object') return null;

  // Legacy v1 single-block cloud document
  if (rootData.version === 1 && rootData.state) {
    const rawState = rootData.state as Record<string, unknown>;
    const migratedAssumptions = hasUntouchedLegacyCardioDefaults(
      rawState.assumptions as Record<string, unknown> | undefined
    );
    const normalized = validateAndNormalizeState(rootData.state);
    if (!normalized) return null;
    const updatedAt =
      typeof rootData.updatedAt === 'number' && Number.isFinite(rootData.updatedAt)
        ? Math.max(1, Math.round(rootData.updatedAt))
        : Date.now();
    return {
      version: 2,
      updatedAt,
      store: {
        version: 2,
        activeBlockId: 'block-1',
        blocks: [makeInitialTrainingBlock(normalized, updatedAt)],
      },
      migratedFromLegacy: true,
      migratedAssumptions,
    };
  }

  // Multi-block v2 index + blocks subcollection
  if (rootData.version === 2) {
    const orderList = Array.isArray(rootData.blockOrder)
      ? rootData.blockOrder.filter((x): x is string => typeof x === 'string')
      : [];
    const byId = new Map<string, TrainingBlock>();
    const fallbackNow = Date.now();
    let migratedAssumptions = false;
    for (const rawDoc of rawBlockDocs) {
      if (!rawDoc || typeof rawDoc !== 'object') continue;
      const id = typeof rawDoc.id === 'string' ? rawDoc.id : '';
      if (!id) continue;
      const rawState = rawDoc.state as Record<string, unknown> | undefined;
      if (
        hasUntouchedLegacyCardioDefaults(
          rawState?.assumptions as Record<string, unknown> | undefined
        )
      ) {
        migratedAssumptions = true;
      }
      const state = validateAndNormalizeState(rawDoc.state);
      if (!state) continue;
      const blockNumber =
        typeof rawDoc.blockNumber === 'number' && Number.isInteger(rawDoc.blockNumber) && rawDoc.blockNumber >= 1
          ? rawDoc.blockNumber
          : byId.size + 1;
      const name =
        typeof rawDoc.name === 'string' && rawDoc.name.trim()
          ? rawDoc.name.trim().slice(0, 80)
          : `Block ${blockNumber}`;
      const createdAt =
        typeof rawDoc.createdAt === 'number' && Number.isFinite(rawDoc.createdAt)
          ? Math.max(1, Math.round(rawDoc.createdAt))
          : fallbackNow;
      const updatedAt =
        typeof rawDoc.updatedAt === 'number' && Number.isFinite(rawDoc.updatedAt)
          ? Math.max(1, Math.round(rawDoc.updatedAt))
          : createdAt;
      byId.set(id, { id, blockNumber, name, createdAt, updatedAt, state });
    }
    if (byId.size === 0) return null;

    const orderedBlocks: TrainingBlock[] = [];
    for (const id of orderList) {
      const b = byId.get(id);
      if (b) {
        orderedBlocks.push(b);
        byId.delete(id);
      }
    }
    // Include any concurrent blocks present in the subcollection not yet listed in blockOrder
    const extras = [...byId.values()].sort((a, b) => a.blockNumber - b.blockNumber);
    orderedBlocks.push(...extras);

    const activeBlockId =
      typeof rootData.activeBlockId === 'string' &&
      orderedBlocks.some((b) => b.id === rootData.activeBlockId)
        ? rootData.activeBlockId
        : orderedBlocks[orderedBlocks.length - 1].id;
    const updatedAt =
      typeof rootData.updatedAt === 'number' && Number.isFinite(rootData.updatedAt)
        ? Math.max(1, Math.round(rootData.updatedAt))
        : fallbackNow;
    return {
      version: 2,
      updatedAt,
      store: {
        version: 2,
        activeBlockId,
        blocks: orderedBlocks,
      },
      migratedFromLegacy: false,
      migratedAssumptions,
    };
  }

  return null;
}

export function mergeConcurrentMultiBlockStores(
  local: MultiBlockWorkbookState,
  remote: MultiBlockWorkbookState
): MultiBlockWorkbookState {
  const byId = new Map<string, TrainingBlock>();
  for (const b of local.blocks) {
    byId.set(b.id, b);
  }
  for (const rb of remote.blocks) {
    const existing = byId.get(rb.id);
    if (!existing || rb.updatedAt >= existing.updatedAt) {
      byId.set(rb.id, rb);
    }
  }
  const blocks = [...byId.values()].sort((a, b) => a.blockNumber - b.blockNumber);
  const activeBlockId = blocks.some((b) => b.id === local.activeBlockId)
    ? local.activeBlockId
    : blocks.some((b) => b.id === remote.activeBlockId)
      ? remote.activeBlockId
      : blocks[blocks.length - 1].id;
  return {
    version: 2,
    activeBlockId,
    blocks,
  };
}

function blocksCollectionRef(uid: string) {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  return collection(db, 'users', uid, 'workbooks', WORKBOOK_DOC_ID, BLOCKS_SUBCOLLECTION);
}

function blockDocRef(uid: string, blockId: string) {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  return doc(db, 'users', uid, 'workbooks', WORKBOOK_DOC_ID, BLOCKS_SUBCOLLECTION, blockId);
}

export async function fetchCloudMultiBlockWorkbook(
  uid: string
): Promise<CloudMultiBlockWorkbookDoc | null> {
  if (!db) return null;
  const rootSnap = await getDoc(workbookRef(uid));
  if (!rootSnap.exists()) return null;
  const rootData = rootSnap.data() as Record<string, unknown>;
  if (rootData.version === 1) {
    return deserializeMultiBlockCloudDocs(rootData, []);
  }
  const blocksSnap = await getDocs(blocksCollectionRef(uid));
  const rawBlocks = blocksSnap.docs.map((d) => d.data() as Record<string, unknown>);
  return deserializeMultiBlockCloudDocs(rootData, rawBlocks);
}

export async function saveCloudMultiBlockWorkbook(
  uid: string,
  store: MultiBlockWorkbookState,
  dirtyBlockIds?: string[]
): Promise<number> {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  const payload = serializeMultiBlockCloudPayload(store);
  const dirtySet =
    dirtyBlockIds && dirtyBlockIds.length > 0 ? new Set(dirtyBlockIds) : null;
  const batch = writeBatch(db);
  for (const blockDoc of payload.blockDocs) {
    if (!dirtySet || dirtySet.has(blockDoc.id)) {
      batch.set(blockDocRef(uid, blockDoc.id), blockDoc);
    }
  }
  batch.set(workbookRef(uid), payload.indexDoc);
  await batch.commit();
  return payload.indexDoc.updatedAt;
}

export function subscribeCloudMultiBlockWorkbook(
  uid: string,
  onRemote: (doc: CloudMultiBlockWorkbookDoc) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  let latestRoot: Record<string, unknown> | null = null;
  let latestBlocks: Array<Record<string, unknown>> = [];
  let rootPending = false;
  let blocksPending = false;

  const emitIfReady = () => {
    if (rootPending || blocksPending || !latestRoot) return;
    if (latestRoot.version === 2 && latestBlocks.length === 0) return;
    const parsed = deserializeMultiBlockCloudDocs(latestRoot, latestBlocks);
    if (parsed) onRemote(parsed);
  };

  const unsubRoot = onSnapshot(
    workbookRef(uid),
    (snapshot) => {
      rootPending = snapshot.metadata.hasPendingWrites;
      if (!snapshot.exists()) return;
      latestRoot = snapshot.data() as Record<string, unknown>;
      emitIfReady();
    },
    (err) => onError(err)
  );

  const unsubBlocks = onSnapshot(
    blocksCollectionRef(uid),
    (snapshot) => {
      blocksPending = snapshot.metadata.hasPendingWrites;
      latestBlocks = snapshot.docs.map((d) => d.data() as Record<string, unknown>);
      emitIfReady();
    },
    (err) => onError(err)
  );

  return () => {
    unsubRoot();
    unsubBlocks();
  };
}

const VALID_WELLNESS_SYNC_STATUSES: WellnessSyncStatus[] = [
  'never',
  'success',
  'no-change',
  'disabled',
  'error',
];

export function defaultWellnessSyncConfig(now = Date.now()): WellnessSyncConfig {
  return {
    version: 1,
    enabled: false,
    mergeMode: 'overwrite-biometrics',
    updatedAt: Math.max(1, Math.round(now)),
    lastSyncAt: null,
    lastStatus: 'never',
    lastSummary: '',
    lastError: null,
    lastDaysUpdated: 0,
    lastFieldsUpdated: 0,
  };
}

export function normalizeWellnessSyncConfig(
  raw: unknown,
  fallbackNow = Date.now()
): WellnessSyncConfig {
  const base = defaultWellnessSyncConfig(fallbackNow);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  const mergeMode =
    obj.mergeMode === 'fill-empty' ? 'fill-empty' : 'overwrite-biometrics';
  const lastStatus = VALID_WELLNESS_SYNC_STATUSES.includes(
    obj.lastStatus as WellnessSyncStatus
  )
    ? (obj.lastStatus as WellnessSyncStatus)
    : 'never';
  const lastSyncAt =
    typeof obj.lastSyncAt === 'number' && Number.isFinite(obj.lastSyncAt) && obj.lastSyncAt > 0
      ? Math.round(obj.lastSyncAt)
      : null;
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) && obj.updatedAt > 0
      ? Math.round(obj.updatedAt)
      : base.updatedAt;
  const lastDaysUpdated =
    typeof obj.lastDaysUpdated === 'number' &&
    Number.isInteger(obj.lastDaysUpdated) &&
    obj.lastDaysUpdated >= 0 &&
    obj.lastDaysUpdated <= 280
      ? obj.lastDaysUpdated
      : 0;
  const lastFieldsUpdated =
    typeof obj.lastFieldsUpdated === 'number' &&
    Number.isInteger(obj.lastFieldsUpdated) &&
    obj.lastFieldsUpdated >= 0 &&
    obj.lastFieldsUpdated <= 1400
      ? obj.lastFieldsUpdated
      : 0;
  return {
    version: 1,
    enabled: obj.enabled === true,
    mergeMode,
    updatedAt,
    lastSyncAt,
    lastStatus,
    lastSummary: typeof obj.lastSummary === 'string' ? obj.lastSummary.slice(0, 240) : '',
    lastError:
      typeof obj.lastError === 'string' && obj.lastError.trim()
        ? obj.lastError.slice(0, 240)
        : null,
    lastDaysUpdated,
    lastFieldsUpdated,
  };
}

export function serializeWellnessSyncConfig(
  config: WellnessSyncConfig,
  updatedAt = Date.now()
): WellnessSyncConfig {
  const normalized = normalizeWellnessSyncConfig(config, updatedAt);
  return {
    version: 1,
    enabled: normalized.enabled,
    mergeMode: normalized.mergeMode,
    updatedAt: Math.max(1, Math.round(updatedAt)),
    lastSyncAt: normalized.lastSyncAt,
    lastStatus: normalized.lastStatus,
    lastSummary: normalized.lastSummary.slice(0, 240),
    lastError: normalized.lastError ? normalized.lastError.slice(0, 240) : null,
    lastDaysUpdated: normalized.lastDaysUpdated,
    lastFieldsUpdated: normalized.lastFieldsUpdated,
  };
}

function wellnessSyncRef(uid: string) {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  return doc(
    db,
    'users',
    uid,
    'workbooks',
    WORKBOOK_DOC_ID,
    INTEGRATIONS_SUBCOLLECTION,
    WELLNESS_SYNC_DOC_ID
  );
}

export async function fetchWellnessSyncConfig(
  uid: string
): Promise<WellnessSyncConfig | null> {
  if (!db) return null;
  const snap = await getDoc(wellnessSyncRef(uid));
  if (!snap.exists()) return null;
  return normalizeWellnessSyncConfig(snap.data());
}

export async function saveWellnessSyncConfig(
  uid: string,
  config: WellnessSyncConfig
): Promise<WellnessSyncConfig> {
  if (!db) {
    throw new Error('Cloud sync is not configured.');
  }
  const payload = serializeWellnessSyncConfig(config);
  await setDoc(wellnessSyncRef(uid), payload);
  return payload;
}

export function subscribeWellnessSyncConfig(
  uid: string,
  onRemote: (config: WellnessSyncConfig) => void,
  onError: (err: Error) => void
): Unsubscribe {
  if (!db) return () => {};
  return onSnapshot(
    wellnessSyncRef(uid),
    (snapshot) => {
      if (snapshot.metadata.hasPendingWrites) return;
      if (!snapshot.exists()) return;
      onRemote(normalizeWellnessSyncConfig(snapshot.data()));
    },
    (err) => onError(err)
  );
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
