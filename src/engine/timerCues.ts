/** Seconds before zero during which a running timer flashes. */
const FLASH_WINDOW_SEC = 10;
/** Seconds before zero that each get a soft ding. */
const DING_WINDOW_SEC = 4;

export function isCountdownWarning(running: boolean, remainingSec: number): boolean {
  return running && remainingSec >= 1 && remainingSec <= FLASH_WINDOW_SEC;
}

export interface CountdownCue {
  /** Call on every tick; true exactly once per final second of a countdown. */
  shouldDing: (remainingSec: number) => boolean;
}

/**
 * Remembers the last second that dinged, so sub-second ticks and
 * pause/resume within the same second never ding twice.
 */
export function createCountdownCue(): CountdownCue {
  let lastDing: number | null = null;
  return {
    shouldDing(remainingSec) {
      if (remainingSec > DING_WINDOW_SEC || remainingSec < 1) {
        lastDing = null;
        return false;
      }
      if (remainingSec === lastDing) return false;
      lastDing = remainingSec;
      return true;
    },
  };
}
