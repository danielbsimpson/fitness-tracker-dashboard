import {
  DEFAULT_ASSUMPTIONS,
  WEEKS_ORDER,
  createDefaultExerciseConfigs,
  createDefaultTrainingState,
} from '../data/templateData';
import { exerciseOptions } from '../data/exerciseVariations';
import { sanitizeEquipmentLimits, sanitizeTargetOverride } from './gymRules';
import { normalizeTargetFinalReps } from './calculations';
import { clampRestSeconds } from './restTimer';
import { sanitizeSchedule } from './schedule';
import type {
  ExerciseSwapSelection,
  GymLocation,
  LoadMode,
  MultiBlockWorkbookState,
  NextTargetOverride,
  ScheduledVariationChange,
  SessionExerciseSwap,
  SessionLogInput,
  SetLogInput,
  TrainingBlock,
  TrainingState,
} from './types';

export const STORAGE_KEY = 'hybrid_training_12w_v1';
export const DEMO_BACKUP_KEY = 'hybrid_training_12w_real_stash_v1';
export const SETTINGS_KEY = 'hybrid_training_12w_prefs_v1';

export interface AppPreferences {
  autoStartRestTimer: boolean;
  timerSoundEnabled: boolean;
  hapticsEnabled: boolean;
  focusModeEnabled: boolean;
  onboardingDismissed: boolean;
}

export const DEFAULT_PREFS: AppPreferences = {
  autoStartRestTimer: true,
  timerSoundEnabled: true,
  hapticsEnabled: true,
  focusModeEnabled: false,
  onboardingDismissed: false,
};

export function normalizePreferences(raw: unknown): AppPreferences {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_PREFS };
  }
  const parsed = raw as Record<string, unknown>;
  const readBool = (key: keyof AppPreferences): boolean =>
    typeof parsed[key] === 'boolean' ? parsed[key] : DEFAULT_PREFS[key];
  return {
    autoStartRestTimer: readBool('autoStartRestTimer'),
    timerSoundEnabled: readBool('timerSoundEnabled'),
    hapticsEnabled: readBool('hapticsEnabled'),
    focusModeEnabled: readBool('focusModeEnabled'),
    onboardingDismissed: readBool('onboardingDismissed'),
  };
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return normalizePreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

const VALID_LOAD_MODES: LoadMode[] = ['Total', 'Per hand', 'Per side', 'Bodyweight'];
const VALID_GYMS: GymLocation[] = ['Apartment', 'Office'];

function normalizeSwapSelection(raw: unknown): ExerciseSwapSelection | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!VALID_LOAD_MODES.includes(obj.loadMode as LoadMode)) return null;
  const out: ExerciseSwapSelection = {
    loadMode: obj.loadMode as LoadMode,
    incrementLb:
      obj.incrementLb === null || typeof obj.incrementLb === 'number'
        ? obj.incrementLb
        : null,
  };
  if (obj.topLoadLb === null || (typeof obj.topLoadLb === 'number' && Number.isFinite(obj.topLoadLb))) {
    out.topLoadLb = obj.topLoadLb;
  }
  if (typeof obj.variationId === 'string' && obj.variationId.length > 0) {
    out.variationId = obj.variationId;
  }
  if (typeof obj.customName === 'string' && obj.customName.trim().length > 0) {
    out.customName = obj.customName.trim();
  }
  return out;
}

function normalizeSessionLogs(raw: unknown): TrainingState['sessionLogs'] {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: TrainingState['sessionLogs'] = {};
  for (const [key, val] of Object.entries(src)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    const normalized: SessionLogInput = {
      ...(typeof item.cardioSwap === 'string' && item.cardioSwap.trim()
        ? { cardioSwap: item.cardioSwap.trim() }
        : {}),
      ...(typeof item.plannedCardio === 'string' ? { plannedCardio: item.plannedCardio } : {}),
      ...(typeof item.planMin === 'number' && Number.isFinite(item.planMin)
        ? { planMin: item.planMin }
        : {}),
      actualMin:
        typeof item.actualMin === 'number' && Number.isFinite(item.actualMin)
          ? item.actualMin
          : null,
      actualMode: typeof item.actualMode === 'string' ? item.actualMode : '',
      avgHr:
        typeof item.avgHr === 'number' && Number.isFinite(item.avgHr)
          ? item.avgHr
          : null,
      hardMin:
        typeof item.hardMin === 'number' && Number.isFinite(item.hardMin)
          ? item.hardMin
          : null,
      status:
        item.status === 'In progress' || item.status === 'Done' || item.status === 'Skipped'
          ? item.status
          : '',
      notes: typeof item.notes === 'string' ? item.notes : '',
    };
    for (const field of ['startedAt','finishedAt'] as const) {
      const value = item[field];
      if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) normalized[field] = value;
    }
    if (typeof item.lastExercise === 'string') normalized.lastExercise = item.lastExercise;
    if (VALID_GYMS.includes(item.gymOverride as GymLocation)) {
      normalized.gymOverride = item.gymOverride as GymLocation;
    }
    if (item.exerciseSwaps && typeof item.exerciseSwaps === 'object') {
      const swaps: Record<string, SessionExerciseSwap> = {};
      for (const [slotId, rawSwap] of Object.entries(
        item.exerciseSwaps as Record<string, unknown>
      )) {
        const swapObj = rawSwap as Record<string, unknown> | null;
        if (!swapObj || (swapObj.kind !== 'session' && swapObj.kind !== 'history-lock')) {
          continue;
        }
        const sel = normalizeSwapSelection(swapObj);
        if (!sel) continue;
        swaps[slotId] = { kind: swapObj.kind, ...sel };
        if (typeof swapObj.limitedTopLoadLb === 'number' && Number.isFinite(swapObj.limitedTopLoadLb)) {
          swaps[slotId].limitedTopLoadLb = swapObj.limitedTopLoadLb;
        }
        if (swapObj.kind === 'session' && swapObj.autoGymSwap === true) {
          swaps[slotId].autoGymSwap = true;
        }
      }
      if (Object.keys(swaps).length > 0) {
        normalized.exerciseSwaps = swaps;
      }
    }
    if (Array.isArray(item.addedExercises)) {
      const seen = new Set<string>();
      normalized.addedExercises = item.addedExercises.flatMap(entry => {
        const id = entry?.optionId;
        if (!exerciseOptions.has(id) || seen.has(id)) return [];
        seen.add(id);
        return [{
          optionId: id,
          ...(Number.isFinite(entry.restSecOverride)
            ? { restSecOverride: clampRestSeconds(entry.restSecOverride) } : {}),
        }];
      });
    }
    if (item.addedSets && typeof item.addedSets === 'object') {
      const addedSets = Object.entries(item.addedSets as Record<string, unknown>).filter(
        (entry): entry is [string, number] => Number.isInteger(entry[1]) && Number(entry[1]) > 0
      );
      if (addedSets.length > 0) normalized.addedSets = Object.fromEntries(addedSets);
    }
    if (item.targetOverrides && typeof item.targetOverrides === 'object') {
      const overrides: Record<string, NextTargetOverride> = {};
      for (const [slotId, rawOverride] of Object.entries(
        item.targetOverrides as Record<string, unknown>
      )) {
        const sanitized = sanitizeTargetOverride(rawOverride);
        if (!sanitized) continue;
        overrides[slotId] = sanitized;
      }
      if (Object.keys(overrides).length > 0) {
        normalized.targetOverrides = overrides;
      }
    }
    out[key] = normalized;
  }
  return out;
}

function normalizeSetLogs(raw: unknown): TrainingState['setLogs'] {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: TrainingState['setLogs'] = {};
  for (const [key, val] of Object.entries(src)) {
    if (!val || typeof val !== 'object') continue;
    const item = val as Record<string, unknown>;
    const rpe =
      typeof item.rpe === 'number' && Number.isFinite(item.rpe) ? item.rpe : null;
    const normalized: SetLogInput = {
      actualLb:
        typeof item.actualLb === 'number' && Number.isFinite(item.actualLb)
          ? item.actualLb
          : null,
      actualReps:
        typeof item.actualReps === 'number' && Number.isFinite(item.actualReps)
          ? item.actualReps
          : null,
      rpe,
      notes: typeof item.notes === 'string' ? item.notes : '',
    };
    if (
      rpe !== null &&
      (item.rpeSource === 'confirmed' || item.rpeSource === 'estimated')
    ) {
      normalized.rpeSource = item.rpeSource;
    }
    out[key] = normalized;
  }
  return out;
}

export function hasUntouchedLegacyCardioDefaults(
  rawAssumptions: Partial<typeof DEFAULT_ASSUMPTIONS> | null | undefined
): boolean {
  if (!rawAssumptions || typeof rawAssumptions !== 'object') return false;
  const { baselineRhr, rhrAspiration, longTermRhrTarget } = rawAssumptions;
  const hasAnyLegacyKey =
    baselineRhr !== undefined ||
    rhrAspiration !== undefined ||
    longTermRhrTarget !== undefined;
  if (!hasAnyLegacyKey) return false;
  return (
    (baselineRhr === undefined || baselineRhr === 67) &&
    (rhrAspiration === undefined || rhrAspiration === 60) &&
    (longTermRhrTarget === undefined || longTermRhrTarget === 52)
  );
}

export function validateAndNormalizeState(raw: unknown): TrainingState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !obj.assumptions || typeof obj.assumptions !== 'object') {
    return null;
  }

  const defaults = createDefaultTrainingState();
  const rawAssumptions = obj.assumptions as Partial<typeof DEFAULT_ASSUMPTIONS>;
  const migratedAssumptions: Partial<typeof DEFAULT_ASSUMPTIONS> =
    hasUntouchedLegacyCardioDefaults(rawAssumptions)
      ? {
          ...rawAssumptions,
          baselineRhr: DEFAULT_ASSUMPTIONS.baselineRhr,
          rhrAspiration: DEFAULT_ASSUMPTIONS.rhrAspiration,
          longTermRhrTarget: DEFAULT_ASSUMPTIONS.longTermRhrTarget,
          ...(rawAssumptions.longTermVo2Target === undefined ||
          rawAssumptions.longTermVo2Target === 54
            ? { longTermVo2Target: DEFAULT_ASSUMPTIONS.longTermVo2Target }
            : {}),
        }
      : rawAssumptions;
  const assumptions = {
    ...DEFAULT_ASSUMPTIONS,
    ...migratedAssumptions,
    ...sanitizeSchedule(rawAssumptions),
    ...sanitizeEquipmentLimits(rawAssumptions),
  };

  const defaultConfigs = createDefaultExerciseConfigs();
  const rawConfigs =
    obj.exerciseConfigs && typeof obj.exerciseConfigs === 'object'
      ? (obj.exerciseConfigs as Record<string, unknown>)
      : {};
  const exerciseConfigs = { ...defaultConfigs };
  for (const key of Object.keys(defaultConfigs)) {
    const candidate = rawConfigs[key] as Partial<(typeof defaultConfigs)[string]> | undefined;
    if (candidate && typeof candidate === 'object') {
      const scheduledChanges: ScheduledVariationChange[] = [];
      if (Array.isArray(candidate.scheduledChanges)) {
        for (const rawCh of candidate.scheduledChanges) {
          const chObj = rawCh as unknown as Record<string, unknown> | null;
          if (!chObj || typeof chObj.fromWeek !== 'number' || !Number.isFinite(chObj.fromWeek)) {
            continue;
          }
          const sel = normalizeSwapSelection(chObj);
          if (!sel) continue;
          scheduledChanges.push({ fromWeek: chObj.fromWeek, ...sel });
        }
        scheduledChanges.sort((a, b) => a.fromWeek - b.fromWeek);
      }

      exerciseConfigs[key] = {
        loadMode: candidate.loadMode ?? defaultConfigs[key].loadMode,
        topLoadLb:
          candidate.topLoadLb === null || typeof candidate.topLoadLb === 'number'
            ? candidate.topLoadLb
            : defaultConfigs[key].topLoadLb,
        incrementLb:
          candidate.incrementLb === null || typeof candidate.incrementLb === 'number'
            ? candidate.incrementLb
            : defaultConfigs[key].incrementLb,
        ratios:
          Array.isArray(candidate.ratios) && candidate.ratios.length >= 3
            ? candidate.ratios.map((n) => Number(n))
            : defaultConfigs[key].ratios,
        ...(typeof candidate.selectedVariationId === 'string' && candidate.selectedVariationId.length > 0
          ? { selectedVariationId: candidate.selectedVariationId }
          : {}),
        ...(typeof candidate.customVariationName === 'string' && candidate.customVariationName.trim().length > 0
          ? { customVariationName: candidate.customVariationName.trim() }
          : {}),
        ...(scheduledChanges.length > 0 ? { scheduledChanges } : {}),
        ...(typeof candidate.restSecOverride === 'number' && Number.isFinite(candidate.restSecOverride)
          ? { restSecOverride: clampRestSeconds(candidate.restSecOverride) }
          : {}),
        ...(normalizeTargetFinalReps(candidate.targetFinalReps) !== undefined
          ? { targetFinalReps: normalizeTargetFinalReps(candidate.targetFinalReps) }
          : {}),
      };
    }
  }

  const sessionLogs: TrainingState['sessionLogs'] =
    obj.sessionLogs && typeof obj.sessionLogs === 'object'
      ? normalizeSessionLogs(obj.sessionLogs)
      : defaults.sessionLogs;
  const setLogs: TrainingState['setLogs'] =
    obj.setLogs && typeof obj.setLogs === 'object'
      ? normalizeSetLogs(obj.setLogs)
      : defaults.setLogs;

  // Migrate unambiguous legacy 'chest-supported-row' (old default was Total; new default is Per hand)
  const rawRowCfg = rawConfigs['chest-supported-row'] as Record<string, unknown> | undefined;
  const isLegacyRowConfig =
    rawRowCfg &&
    rawRowCfg.loadMode === 'Total' &&
    !rawRowCfg.selectedVariationId &&
    !(typeof rawRowCfg.customVariationName === 'string' && rawRowCfg.customVariationName.trim());
  if (isLegacyRowConfig) {
    for (const w of WEEKS_ORDER) {
      const sk = `w${w}-Wednesday`;
      if (sessionLogs[sk]?.exerciseSwaps?.['chest-supported-row']) continue;
      let hasSetData = false;
      for (let s = 1; s <= 4; s++) {
        const sl = setLogs[`w${w}-chest-supported-row-s${s}`];
        if (sl && (sl.actualLb !== null || sl.actualReps !== null || sl.rpe !== null)) {
          hasSetData = true;
          break;
        }
      }
      if (hasSetData) {
        const existing = sessionLogs[sk] ?? {
          actualMin: null,
          actualMode: '',
          avgHr: null,
          hardMin: null,
          status: '',
          notes: '',
        };
        sessionLogs[sk] = {
          ...existing,
          exerciseSwaps: {
            ...(existing.exerciseSwaps ?? {}),
            'chest-supported-row': {
              kind: 'history-lock',
              customName: 'Chest-supported row',
              loadMode: 'Total',
              incrementLb:
                typeof rawRowCfg.incrementLb === 'number' ? rawRowCfg.incrementLb : 5,
              topLoadLb:
                typeof rawRowCfg.topLoadLb === 'number' ? rawRowCfg.topLoadLb : null,
            },
          },
        };
      }
    }
  }

  return {
    version: 1,
    assumptions,
    exerciseConfigs,
    sessionLogs,
    setLogs,
    exerciseNotes:
      obj.exerciseNotes && typeof obj.exerciseNotes === 'object'
        ? (obj.exerciseNotes as TrainingState['exerciseNotes'])
        : defaults.exerciseNotes,
    garminDaily:
      obj.garminDaily && typeof obj.garminDaily === 'object'
        ? (obj.garminDaily as TrainingState['garminDaily'])
        : defaults.garminDaily,
    treadmillTests:
      obj.treadmillTests && typeof obj.treadmillTests === 'object'
        ? (obj.treadmillTests as TrainingState['treadmillTests'])
        : defaults.treadmillTests,
  };
}

export function loadTrainingState(): TrainingState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultTrainingState();
    const parsed = JSON.parse(raw);
    return validateAndNormalizeState(parsed) ?? createDefaultTrainingState();
  } catch {
    return createDefaultTrainingState();
  }
}

export function saveTrainingState(state: TrainingState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportStateAsJson(state: TrainingState): void {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(state, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hybrid-training-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedJson(text: string): TrainingState {
  const parsed = JSON.parse(text);
  const validated = validateAndNormalizeState(parsed);
  if (!validated) {
    throw new Error('Invalid backup file format. Expected a Dan\'s Fitness JSON backup.');
  }
  return validated;
}

export function stashRealStateForDemo(state: TrainingState): void {
  try {
    localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function popRealStateAfterDemo(): TrainingState | null {
  try {
    const raw = localStorage.getItem(DEMO_BACKUP_KEY);
    if (!raw) return null;
    localStorage.removeItem(DEMO_BACKUP_KEY);
    return validateAndNormalizeState(JSON.parse(raw));
  } catch {
    return null;
  }
}

const VALID_BLOCK_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;

export function makeInitialTrainingBlock(
  state: TrainingState,
  now = Date.now()
): TrainingBlock {
  return {
    id: 'block-1',
    blockNumber: 1,
    name: 'Block 1',
    createdAt: now,
    updatedAt: now,
    state,
  };
}

export function validateAndNormalizeMultiBlockState(
  raw: unknown,
  now = Date.now()
): MultiBlockWorkbookState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (obj.version === 2 && Array.isArray(obj.blocks)) {
    const seenIds = new Set<string>();
    const blocks: TrainingBlock[] = [];
    for (const candidate of obj.blocks) {
      if (!candidate || typeof candidate !== 'object') continue;
      const b = candidate as Record<string, unknown>;
      const id =
        typeof b.id === 'string' && VALID_BLOCK_ID_RE.test(b.id)
          ? b.id
          : null;
      if (!id || seenIds.has(id)) continue;
      const normalizedState = validateAndNormalizeState(b.state);
      if (!normalizedState) continue;
      seenIds.add(id);
      const blockNumber =
        typeof b.blockNumber === 'number' &&
        Number.isInteger(b.blockNumber) &&
        b.blockNumber >= 1 &&
        b.blockNumber <= 100
          ? b.blockNumber
          : blocks.length + 1;
      const rawName = typeof b.name === 'string' ? b.name.trim() : '';
      const name = rawName ? rawName.slice(0, 80) : `Block ${blockNumber}`;
      const createdAt =
        typeof b.createdAt === 'number' && Number.isFinite(b.createdAt) && b.createdAt > 0
          ? Math.round(b.createdAt)
          : now;
      const updatedAt =
        typeof b.updatedAt === 'number' && Number.isFinite(b.updatedAt) && b.updatedAt > 0
          ? Math.round(b.updatedAt)
          : createdAt;
      if (blockNumber > 1) normalizedState.assumptions.laterBlock = true;
      blocks.push({
        id,
        blockNumber,
        name,
        createdAt,
        updatedAt,
        state: normalizedState,
      });
    }
    if (blocks.length === 0) return null;
    blocks.sort((a, b) => a.blockNumber - b.blockNumber);
    const activeBlockId =
      typeof obj.activeBlockId === 'string' && blocks.some((b) => b.id === obj.activeBlockId)
        ? obj.activeBlockId
        : blocks[blocks.length - 1].id;
    return {
      version: 2,
      activeBlockId,
      blocks,
    };
  }

  // Legacy v1 single-block migration
  const legacyState = validateAndNormalizeState(raw);
  if (!legacyState) return null;
  return {
    version: 2,
    activeBlockId: 'block-1',
    blocks: [makeInitialTrainingBlock(legacyState, now)],
  };
}

function createDefaultStore(): MultiBlockWorkbookState {
  return {
    version: 2,
    activeBlockId: 'block-1',
    blocks: [makeInitialTrainingBlock(createDefaultTrainingState())],
  };
}

export function loadWorkbookStore(): MultiBlockWorkbookState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultStore();
    const parsed = JSON.parse(raw);
    return validateAndNormalizeMultiBlockState(parsed) ?? createDefaultStore();
  } catch {
    return createDefaultStore();
  }
}

export function saveWorkbookStore(store: MultiBlockWorkbookState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function exportWorkbookStoreAsJson(store: MultiBlockWorkbookState): void {
  const today = new Date();
  const dateStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const blob = new Blob([JSON.stringify(store, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hybrid-training-backup-${dateStr}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedWorkbookJson(text: string): MultiBlockWorkbookState {
  const parsed = JSON.parse(text);
  const validated = validateAndNormalizeMultiBlockState(parsed);
  if (!validated) {
    throw new Error("Invalid backup file format. Expected a Dan's Fitness JSON backup.");
  }
  return validated;
}

export function stashRealWorkbookForDemo(store: MultiBlockWorkbookState): void {
  try {
    localStorage.setItem(DEMO_BACKUP_KEY, JSON.stringify(store));
  } catch {
    // ignore
  }
}

export function popRealWorkbookAfterDemo(): MultiBlockWorkbookState | null {
  try {
    const raw = localStorage.getItem(DEMO_BACKUP_KEY);
    if (!raw) return null;
    localStorage.removeItem(DEMO_BACKUP_KEY);
    return validateAndNormalizeMultiBlockState(JSON.parse(raw));
  } catch {
    return null;
  }
}
