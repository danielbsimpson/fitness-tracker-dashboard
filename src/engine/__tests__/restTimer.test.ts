import { restoreRest } from '../../hooks/useTimers';
import { describe, expect, it } from 'vitest';
import { createDefaultTrainingState } from '../../data/templateData';
import { getSmartRestSeconds, resolveRestSeconds } from '../restTimer';
import { validateAndNormalizeState } from '../storage';

describe('Smart rest durations', () => {
  it('rests longest on main lifts and shortest on isolation/core in working weeks', () => {
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Introduce' })).toBe(180);
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Build' })).toBe(210);
    expect(getSmartRestSeconds({ category: 'Compound', phase: 'Introduce' })).toBe(90);
    expect(getSmartRestSeconds({ category: 'Supplementary', phase: 'Build' })).toBe(120);
    expect(getSmartRestSeconds({ category: 'Isolation', phase: 'Build' })).toBe(60);
    expect(getSmartRestSeconds({ category: 'Core', phase: 'Introduce' })).toBe(60);
  });

  it('scales every category shorter in Warm-up, Deload, and Reassess weeks', () => {
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Warm-up' })).toBe(90);
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Deload' })).toBe(120);
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Reassess' })).toBe(120);
    expect(getSmartRestSeconds({ category: 'Compound', phase: 'Warm-up' })).toBe(60);
    expect(getSmartRestSeconds({ category: 'Supplementary', phase: 'Deload' })).toBe(75);
    expect(getSmartRestSeconds({ category: 'Core', phase: 'Deload' })).toBe(45);
  });

  it('adds a little extra rest only after a high-RPE set', () => {
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Build', lastRpe: 8 })).toBe(210);
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Build', lastRpe: 9 })).toBe(240);
    expect(getSmartRestSeconds({ category: 'Isolation', phase: 'Build', lastRpe: 9.5 })).toBe(75);
    expect(getSmartRestSeconds({ category: 'Main', phase: 'Build', lastRpe: null })).toBe(210);
  });

  it('prefers a custom override over the smart default, even after a high-RPE set', () => {
    const ctx = { category: 'Main', phase: 'Build', lastRpe: 9.5 } as const;
    expect(resolveRestSeconds(150, ctx)).toBe(150);
    expect(resolveRestSeconds(undefined, ctx)).toBe(240);
  });
});

describe('Rest override persistence', () => {
  it('survives a save/load round trip and drops invalid values', () => {
    const state = createDefaultTrainingState();
    state.exerciseConfigs['bench-press'].restSecOverride = 150;
    const raw = JSON.parse(JSON.stringify(state));
    raw.exerciseConfigs['deadlift'].restSecOverride = 'soon';
    raw.exerciseConfigs['back-squat'].restSecOverride = 99999;

    const restored = validateAndNormalizeState(raw)!;
    expect(restored.exerciseConfigs['bench-press'].restSecOverride).toBe(150);
    expect('restSecOverride' in restored.exerciseConfigs['deadlift']).toBe(false);
    expect(restored.exerciseConfigs['back-squat'].restSecOverride).toBe(900);
  });
});

it('resumes a live rest by deadline and never replays an expired timer', () => {
  const saved = {
    running: true,
    endAtMs: 92000,
    remainingSec: 90,
    totalSec: 90,
    baseSec: 90,
    label: 'Bench rest',
    ownerKey: 'bench',
  };
  expect(restoreRest(saved, 42000)).toMatchObject({
    running: true,
    remainingSec: 50,
    ownerKey: 'bench',
  });
  expect(restoreRest(saved, 93000).running).toBe(false);
  expect(
    restoreRest({ ...saved, running: false, endAtMs: null, remainingSec: 32 }, 93000).remainingSec
  ).toBe(32);
  expect(restoreRest({}, 42000).running).toBe(false);
});
