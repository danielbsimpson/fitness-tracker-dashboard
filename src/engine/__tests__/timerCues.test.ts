import { describe, expect, it } from 'vitest';
import { createCountdownCue, isCountdownWarning } from '../timerCues';

/** Feeds a tick sequence through one cue tracker and reports when it dinged. */
function dingsFor(ticks: number[]): number[] {
  const cue = createCountdownCue();
  return ticks.filter((remaining) => cue.shouldDing(remaining));
}

describe('Timer countdown warnings', () => {
  it('flashes only while running with 10 to 1 seconds left', () => {
    expect(isCountdownWarning(true, 11)).toBe(false);
    expect(isCountdownWarning(true, 10)).toBe(true);
    expect(isCountdownWarning(true, 1)).toBe(true);
    expect(isCountdownWarning(true, 0)).toBe(false);
    expect(isCountdownWarning(false, 5)).toBe(false);
  });

  it('dings once each at 4, 3, 2, and 1 even when ticks repeat within a second', () => {
    expect(dingsFor([5, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2, 2, 2, 1, 1, 1, 1, 0])).toEqual([4, 3, 2, 1]);
  });

  it('does not repeat a ding when paused and resumed inside the same second', () => {
    const cue = createCountdownCue();
    expect(cue.shouldDing(2)).toBe(true);
    // paused here, then resumed with 2 seconds still on the clock
    expect(cue.shouldDing(2)).toBe(false);
    expect(cue.shouldDing(1)).toBe(true);
  });

  it('dings again after time is added back or the next step begins', () => {
    expect(dingsFor([3, 2, 17, 4, 3, 2, 1])).toEqual([3, 2, 4, 3, 2, 1]);
  });

  it('dings once for the current second when a throttled tab skips ahead', () => {
    expect(dingsFor([9, 2, 2, 0])).toEqual([2]);
  });
});
it('keeps one cue sequence when the same timer is displayed again after navigation', () => {
  const cue = createCountdownCue();
  for (const seconds of [4, 3, 2, 1]) {
    expect(cue.shouldDing(seconds)).toBe(true);
    expect(cue.shouldDing(seconds)).toBe(false);
  }
});
