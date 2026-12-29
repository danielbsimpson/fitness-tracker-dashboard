import { getVariationsForSlot } from '../data/exerciseVariations';
import { computeWorkbook, sessionKey } from './calculations';
import {
  sanitizeTargetOverride,
  validateTargetOverride,
  type TargetOverrideValidation,
  type ValidateTargetOverrideParams,
} from './gymRules';
import { emptySessionLog, omitSessionMapKey } from './swaps';
import type {
  DayOfWeek,
  NextTargetOverride,
  TrainingState,
} from './types';

export {
  sanitizeTargetOverride,
  validateTargetOverride,
  type TargetOverrideValidation,
  type ValidateTargetOverrideParams,
};

export function clearTargetOverride(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  exerciseId: string
): TrainingState {
  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk];
  if (!existing?.targetOverrides?.[exerciseId]) return state;

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: omitSessionMapKey(existing, 'targetOverrides', exerciseId),
    },
  };
}

export function setTargetOverride(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  exerciseId: string,
  override: NextTargetOverride
): TrainingState {
  const computed = computeWorkbook(state);
  const ep = computed.exercisePlans.find(
    (row) => row.week === week && row.day === day && row.exerciseId === exerciseId
  );
  if (!ep) return state;

  const isRegular = ep.phase === 'Introduce' || ep.phase === 'Build';
  if (!isRegular || ep.isSessionSwap || ep.completedSets > 0) {
    return state;
  }

  const noRackLift = getVariationsForSlot(ep.exerciseId).find(
    (v) => v.id === ep.activeVariationId
  )?.noRackLift;
  const validation = validateTargetOverride({
    loadMode: ep.loadMode,
    incrementLb: ep.incrementLb,
    loadLb: override.loadLb,
    reps: override.reps,
    gym: ep.gym,
    equipment: ep.variationEquipment,
    name: ep.exerciseName,
    noRackLift,
    limits: state.assumptions,
  });
  if (!validation.valid || !validation.normalized) {
    return state;
  }

  const normalized = validation.normalized;
  const matchesCalcLoad =
    ep.calculatedBaseTopLb === null
      ? normalized.loadLb === null
      : normalized.loadLb !== null &&
        Math.abs(normalized.loadLb - ep.calculatedBaseTopLb) < 1e-6;
  if (matchesCalcLoad && normalized.reps === ep.calculatedTargetFinalReps) {
    return clearTargetOverride(state, week, day, exerciseId);
  }

  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk] ?? emptySessionLog();
  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: {
        ...existing,
        targetOverrides: {
          ...(existing.targetOverrides ?? {}),
          [exerciseId]: normalized,
        },
      },
    },
  };
}
