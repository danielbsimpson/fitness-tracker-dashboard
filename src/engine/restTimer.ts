import type { ExerciseCategory, Phase } from './types';

export const MIN_REST_SEC = 10;
export const MAX_REST_SEC = 900;

/** RPE at or above this counts as a grinder that earns extra recovery. */
const HIGH_RPE = 9;

export interface RestContext {
  category: ExerciseCategory;
  phase: Phase;
  lastRpe?: number | null;
}

type RestTier = 'main' | 'compound' | 'accessory';

const REST_TIER: Record<ExerciseCategory, RestTier> = {
  Main: 'main',
  Compound: 'compound',
  Supplementary: 'compound',
  Isolation: 'accessory',
  Core: 'accessory',
};

const REST_SECONDS: Record<
  RestTier,
  { warmup: number; introduce: number; build: number; deload: number; highRpeBonus: number }
> = {
  main: { warmup: 90, introduce: 180, build: 210, deload: 120, highRpeBonus: 30 },
  compound: { warmup: 60, introduce: 90, build: 120, deload: 75, highRpeBonus: 15 },
  accessory: { warmup: 45, introduce: 60, build: 60, deload: 45, highRpeBonus: 15 },
};

export function getSmartRestSeconds({ category, phase, lastRpe }: RestContext): number {
  const tier = REST_SECONDS[REST_TIER[category]];
  const base =
    phase === 'Warm-up'
      ? tier.warmup
      : phase === 'Deload' || phase === 'Reassess'
        ? tier.deload
        : phase === 'Introduce'
          ? tier.introduce
          : tier.build;
  const isHighRpe = lastRpe !== undefined && lastRpe !== null && lastRpe >= HIGH_RPE;
  return isHighRpe ? base + tier.highRpeBonus : base;
}

/** A custom override always wins; otherwise fall back to the smart default. */
export function resolveRestSeconds(
  overrideSec: number | null | undefined,
  context: RestContext
): number {
  return overrideSec ?? getSmartRestSeconds(context);
}

export function clampRestSeconds(seconds: number): number {
  return Math.max(MIN_REST_SEC, Math.min(MAX_REST_SEC, Math.round(seconds)));
}
