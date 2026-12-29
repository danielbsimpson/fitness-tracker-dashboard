import { getVariationsForSlot } from '../../data/exerciseVariations';
import { computeWorkbook } from '../calculations';
import { isVariationAvailableAtGym } from '../swaps';
import type { TrainingState } from '../types';

/** What the swap window offers for an exercise at the apartment. */
export function apartmentOptions(slotId: string): string[] {
  return getVariationsForSlot(slotId)
    .filter((v) => isVariationAvailableAtGym(v.gymFit, 'Apartment'))
    .map((v) => v.name);
}

/** One exercise's plan for a week. */
export function plan(state: TrainingState, week: number, slotId: string) {
  return computeWorkbook(state).exercisePlans.find(
    (e) => e.week === week && e.exerciseId === slotId,
  )!;
}
