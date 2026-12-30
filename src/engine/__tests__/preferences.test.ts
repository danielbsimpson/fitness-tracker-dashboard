import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PREFS,
  DEMO_BACKUP_KEY,
  SETTINGS_KEY,
  STORAGE_KEY,
  loadPreferences,
  normalizePreferences,
  savePreferences,
} from '../storage';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    api: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('local feedback and display preferences', () => {
  it('returns default preferences when storage is empty', () => {
    const mem = createMemoryStorage();
    vi.stubGlobal('localStorage', mem.api);

    expect(DEFAULT_PREFS).toEqual({
      autoStartRestTimer: true,
      timerSoundEnabled: true,
      hapticsEnabled: true,
      focusModeEnabled: false,
      onboardingDismissed: false,
    });
    expect(loadPreferences()).toEqual(DEFAULT_PREFS);
  });

  it('round-trips all preferences offline without touching workbook or demo backup keys', () => {
    const mem = createMemoryStorage({
      [STORAGE_KEY]: '{"workbook":true}',
      [DEMO_BACKUP_KEY]: '{"backup":true}',
    });
    vi.stubGlobal('localStorage', mem.api);

    const updated = {
      autoStartRestTimer: false,
      timerSoundEnabled: false,
      hapticsEnabled: false,
      focusModeEnabled: true,
      onboardingDismissed: true,
    };
    savePreferences(updated);

    expect(loadPreferences()).toEqual(updated);
    expect(mem.store.get(STORAGE_KEY)).toBe('{"workbook":true}');
    expect(mem.store.get(DEMO_BACKUP_KEY)).toBe('{"backup":true}');
  });

  it('migrates legacy 2-field preference payloads while preserving saved values', () => {
    const mem = createMemoryStorage({
      [SETTINGS_KEY]: JSON.stringify({
        autoStartRestTimer: false,
        timerSoundEnabled: false,
      }),
    });
    vi.stubGlobal('localStorage', mem.api);

    expect(loadPreferences()).toEqual({
      autoStartRestTimer: false,
      timerSoundEnabled: false,
      hapticsEnabled: true,
      focusModeEnabled: false,
      onboardingDismissed: false,
    });
  });

  it('falls back safely per-field for corrupt, non-object, or wrong-typed payloads', () => {
    const corrupt = createMemoryStorage({ [SETTINGS_KEY]: '{not-json' });
    vi.stubGlobal('localStorage', corrupt.api);
    expect(loadPreferences()).toEqual(DEFAULT_PREFS);

    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFS);
    expect(normalizePreferences([])).toEqual(DEFAULT_PREFS);
    expect(normalizePreferences('text')).toEqual(DEFAULT_PREFS);
    expect(
      normalizePreferences({
        autoStartRestTimer: 'no',
        timerSoundEnabled: false,
        hapticsEnabled: 1,
        focusModeEnabled: true,
        onboardingDismissed: null,
      })
    ).toEqual({
      autoStartRestTimer: true,
      timerSoundEnabled: false,
      hapticsEnabled: true,
      focusModeEnabled: true,
      onboardingDismissed: false,
    });
  });

  it('degrades cleanly when localStorage throws in privacy or quota-restricted modes', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    });

    expect(loadPreferences()).toEqual(DEFAULT_PREFS);
    expect(() =>
      savePreferences({
        ...DEFAULT_PREFS,
        focusModeEnabled: true,
      })
    ).not.toThrow();
  });
});
