import { computeWorkbook, sessionKey } from './calculations';
import {
  APT_DB_GAP_LOW_LB,
  APT_DB_MAX_LB,
  resolveEquipmentCap,
} from './gymRules';
import { emptySessionLog } from './swaps';
import type {
  DayOfWeek,
  GlobalAssumptions,
  GymLocation,
  LoadMode,
  NextTargetOverride,
  NoRackLift,
  TrainingState,
} from './types';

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
  limits: Pick<GlobalAssumptions, 'noRackPressLimitLb' | 'noRackSquatLimitLb'>;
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

export function clearTargetOverride(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  exerciseId: string
): TrainingState {
  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk];
  if (!existing?.targetOverrides?.[exerciseId]) return state;

  const nextOverrides = { ...existing.targetOverrides };
  delete nextOverrides[exerciseId];
  const nextSession = { ...existing };
  if (Object.keys(nextOverrides).length > 0) {
    nextSession.targetOverrides = nextOverrides;
  } else {
    delete nextSession.targetOverrides;
  }

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: nextSession,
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
  if (ep) {
    const isBw = ep.loadMode === 'Bodyweight';
    const nextLoad = isBw ? null : override.loadLb;
    const matchesCalcLoad =
      ep.calculatedBaseTopLb === null
        ? nextLoad === null
        : nextLoad !== null && Math.abs(nextLoad - ep.calculatedBaseTopLb) < 1e-6;
    if (matchesCalcLoad && override.reps === ep.calculatedTargetFinalReps) {
      return clearTargetOverride(state, week, day, exerciseId);
    }
  }

  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk] ?? emptySessionLog();
  const normalizedLoad =
    ep?.loadMode === 'Bodyweight'
      ? null
      : override.loadLb !== null && Number.isFinite(override.loadLb)
        ? override.loadLb
        : null;

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: {
        ...existing,
        targetOverrides: {
          ...(existing.targetOverrides ?? {}),
          [exerciseId]: { loadLb: normalizedLoad, reps: override.reps },
        },
      },
    },
  };
}
