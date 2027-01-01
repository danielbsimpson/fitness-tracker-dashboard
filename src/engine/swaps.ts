import {
  VARIATION_PRESETS,
  getVariationMuscleGroup,
  getVariationsForSlot,
  resolveVariationSelection,
} from '../data/exerciseVariations';
import { EXERCISE_TEMPLATES } from '../data/templateData';
import {
  MAX_SETS_PER_EXERCISE,
  computeWorkbook,
  sessionKey,
  setLogKey,
} from './calculations';
import {
  getApartmentDbRackWarning,
  isVariationAvailableAtGym,
} from './gymRules';
import { describeWeek, getTimeline, getWeekSessionTemplates } from './schedule';
import type {
  ComputedExercisePlan,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseSwapSelection,
  ExerciseTemplate,
  ExerciseVariation,
  GymLocation,
  LoadMode,
  ScheduledVariationChange,
  SessionExerciseSwap,
  SessionLogInput,
  SwapScope,
  TrainingState,
} from './types';

export { getApartmentDbRackWarning, isVariationAvailableAtGym };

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

export function emptySessionLog(): SessionLogInput {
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
  slotId: string
): boolean {
  for (let s = 1; s <= MAX_SETS_PER_EXERCISE; s++) {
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
  slotId: string
): TrainingState['setLogs'] {
  let changed = false;
  const next = { ...setLogs };
  for (let s = 1; s <= MAX_SETS_PER_EXERCISE; s++) {
    const key = setLogKey(week, slotId, s);
    const cur = next[key];
    if (cur && cur.actualLb !== null) {
      next[key] = { ...cur, actualLb: null };
      changed = true;
    }
  }
  return changed ? next : setLogs;
}

export function omitSessionMapKey<K extends 'exerciseSwaps' | 'targetOverrides'>(
  session: SessionLogInput,
  mapKey: K,
  slotId: string
): SessionLogInput {
  const currentMap = session[mapKey];
  if (!currentMap || !(slotId in currentMap)) return session;
  const nextMap = { ...currentMap };
  delete nextMap[slotId];
  const nextSession: SessionLogInput = { ...session };
  if (Object.keys(nextMap).length > 0) {
    nextSession[mapKey] = nextMap;
  } else {
    delete nextSession[mapKey];
  }
  return nextSession;
}

function removeSessionSwap(
  session: SessionLogInput,
  slotId: string
): SessionLogInput {
  return omitSessionMapKey(session, 'exerciseSwaps', slotId);
}

function removeSessionTargetOverride(
  session: SessionLogInput,
  slotId: string
): SessionLogInput {
  return omitSessionMapKey(session, 'targetOverrides', slotId);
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
    // Return weeks are deliberately light, so they say nothing about working weight
    if (describeWeek(ep.week).kind === 'return') continue;

    const varMatch = useVarId && ep.activeVariationId === query.variationId;
    const nameMatch = normalizeName(ep.exerciseName) === targetName;
    if (!varMatch && !nameMatch) continue;

    let maxLb: number | null = null;
    for (const s of ep.sets) {
      // A bonus set can be far heavier or lighter than the working weight
      if (!s.planActive || s.isAdded || s.hasValidationError) continue;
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

function selectAutoGymSwapVariation(params: {
  slot: ExerciseTemplate;
  currentEp: ComputedExercisePlan;
  nextGym: GymLocation;
  usedThisWeek: Set<string>;
  usedPrevWeek: Set<string>;
}): ExerciseVariation | null {
  const { slot, currentEp, nextGym, usedThisWeek, usedPrevWeek } = params;
  const allVars = getVariationsForSlot(slot.id);
  const available = allVars.filter((v) => isVariationAvailableAtGym(v.gymFit, nextGym));
  if (available.length === 0) return null;

  // Big 3 stay on normal lift at Office or move to Smith machine alternate at Apartment
  if (slot.tracksE1rm) {
    if (nextGym === 'Apartment') {
      return available.find((v) => /smith/i.test(`${v.name} ${v.equipment}`)) ?? available[0];
    }
    return available.find((v) => v.isDefault) ?? available[0];
  }

  const currentVar = allVars.find((v) => v.id === currentEp.activeVariationId);
  const targetMuscle = getVariationMuscleGroup(slot.id, currentVar);
  const sameMuscle = available.filter((v) => getVariationMuscleGroup(slot.id, v) === targetMuscle);
  const pool = sameMuscle.length > 0 ? sameMuscle : available;

  const tier1 = pool.filter(
    (v) => !usedThisWeek.has(normalizeName(v.name)) && !usedPrevWeek.has(normalizeName(v.name))
  );
  const tier2 = pool.filter((v) => !usedThisWeek.has(normalizeName(v.name)));
  const tier = tier1.length > 0 ? tier1 : tier2.length > 0 ? tier2 : pool;

  const wantsPulley =
    nextGym === 'Apartment' &&
    /cable|pulldown|pushdown|face pull|crunch/i.test(
      `${currentEp.exerciseName} ${currentEp.variationEquipment}`
    );

  let best: ExerciseVariation | null = null;
  let bestScore = -Infinity;
  let bestIdx = Infinity;

  for (const v of tier) {
    const idx = allVars.indexOf(v);
    let score = 0;
    if (currentEp.loadMode !== 'Bodyweight' && v.loadMode !== 'Bodyweight') {
      score += 3;
    }
    if (wantsPulley && /home pulley/i.test(`${v.name} ${v.equipment}`)) {
      score += 4;
    }
    if (nextGym === 'Office' && v.gymFit === 'Office') {
      score += 2;
    }
    if (v.isDefault) {
      score += 3;
    }
    if (v.noRackLift) {
      score -= 2;
    }
    if (score > bestScore || (score === bestScore && idx < bestIdx)) {
      best = v;
      bestScore = score;
      bestIdx = idx;
    }
  }

  return best;
}

export function setSessionGymOverride(
  state: TrainingState,
  week: number,
  day: DayOfWeek,
  nextGym: GymLocation,
  options?: { autoSwapUnavailable?: boolean }
): TrainingState {
  const tpl = getWeekSessionTemplates(week, state.assumptions).find((s) => s.day === day);
  if (!tpl) return state;

  const sk = sessionKey(week, day);
  const existing = state.sessionLogs[sk] ?? emptySessionLog();
  let nextSession: SessionLogInput = { ...existing };

  if (nextGym === tpl.gym) {
    delete nextSession.gymOverride;
  } else {
    nextSession.gymOverride = nextGym;
  }

  if (options?.autoSwapUnavailable === false) {
    return {
      ...state,
      sessionLogs: {
        ...state.sessionLogs,
        [sk]: nextSession,
      },
    };
  }

  const daySlots = EXERCISE_TEMPLATES.filter((e) => e.day === day);

  // Revert any prior unlogged auto-generated gym swaps before evaluating the new gym
  for (const slot of daySlots) {
    const curSwap = nextSession.exerciseSwaps?.[slot.id];
    if (
      !hasAnySetInputForWeek(state, week, slot.id) &&
      curSwap?.kind === 'session' &&
      curSwap.autoGymSwap === true
    ) {
      nextSession = removeSessionSwap(nextSession, slot.id);
    }
  }

  const baseState: TrainingState = {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: nextSession,
    },
  };

  const wbBase = computeWorkbook(baseState);
  const timelineIdx = wbBase.timeline.findIndex((w) => w.id === week);
  let prevWeekId: number | null = null;
  for (let i = timelineIdx - 1; i >= 0; i--) {
    if (wbBase.timeline[i].kind !== 'vacation') {
      prevWeekId = wbBase.timeline[i].id;
      break;
    }
  }

  const usedPrevWeek = new Set<string>();
  if (prevWeekId !== null) {
    for (const ep of wbBase.exercisePlans) {
      if (ep.week === prevWeekId) {
        usedPrevWeek.add(normalizeName(ep.exerciseName));
      }
    }
  }

  const usedThisWeek = new Set<string>();
  for (const ep of wbBase.exercisePlans) {
    if (ep.week === week && ep.day !== day) {
      usedThisWeek.add(normalizeName(ep.exerciseName));
    }
  }

  // Reserve exercises on this day that are logged or already available at nextGym
  for (const slot of daySlots) {
    const ep = wbBase.exercisePlans.find((row) => row.week === week && row.exerciseId === slot.id);
    if (!ep) continue;
    if (
      hasAnySetInputForWeek(baseState, week, slot.id) ||
      isVariationAvailableAtGym(ep.variationGymFit, nextGym)
    ) {
      usedThisWeek.add(normalizeName(ep.exerciseName));
    }
  }

  let finalSession: SessionLogInput = nextSession;
  for (const slot of daySlots) {
    if (hasAnySetInputForWeek(baseState, week, slot.id)) continue;
    const ep = wbBase.exercisePlans.find((row) => row.week === week && row.exerciseId === slot.id);
    if (!ep) continue;
    if (isVariationAvailableAtGym(ep.variationGymFit, nextGym)) continue;

    const chosen = selectAutoGymSwapVariation({
      slot,
      currentEp: ep,
      nextGym,
      usedThisWeek,
      usedPrevWeek,
    });
    if (!chosen) continue;

    const recalled =
      chosen.loadMode === 'Bodyweight'
        ? null
        : findLastLoggedTopLoadForVariation(wbBase, {
            variationId: chosen.id,
            name: chosen.name,
            loadMode: chosen.loadMode,
            beforeOrAtWeek: week,
          });

    const swapEntry: SessionExerciseSwap = {
      kind: 'session',
      autoGymSwap: true,
      loadMode: chosen.loadMode,
      incrementLb: chosen.loadMode === 'Bodyweight' ? null : chosen.incrementLb,
      topLoadLb: chosen.loadMode === 'Bodyweight' ? null : (recalled?.topLoadLb ?? null),
      ...(chosen.id !== slot.id ? { variationId: chosen.id } : {}),
    };

    finalSession = {
      ...finalSession,
      exerciseSwaps: {
        ...(finalSession.exerciseSwaps ?? {}),
        [slot.id]: swapEntry,
      },
    };
    usedThisWeek.add(normalizeName(chosen.name));
  }

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: finalSession,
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

  return {
    ...state,
    sessionLogs: {
      ...state.sessionLogs,
      [sk]: removeSessionSwap(existing, slotId),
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
      ? clearEnteredSetLoadsForSession(state.setLogs, week, slot.id)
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
    for (const { id: w } of getTimeline(state.assumptions)) {
      if (w < fromWeek) continue;
      const sk = sessionKey(w, slot.day);
      let existing = nextSessionLogs[sk];
      if (!existing) continue;
      const isLogged = hasAnySetInputForWeek(state, w, slot.id);
      const curSwap = existing.exerciseSwaps?.[slot.id];
      // Clear conflicting session swap on the target week or any unlogged future week
      if (curSwap?.kind === 'session' && (w === fromWeek || !isLogged)) {
        existing = removeSessionSwap(existing, slot.id);
        nextSessionLogs[sk] = existing;
      }
      // Clear stale target overrides on unlogged weeks affected by the variation change
      if (existing.targetOverrides?.[slot.id] && (w === fromWeek || !isLogged)) {
        nextSessionLogs[sk] = removeSessionTargetOverride(existing, slot.id);
      }
    }

    const nextSetLogs = params.clearEnteredSetLoads
      ? clearEnteredSetLoadsForSession(state.setLogs, fromWeek, slot.id)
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

  for (const { id: w } of getTimeline(state.assumptions)) {
    const sk = sessionKey(w, slot.day);
    const existing = nextSessionLogs[sk];
    const hasLogged = hasAnySetInputForWeek(state, w, slot.id);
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
            topLoadLb: ep.loadMode === 'Bodyweight' ? null : ep.carriedLoad.normalLb,
          };
          if (ep.carriedLoad.limitedLb !== null) {
            lockEntry.limitedTopLoadLb = ep.carriedLoad.limitedLb;
          }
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
    } else if (existing) {
      let updated = existing;
      if (existingSwap?.kind === 'session') {
        // Remove unlogged session swap so the new global default applies cleanly
        updated = removeSessionSwap(updated, slot.id);
      }
      if (updated.targetOverrides?.[slot.id]) {
        updated = removeSessionTargetOverride(updated, slot.id);
      }
      if (updated !== existing) {
        nextSessionLogs[sk] = updated;
      }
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
    if (preset.gym && slot.gym !== preset.gym) continue;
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
      next = applyExerciseSwap(next, {
        slotId: slot.id,
        scope: 'all-unlogged',
        variationId: slot.id,
        loadMode: slot.loadMode,
        incrementLb: slot.defaultIncrementLb,
        // Always recalibrate target load when swapping off a different movement
        topLoadLb: null,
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
