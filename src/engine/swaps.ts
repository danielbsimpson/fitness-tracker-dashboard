import {
  VARIATION_PRESETS,
  getVariationsForSlot,
  resolveVariationSelection,
} from '../data/exerciseVariations';
import {
  EXERCISE_TEMPLATES,
  SESSION_TEMPLATES,
  WEEKS_ORDER,
} from '../data/templateData';
import { computeWorkbook, sessionKey, setLogKey } from './calculations';
import type {
  ComputedSetLog,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseSwapSelection,
  GymLocation,
  LoadMode,
  ScheduledVariationChange,
  SessionExerciseSwap,
  SessionLogInput,
  SwapScope,
  TrainingState,
} from './types';

export interface ApplySwapParams {
  slotId: string;
  scope: SwapScope;
  week?: number;
  day?: DayOfWeek;
  variationId?: string;
  customName?: string;
  loadMode: LoadMode;
  incrementLb: number | null;
  topLoadLb?: number | null;
  clearEnteredSetLoads?: boolean;
}

const DAY_ORDER_INDEX: Record<DayOfWeek, number> = {
  Monday: 0,
  Tuesday: 1,
  Wednesday: 2,
  Thursday: 3,
  Friday: 4,
};

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function emptySessionLog(): SessionLogInput {
  return {
    actualMin: null,
    actualMode: '',
    avgHr: null,
    hardMin: null,
    status: '',
    notes: '',
  };
}

function hasAnySetInputForWeek(
  state: TrainingState,
  week: number,
  slotId: string,
  numSlots: number
): boolean {
  for (let s = 1; s <= numSlots; s++) {
    const raw = state.setLogs[setLogKey(week, slotId, s)];
    if (!raw) continue;
    if (
      (raw.actualLb !== null && Number.isFinite(raw.actualLb)) ||
      (raw.actualReps !== null && Number.isFinite(raw.actualReps)) ||
      (raw.rpe !== null && Number.isFinite(raw.rpe))
    ) {
      return true;
    }
  }
  return false;
}

function buildSelection(params: ApplySwapParams): ExerciseSwapSelection {
  const customTrimmed = params.customName?.trim();
  const isBw = params.loadMode === 'Bodyweight';
  const base: ExerciseSwapSelection = {
    loadMode: params.loadMode,
    incrementLb: isBw ? null : params.incrementLb,
    topLoadLb:
      isBw
        ? null
        : params.topLoadLb !== undefined &&
            params.topLoadLb !== null &&
            Number.isFinite(params.topLoadLb)
          ? params.topLoadLb
          : null,
  };
  if (customTrimmed) {
    base.customName = customTrimmed;
  } else if (params.variationId && params.variationId !== params.slotId) {
    base.variationId = params.variationId;
  }
  return base;
}

function clearEnteredSetLoadsForSession(
  setLogs: TrainingState['setLogs'],
  week: number,
  slotId: string,
  numSlots: number
): TrainingState['setLogs'] {
  let changed = false;
  const next = { ...setLogs };
  for (let s = 1; s <= numSlots; s++) {
    const key = setLogKey(week, slotId, s);
    const cur = next[key];
    if (cur && cur.actualLb !== null) {
      next[key] = { ...cur, actualLb: null };
      changed = true;
    }
  }
  return changed ? next : setLogs;
}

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

export function findLastLoggedTopLoadForVariation(
  computed: ComputedWorkbook,
  query: {
    variationId?: string;
    name: string;
    loadMode: LoadMode;
    beforeOrAtWeek?: number;
  }
): { topLoadLb: number; week: number; day: DayOfWeek } | null {
  if (query.loadMode === 'Bodyweight') return null;

  const targetName = normalizeName(query.name);
  const useVarId = Boolean(
    query.variationId && query.variationId !== 'custom' && query.variationId.trim().length > 0
  );

  let best: { topLoadLb: number; week: number; day: DayOfWeek; dayIdx: number } | null = null;

  for (const ep of computed.exercisePlans) {
    if (query.beforeOrAtWeek !== undefined && ep.week > query.beforeOrAtWeek) continue;
    if (ep.loadMode !== query.loadMode) continue;

    const varMatch = useVarId && ep.activeVariationId === query.variationId;
    const nameMatch = normalizeName(ep.exerciseName) === targetName;
    if (!varMatch && !nameMatch) continue;

    let maxLb: number | null = null;
    for (const s of ep.sets) {
      if (!s.planActive) continue;
      if (s.actualLb !== null && Number.isFinite(s.actualLb) && s.actualLb > 0) {
        if (maxLb === null || s.actualLb > maxLb) {
          maxLb = s.actualLb;
        }
      }
    }
    if (maxLb === null) continue;

    const dayIdx = DAY_ORDER_INDEX[ep.day] ?? 0;
    if (
      !best ||
      ep.week > best.week ||
      (ep.week === best.week && dayIdx >= best.dayIdx)
    ) {
      best = { topLoadLb: maxLb, week: ep.week, day: ep.day, dayIdx };
    }
  }

  return best
    ? { topLoadLb: best.topLoadLb, week: best.week, day: best.day }
    : null;
}

export function setSessionGymOverride(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  nextGym: GymLocation
): TrainingState {
  const tpl = SESSION_TEMPLATES.find((s) => s.week === week && s.day === day);
  if (!tpl) return state;

  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk] ?? emptySessionLog();
  const nextSession: SessionLogInput = { ...existing };

  if (nextGym === tpl.gym) {
    delete nextSession.gymOverride;
  } else {
    nextSession.gymOverride = nextGym;
  }

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: nextSession,
    },
  };
}

export function revertSessionExerciseSwap(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  slotId: string
): TrainingState {
  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk];
  if (!existing?.exerciseSwaps?.[slotId]) return state;

  const nextSwaps = { ...existing.exerciseSwaps };
  delete nextSwaps[slotId];

  const nextSession: SessionLogInput = { ...existing };
  if (Object.keys(nextSwaps).length > 0) {
    nextSession.exerciseSwaps = nextSwaps;
  } else {
    delete nextSession.exerciseSwaps;
  }

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: nextSession,
    },
  };
}

export function applyExerciseSwap(
  state: TrainingState,
  params: ApplySwapParams
): TrainingState {
  const slot = EXERCISE_TEMPLATES.find((e) => e.id === params.slotId);
  const curConfig = state.exerciseConfigs[params.slotId];
  if (!slot || !curConfig) return state;

  const numSlots = slot.defaultRatios.length;
  const selection = buildSelection(params);

  // 1. Single-session swap
  if (params.scope === 'session') {
    const week = params.week;
    const day = params.day ?? slot.day;
    if (week === undefined) return state;

    const sk = sessionKey(week, day);
    const existing = state.sessionLogs[sk] ?? emptySessionLog();
    const swapEntry: SessionExerciseSwap = {
      kind: 'session',
      ...selection,
    };

    const nextSetLogs = params.clearEnteredSetLoads
      ? clearEnteredSetLoadsForSession(state.setLogs, week, slot.id, numSlots)
      : state.setLogs;

    return {
      ...state,
      sessionLogs: {
        ...state.sessionLogs,
        [sk]: {
          ...existing,
          exerciseSwaps: {
            ...(existing.exerciseSwaps ?? {}),
            [slot.id]: swapEntry,
          },
        },
      },
      setLogs: nextSetLogs,
    };
  }

  // 2. This & remaining weeks (fromWeek..W12)
  if (params.scope === 'remaining') {
    const fromWeek = params.week;
    if (fromWeek === undefined) return state;

    const prevScheduled = curConfig.scheduledChanges ?? [];
    const nextScheduled: ScheduledVariationChange[] = [
      ...prevScheduled.filter((c) => c.fromWeek < fromWeek),
      { fromWeek, ...selection },
    ].sort((a, b) => a.fromWeek - b.fromWeek);

    const nextSessionLogs = { ...state.sessionLogs };
    for (const w of WEEKS_ORDER) {
      if (w < fromWeek) continue;
      const sk = sessionKey(w, slot.day);
      const existing = nextSessionLogs[sk];
      if (!existing?.exerciseSwaps?.[slot.id]) continue;
      const curSwap = existing.exerciseSwaps[slot.id];
      const isLogged = hasAnySetInputForWeek(state, w, slot.id, numSlots);
      // Clear conflicting session swap on the target week or any unlogged future week
      if (curSwap.kind === 'session' && (w === fromWeek || !isLogged)) {
        const updatedSwaps = { ...existing.exerciseSwaps };
        delete updatedSwaps[slot.id];
        const updatedSession: SessionLogInput = { ...existing };
        if (Object.keys(updatedSwaps).length > 0) {
          updatedSession.exerciseSwaps = updatedSwaps;
        } else {
          delete updatedSession.exerciseSwaps;
        }
        nextSessionLogs[sk] = updatedSession;
      }
    }

    const nextSetLogs = params.clearEnteredSetLoads
      ? clearEnteredSetLoadsForSession(state.setLogs, fromWeek, slot.id, numSlots)
      : state.setLogs;

    return {
      ...state,
      exerciseConfigs: {
        ...state.exerciseConfigs,
        [slot.id]: {
          ...curConfig,
          scheduledChanges: nextScheduled,
        },
      },
      sessionLogs: nextSessionLogs,
      setLogs: nextSetLogs,
    };
  }

  // 3. All unlogged weeks (from More → Settings / Presets)
  const wbBefore = computeWorkbook(state);
  const nextSessionLogs = { ...state.sessionLogs };

  for (const w of WEEKS_ORDER) {
    const sk = sessionKey(w, slot.day);
    const existing = nextSessionLogs[sk];
    const hasLogged = hasAnySetInputForWeek(state, w, slot.id, numSlots);
    const existingSwap = existing?.exerciseSwaps?.[slot.id];

    if (hasLogged) {
      // Lock performed movement if not already locked or session-swapped
      if (!existingSwap) {
        const ep = wbBefore.exercisePlans.find(
          (row) => row.week === w && row.exerciseId === slot.id
        );
        if (ep) {
          const lockEntry: SessionExerciseSwap = {
            kind: 'history-lock',
            loadMode: ep.loadMode,
            incrementLb: ep.loadMode === 'Bodyweight' ? null : ep.incrementLb,
            topLoadLb: ep.loadMode === 'Bodyweight' ? null : ep.baseTopLb,
          };
          if (ep.activeVariationId === 'custom') {
            lockEntry.customName = ep.exerciseName;
          } else if (ep.activeVariationId !== slot.id) {
            lockEntry.variationId = ep.activeVariationId;
          }
          const baseSession = existing ?? emptySessionLog();
          nextSessionLogs[sk] = {
            ...baseSession,
            exerciseSwaps: {
              ...(baseSession.exerciseSwaps ?? {}),
              [slot.id]: lockEntry,
            },
          };
        }
      }
    } else if (existingSwap?.kind === 'session' && existing) {
      // Remove unlogged session swap so the new global default applies cleanly
      const updatedSwaps = { ...existing.exerciseSwaps };
      delete updatedSwaps[slot.id];
      const updatedSession: SessionLogInput = { ...existing };
      if (Object.keys(updatedSwaps).length > 0) {
        updatedSession.exerciseSwaps = updatedSwaps;
      } else {
        delete updatedSession.exerciseSwaps;
      }
      nextSessionLogs[sk] = updatedSession;
    }
  }

  const nextConfig = {
    ...curConfig,
    loadMode: selection.loadMode,
    incrementLb: selection.incrementLb,
    topLoadLb: selection.topLoadLb ?? null,
    selectedVariationId: selection.variationId,
    customVariationName: selection.customName,
  };
  delete nextConfig.scheduledChanges;
  if (!selection.variationId) delete nextConfig.selectedVariationId;
  if (!selection.customName) delete nextConfig.customVariationName;

  return {
    ...state,
    exerciseConfigs: {
      ...state.exerciseConfigs,
      [slot.id]: nextConfig,
    },
    sessionLogs: nextSessionLogs,
  };
}

export function applyVariationPresetSafely(
  state: TrainingState,
  presetId: string
): TrainingState {
  const preset = VARIATION_PRESETS.find((p) => p.id === presetId);
  if (!preset) return state;

  let next = state;
  for (const slot of EXERCISE_TEMPLATES) {
    const cur = next.exerciseConfigs[slot.id];
    if (!cur) continue;

    const targetVarId = preset.mapping[slot.id];
    const hasScheduled = Boolean(cur.scheduledChanges && cur.scheduledChanges.length > 0);
    const curResolved = resolveVariationSelection(slot, {
      variationId: cur.selectedVariationId,
      customName: cur.customVariationName,
    });

    if (!targetVarId) {
      // Reset to slot default if not already default or if scheduled changes exist
      if (!curResolved.isSwapped && !hasScheduled && cur.loadMode === slot.loadMode) {
        continue;
      }
      const modeChanged = cur.loadMode !== slot.loadMode;
      next = applyExerciseSwap(next, {
        slotId: slot.id,
        scope: 'all-unlogged',
        variationId: slot.id,
        loadMode: slot.loadMode,
        incrementLb: slot.defaultIncrementLb,
        topLoadLb: modeChanged ? slot.defaultTopLoadLb : cur.topLoadLb,
      });
      continue;
    }

    const variation = getVariationsForSlot(slot.id).find((v) => v.id === targetVarId);
    if (!variation) continue;
    if (curResolved.activeVariationId === variation.id && !hasScheduled) {
      continue;
    }

    next = applyExerciseSwap(next, {
      slotId: slot.id,
      scope: 'all-unlogged',
      variationId: variation.id,
      loadMode: variation.loadMode,
      incrementLb: variation.incrementLb,
      topLoadLb: null,
    });
  }
  return next;
}
