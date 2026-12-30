export type HapticKind = 'tap' | 'complete' | 'milestone';

const HAPTIC_PATTERNS: Record<HapticKind, number | number[]> = {
  tap: 12,
  complete: [24, 40, 24],
  milestone: [30, 45, 30, 45, 45],
};

export function prefersReducedMotion(): boolean {
  try {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}

export function triggerHaptic(kind: HapticKind, enabled: boolean): boolean {
  if (!enabled || prefersReducedMotion()) return false;
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return false;
    }
    return navigator.vibrate(HAPTIC_PATTERNS[kind]) !== false;
  } catch {
    return false;
  }
}

export function preferredScrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
