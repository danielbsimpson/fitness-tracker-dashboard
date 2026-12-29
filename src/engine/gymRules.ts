import type { ComputedSetLog, GymLocation, LoadMode } from './types';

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
