import { DEFAULT_ASSUMPTIONS } from '../data/templateData';
import type {
  ComputedSetLog,
  GlobalAssumptions,
  GymLocation,
  LoadMode,
  NextTargetOverride,
  NoRackLift,
} from './types';

type EquipmentLimits = Pick<GlobalAssumptions, 'noRackPressLimitLb' | 'noRackSquatLimitLb'> &
  Partial<Pick<GlobalAssumptions, 'pulleyLimitLb'>>;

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
  sets?: ComputedSetLog[],
  pulleyLimitLb = DEFAULT_ASSUMPTIONS.pulleyLimitLb
): string | null {
  if (gym !== 'Apartment' || loadMode === 'Bodyweight') return null;

  const maxSetLb = sets
    ? sets.reduce<number | null>((acc, s) => {
        if (!s.planActive || s.planLb === null || !Number.isFinite(s.planLb)) return acc;
        return acc === null || s.planLb > acc ? s.planLb : acc;
      }, null)
    : null;
  const maxActualLb = sets
    ? sets.reduce<number | null>((acc, s) => {
        if (!s.planActive || s.actualLb === null || !Number.isFinite(s.actualLb)) return acc;
        return acc === null || s.actualLb > acc ? s.actualLb : acc;
      }, null)
    : null;
  const refLb =
    planTopLb !== null && Number.isFinite(planTopLb) ? planTopLb : maxSetLb;

  if (isApartmentPulley(gym, loadMode, equipment, name)) {
    if (maxActualLb !== null && maxActualLb > pulleyLimitLb) {
      return `Single-pulley planning limit is ${pulleyLimitLb} lb (logged ${maxActualLb} lb). Keep loads ≤ ${pulleyLimitLb} lb and add reps or slow tempo instead.`;
    }
    if (refLb !== null && refLb > pulleyLimitLb) {
      return `Single-pulley planning limit is ${pulleyLimitLb} lb (planned ${refLb} lb). Build reps at ${pulleyLimitLb} lb or slow tempo instead.`;
    }
    return null;
  }

  const isDbOrKb =
    loadMode === 'Per hand' ||
    /dumbbell|\bdb\b|kettlebell|\bkb\b/i.test(`${equipment} ${name}`);
  if (!isDbOrKb) return null;

  const isKb = /kettlebell|\bkb\b/i.test(`${equipment} ${name}`);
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
  limits: EquipmentLimits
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
export function sanitizeEquipmentLimits(raw: Partial<EquipmentLimits>): EquipmentLimits {
  const valid = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
  return {
    pulleyLimitLb: valid(raw.pulleyLimitLb, DEFAULT_ASSUMPTIONS.pulleyLimitLb),
    noRackPressLimitLb: valid(raw.noRackPressLimitLb, DEFAULT_ASSUMPTIONS.noRackPressLimitLb),
    noRackSquatLimitLb: valid(raw.noRackSquatLimitLb, DEFAULT_ASSUMPTIONS.noRackSquatLimitLb),
  };
}

export const APT_KB_MAX_LB = 50;
export const APT_DB_GAP_LOW_LB = 50;
export const APT_DB_MAX_LB = 75;


export interface EquipmentCapInfo {
  kind: 'none' | 'no-rack' | 'apt-kb' | 'apt-db' | 'apt-pulley';
  limitLb: number | null;
  reason: string | null;
  trackToken: string;
}

export const NO_EQUIPMENT_CAP: EquipmentCapInfo = {
  kind: 'none',
  limitLb: null,
  reason: null,
  trackToken: 'none',
};

export function isApartmentPulley(
  gym: GymLocation,
  loadMode: LoadMode,
  equipment: string,
  name: string
): boolean {
  return (
    gym === 'Apartment' &&
    loadMode !== 'Bodyweight' &&
    /home pulley/i.test(`${equipment} ${name}`)
  );
}

function isApartmentKettlebell(
  gym: GymLocation,
  loadMode: LoadMode,
  equipment: string,
  name: string
): boolean {
  return (
    gym === 'Apartment' &&
    loadMode !== 'Bodyweight' &&
    /kettlebell|\bkb\b/i.test(`${equipment} ${name}`)
  );
}

function isApartmentDumbbell(
  gym: GymLocation,
  loadMode: LoadMode,
  equipment: string,
  name: string,
  noRackLift: NoRackLift | undefined
): boolean {
  if (gym !== 'Apartment' || loadMode === 'Bodyweight' || noRackLift) return false;
  if (isApartmentPulley(gym, loadMode, equipment, name)) return false;
  if (isApartmentKettlebell(gym, loadMode, equipment, name)) return false;
  return loadMode === 'Per hand' || /dumbbell|\bdb\b/i.test(`${equipment} ${name}`);
}

export function resolveEquipmentCap(params: {
  gym: GymLocation;
  loadMode: LoadMode;
  equipment: string;
  name: string;
  noRackLift?: NoRackLift;
  incrementLb: number | null;
  limits: EquipmentLimits;
  referenceLb: number | null;
}): EquipmentCapInfo {
  const { gym, loadMode, equipment, name, noRackLift, incrementLb, limits, referenceLb } = params;
  if (loadMode === 'Bodyweight') return NO_EQUIPMENT_CAP;

  if (noRackLift && gym === 'Apartment') {
    const limitLb = heaviestLoadableLb(getNoRackLimitLb(noRackLift, gym, limits), loadMode, incrementLb);
    if (limitLb === null) return NO_EQUIPMENT_CAP;
    return {
      kind: 'no-rack',
      limitLb,
      reason: `${limitLb} lb no-rack limit`,
      trackToken: `no-rack:${limitLb}`,
    };
  }

  if (isApartmentPulley(gym, loadMode, equipment, name)) {
    const pulleyLimitLb = limits.pulleyLimitLb ?? DEFAULT_ASSUMPTIONS.pulleyLimitLb;
    const step =
      incrementLb && incrementLb > 0
        ? Math.floor(pulleyLimitLb / incrementLb) * incrementLb
        : pulleyLimitLb;
    const limitLb = step > 0 ? step : pulleyLimitLb;
    return {
      kind: 'apt-pulley',
      limitLb,
      reason: `${limitLb} lb Apartment pulley planning limit`,
      trackToken: `apt-pulley:${limitLb}`,
    };
  }

  if (isApartmentKettlebell(gym, loadMode, equipment, name)) {
    const step = incrementLb && incrementLb > 0 ? Math.floor(APT_KB_MAX_LB / incrementLb) * incrementLb : APT_KB_MAX_LB;
    const limitLb = step > 0 ? step : APT_KB_MAX_LB;
    return {
      kind: 'apt-kb',
      limitLb,
      reason: `${limitLb} lb Apartment kettlebell max`,
      trackToken: `apt-kb:${limitLb}`,
    };
  }

  if (isApartmentDumbbell(gym, loadMode, equipment, name, noRackLift)) {
    if (referenceLb !== null && Number.isFinite(referenceLb) && referenceLb >= APT_DB_MAX_LB) {
      return {
        kind: 'apt-db',
        limitLb: APT_DB_MAX_LB,
        reason: `${APT_DB_MAX_LB} lb Apartment DB max`,
        trackToken: `apt-db:${APT_DB_MAX_LB}`,
      };
    }
    return {
      kind: 'apt-db',
      limitLb: APT_DB_GAP_LOW_LB,
      reason: `${APT_DB_GAP_LOW_LB} lb Apartment DB cap (55–70 lb missing)`,
      trackToken: `apt-db:${APT_DB_GAP_LOW_LB}`,
    };
  }

  return NO_EQUIPMENT_CAP;
}

export function clampToEquipmentCap(
  lb: number | null,
  cap: EquipmentCapInfo
): number | null {
  if (lb === null || cap.limitLb === null) return lb;
  if (cap.kind === 'apt-db') {
    if (lb > APT_DB_MAX_LB) return APT_DB_MAX_LB;
    if (lb > APT_DB_GAP_LOW_LB && lb < APT_DB_MAX_LB) return APT_DB_GAP_LOW_LB;
    return lb;
  }
  return Math.min(lb, cap.limitLb);
}

/**
 * Returns the next strictly lower loadable weight for a reduction, or null if already at the
 * minimum loadable increment (so progression can reduce reps instead of issuing a no-op Reduce).
 */
export function stepDownLoadable(
  finalLb: number,
  inc: number,
  reduceLoadFraction: number,
  cap: EquipmentCapInfo,
  roundFn: (value: number, increment: number) => number
): { loadLb: number; roundedToSame: boolean } | null {
  if (!Number.isFinite(finalLb) || !Number.isFinite(inc) || inc <= 0) return null;
  const rawRounded = roundFn(finalLb * (1 - reduceLoadFraction), inc);
  const roundedToSame = rawRounded >= finalLb;
  let candidate = roundedToSame
    ? Math.floor((finalLb - 1e-9) / inc) * inc
    : rawRounded;

  if (cap.kind === 'apt-db') {
    if (candidate > APT_DB_MAX_LB) {
      candidate = finalLb > APT_DB_MAX_LB ? APT_DB_MAX_LB : APT_DB_GAP_LOW_LB;
    } else if (candidate > APT_DB_GAP_LOW_LB && candidate < APT_DB_MAX_LB) {
      candidate = APT_DB_GAP_LOW_LB;
    }
  } else if (cap.limitLb !== null && candidate > cap.limitLb) {
    candidate =
      cap.limitLb < finalLb
        ? cap.limitLb
        : Math.floor((cap.limitLb - 1e-9) / inc) * inc;
  }

  if (candidate < inc || candidate >= finalLb) return null;
  return { loadLb: candidate, roundedToSame };
}

/**
 * Returns the next strictly higher loadable weight for an increase, or null if capped at an
 * equipment limit or goal weight (so progression can build reps instead).
 */
export function stepUpLoadable(
  finalLb: number,
  inc: number,
  cap: EquipmentCapInfo,
  goalCapLb: number | null
): number | null {
  if (!Number.isFinite(finalLb) || !Number.isFinite(inc) || inc <= 0) return null;
  let candidate = finalLb + inc;
  if (goalCapLb !== null) {
    candidate = Math.min(goalCapLb, candidate);
  }

  if (cap.kind === 'apt-db') {
    if (finalLb < APT_DB_GAP_LOW_LB) {
      candidate = Math.min(APT_DB_GAP_LOW_LB, candidate);
    } else {
      return null;
    }
  } else if (cap.limitLb !== null) {
    if (finalLb >= cap.limitLb) return null;
    candidate = Math.min(cap.limitLb, candidate);
  }

  return candidate > finalLb ? candidate : null;
}

export interface TargetOverrideValidation {
  valid: boolean;
  error: string | null;
  loadError: string | null;
  repsError: string | null;
  normalized: NextTargetOverride | null;
}

export interface ValidateTargetOverrideParams {
  loadMode: LoadMode;
  incrementLb: number | null;
  loadLb: number | null;
  reps: number | null;
  gym: GymLocation;
  equipment: string;
  name: string;
  noRackLift?: NoRackLift;
  limits: EquipmentLimits;
}

export function sanitizeTargetOverride(raw: unknown): NextTargetOverride | null {
  if (!raw || typeof raw !== 'object') return null;
  const ov = raw as Record<string, unknown>;
  const repsValid =
    typeof ov.reps === 'number' && Number.isInteger(ov.reps) && ov.reps >= 1;
  const loadValid =
    ov.loadLb === null ||
    (typeof ov.loadLb === 'number' && Number.isFinite(ov.loadLb) && ov.loadLb > 0);
  if (!repsValid || !loadValid) return null;
  return {
    loadLb: ov.loadLb as number | null,
    reps: ov.reps as number,
  };
}

export function validateTargetOverride(
  params: ValidateTargetOverrideParams
): TargetOverrideValidation {
  const { loadMode, incrementLb, loadLb, reps, gym, equipment, name, noRackLift, limits } =
    params;

  let loadError: string | null = null;
  let repsError: string | null = null;

  if (reps === null || !Number.isFinite(reps) || reps < 1 || !Number.isInteger(reps)) {
    repsError = 'Enter whole reps (1 or more)';
  }

  let normalizedLoad: number | null = null;
  if (loadMode !== 'Bodyweight') {
    if (loadLb === null || !Number.isFinite(loadLb) || loadLb <= 0) {
      loadError = 'Enter a weight above 0 lb';
    } else if (incrementLb !== null && Number.isFinite(incrementLb) && incrementLb > 0) {
      const snapped = Math.round(loadLb / incrementLb) * incrementLb;
      if (Math.abs(snapped - loadLb) > 1e-6) {
        loadError = `Use a multiple of ${incrementLb} lb`;
      }
    }

    if (!loadError && loadLb !== null) {
      const cap = resolveEquipmentCap({
        gym,
        loadMode,
        equipment,
        name,
        noRackLift,
        incrementLb,
        limits,
        referenceLb: loadLb,
      });
      if (cap.kind === 'no-rack' && cap.limitLb !== null && loadLb > cap.limitLb) {
        loadError = `Exceeds ${cap.limitLb} lb no-rack limit`;
      } else if (cap.kind === 'apt-pulley' && cap.limitLb !== null && loadLb > cap.limitLb) {
        loadError = `Exceeds ${cap.limitLb} lb Apartment pulley planning limit`;
      } else if (cap.kind === 'apt-kb' && cap.limitLb !== null && loadLb > cap.limitLb) {
        loadError = `Exceeds ${cap.limitLb} lb Apartment kettlebell max`;
      } else if (cap.kind === 'apt-db') {
        if (loadLb > APT_DB_MAX_LB) {
          loadError = `Exceeds ${APT_DB_MAX_LB} lb Apartment DB max`;
        } else if (loadLb > APT_DB_GAP_LOW_LB && loadLb < APT_DB_MAX_LB) {
          loadError = `55–70 lb DBs unavailable at Apartment (use ≤${APT_DB_GAP_LOW_LB} or ${APT_DB_MAX_LB} lb)`;
        }
      }
    }

    if (!loadError && loadLb !== null) {
      normalizedLoad = loadLb;
    }
  }

  const valid = !loadError && !repsError;
  const error = loadError ?? repsError;
  return {
    valid,
    error,
    loadError,
    repsError,
    normalized: valid && reps !== null ? { loadLb: normalizedLoad, reps } : null,
  };
}
