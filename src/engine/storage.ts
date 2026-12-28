import {
  DEFAULT_ASSUMPTIONS,
  createDefaultExerciseConfigs,
  createDefaultTrainingState,
} from '../data/templateData';
import type { TrainingState } from './types';

export const STORAGE_KEY = 'hybrid_training_12w_v1';
export const DEMO_BACKUP_KEY = 'hybrid_training_12w_real_stash_v1';
export const SETTINGS_KEY = 'hybrid_training_12w_prefs_v1';

export interface AppPreferences {
  autoStartRestTimer: boolean;
  timerSoundEnabled: boolean;
}

export const DEFAULT_PREFS: AppPreferences = {
  autoStartRestTimer: true,
  timerSoundEnabled: true,
};

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      autoStartRestTimer:
        typeof parsed.autoStartRestTimer === 'boolean'
          ? parsed.autoStartRestTimer
          : DEFAULT_PREFS.autoStartRestTimer,
      timerSoundEnabled:
        typeof parsed.timerSoundEnabled === 'boolean'
          ? parsed.timerSoundEnabled
          : DEFAULT_PREFS.timerSoundEnabled,
    };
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

export function validateAndNormalizeState(raw: unknown): TrainingState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1 || !obj.assumptions || typeof obj.assumptions !== 'object') {
    return null;
  }

  const defaults = createDefaultTrainingState();
  const assumptions = {
    ...DEFAULT_ASSUMPTIONS,
    ...(obj.assumptions as Partial<typeof DEFAULT_ASSUMPTIONS>),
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
      };
    }
  }

  return {
    version: 1,
    assumptions,
    exerciseConfigs,
    sessionLogs:
      obj.sessionLogs && typeof obj.sessionLogs === 'object'
        ? (obj.sessionLogs as TrainingState['sessionLogs'])
        : defaults.sessionLogs,
    setLogs:
      obj.setLogs && typeof obj.setLogs === 'object'
        ? (obj.setLogs as TrainingState['setLogs'])
        : defaults.setLogs,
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
    throw new Error('Invalid backup file format. Expected a Hybrid 12 JSON backup.');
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
