import { DEFAULT_ASSUMPTIONS } from '../data/templateData';
import type {
  ComputedSetLog,
  GlobalAssumptions,
  GymLocation,
  LoadMode,
  NoRackLift,
} from './types';

type NoRackLimits = Pick<GlobalAssumptions, 'noRackPressLimitLb' | 'noRackSquatLimitLb'>;

const BAR_WEIGHT_LB = 45;

export function isVariationAvailableAtGym(
  gymFit: 'Apartment' | 'Office' | 'Both',
  gym: GymLocation
): boolean {
  return gymFit === 'Both' || gymFit === gym;
}

export function getApartmentDbRackWarning(
  gym: GymLocation,
  loadMode: LoadMode,
  equipment: string,
  name: string,
  planTopLb: number | null,
  sets?: ComputedSetLog[]
): string | null {
  if (gym !== 'Apartment' || loadMode === 'Bodyweight') return null;
  const isDbOrKb =
    loadMode === 'Per hand' ||
    /dumbbell|\bdb\b|kettlebell|\bkb\b/i.test(`${equipment} ${name}`);
  if (!isDbOrKb) return null;

  const isKb = /kettlebell|\bkb\b/i.test(`${equipment} ${name}`);
  const maxSetLb = sets
    ? sets.reduce<number | null>((acc, s) => {
        if (!s.planActive || s.planLb === null || !Number.isFinite(s.planLb)) return acc;
        return acc === null || s.planLb > acc ? s.planLb : acc;
      }, null)
    : null;
  const refLb =
    planTopLb !== null && Number.isFinite(planTopLb) ? planTopLb : maxSetLb;
  if (refLb === null) return null;

  if (isKb) {
    if (refLb > 50) {
      return `Apartment kettlebells max out at 50 lb (planned ${refLb} lb). Build reps at 50 lb, switch to B-stance/single-leg, or swap to Smith.`;
    }
    return null;
  }

  if (refLb > 50 && refLb < 75) {
    return `Apartment DB rack gap (55–70 lb missing; planned ${refLb} lb). Cap at 50 lb & build reps, jump to 75 lb, or swap to B-stance / Smith.`;
  }
  if (refLb > 75) {
    return `Apartment DBs max out at 75 lb (planned ${refLb} lb). Build reps at 75 lb, slow the tempo, or swap to Smith machine.`;
  }
  return null;
}

/** The total bar weight a lift is limited to at this gym, or null when no limit applies. */
export function getNoRackLimitLb(
  lift: NoRackLift | undefined,
  gym: GymLocation,
  limits: NoRackLimits
): number | null {
  if (!lift || gym !== 'Apartment') return null;
  return lift === 'press' ? limits.noRackPressLimitLb : limits.noRackSquatLimitLb;
}

const isLoggedBySide = (loadMode: LoadMode) =>
  loadMode === 'Per side' || loadMode === 'Per hand';

/** A total bar weight as this load mode logs it: all of it, or the plates on one side. */
function asLoggedLb(totalLb: number, loadMode: LoadMode): number {
  return isLoggedBySide(loadMode) ? Math.max(0, (totalLb - BAR_WEIGHT_LB) / 2) : totalLb;
}

/** The heaviest weight within a total-bar limit that can be built in steps of `incrementLb`. */
export function heaviestLoadableLb(
  limitLb: number | null,
  loadMode: LoadMode,
  incrementLb: number | null
): number | null {
  if (limitLb === null) return null;
  const loggedLb = asLoggedLb(limitLb, loadMode);
  if (!incrementLb || incrementLb <= 0) return loggedLb;
  const loadable = Math.floor(loggedLb / incrementLb) * incrementLb;
  return loadable > 0 ? loadable : loggedLb;
}

export function getNoRackNote(atLimit: boolean): string {
  const note = 'No safety bars: stop a couple of reps before failure.';
  return atLimit
    ? `${note} You are at your weight limit, so add reps, not weight.`
    : note;
}

export function getNoRackWarning(
  limitLb: number | null,
  loadMode: LoadMode,
  actualLb: number | null
): string | null {
  if (limitLb === null || actualLb === null || actualLb <= asLoggedLb(limitLb, loadMode)) {
    return null;
  }
  const lifted = isLoggedBySide(loadMode)
    ? `${actualLb} lb ${loadMode.toLowerCase()} plus the bar`
    : `${actualLb} lb`;
  return `${lifted} is over your ${limitLb} lb limit for lifting without safety bars.`;
}

/** Falls back to the default limits when saved or imported data has none that make sense. */
export function sanitizeNoRackLimits(raw: Partial<NoRackLimits>): NoRackLimits {
  const valid = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
  return {
    noRackPressLimitLb: valid(raw.noRackPressLimitLb, DEFAULT_ASSUMPTIONS.noRackPressLimitLb),
    noRackSquatLimitLb: valid(raw.noRackSquatLimitLb, DEFAULT_ASSUMPTIONS.noRackSquatLimitLb),
  };
}
