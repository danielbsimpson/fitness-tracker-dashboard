import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  preferredScrollBehavior,
  prefersReducedMotion,
  triggerHaptic,
} from '../feedback';

function stubMediaAndVibrate({
  reducedMotion,
  vibrate,
}: {
  reducedMotion?: boolean;
  vibrate?: (pattern: number | number[]) => boolean;
}) {
  vi.stubGlobal(
    'window',
    reducedMotion === undefined
      ? {}
      : {
          matchMedia: (query: string) => ({
            matches: query === '(prefers-reduced-motion: reduce)' ? reducedMotion : false,
          }),
        }
  );
  vi.stubGlobal('navigator', vibrate ? { vibrate } : {});
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reduced-motion and haptic feedback utilities', () => {
  it('detects prefers-reduced-motion safely across supported and missing APIs', () => {
    stubMediaAndVibrate({ reducedMotion: true });
    expect(prefersReducedMotion()).toBe(true);
    expect(preferredScrollBehavior()).toBe('auto');

    stubMediaAndVibrate({ reducedMotion: false });
    expect(prefersReducedMotion()).toBe(false);
    expect(preferredScrollBehavior()).toBe('smooth');

    vi.stubGlobal('window', {});
    expect(prefersReducedMotion()).toBe(false);
    expect(preferredScrollBehavior()).toBe('smooth');

    vi.stubGlobal('window', {
      matchMedia: () => {
        throw new Error('not supported');
      },
    });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('triggers distinct haptic patterns when enabled and reduced motion is off', () => {
    const vibrate = vi.fn((_pattern: number | number[]) => true);
    stubMediaAndVibrate({ reducedMotion: false, vibrate });

    expect(triggerHaptic('tap', true)).toBe(true);
    expect(triggerHaptic('complete', true)).toBe(true);
    expect(triggerHaptic('milestone', true)).toBe(true);

    expect(vibrate).toHaveBeenCalledTimes(3);
    const patterns = vibrate.mock.calls.map((c) => JSON.stringify(c[0]));
    expect(new Set(patterns).size).toBe(3);
  });

  it('suppresses haptics when disabled or when reduced motion is active', () => {
    const vibrate = vi.fn((_pattern: number | number[]) => true);
    stubMediaAndVibrate({ reducedMotion: false, vibrate });
    expect(triggerHaptic('complete', false)).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();

    stubMediaAndVibrate({ reducedMotion: true, vibrate });
    expect(triggerHaptic('complete', true)).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('degrades cleanly when navigator.vibrate is absent or throws', () => {
    stubMediaAndVibrate({ reducedMotion: false });
    expect(triggerHaptic('tap', true)).toBe(false);

    stubMediaAndVibrate({
      reducedMotion: false,
      vibrate: () => {
        throw new Error('blocked');
      },
    });
    expect(() => triggerHaptic('complete', true)).not.toThrow();
    expect(triggerHaptic('complete', true)).toBe(false);
  });
});
