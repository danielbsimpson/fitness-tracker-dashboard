import { getMacroPhase, getPhaseRhrRange, getPhaseVo2Target } from '../data/longTermRoadmap';
import { EXERCISE_TEMPLATES, createDefaultTrainingState } from '../data/templateData';
import { appendBlock, getActiveBlock, getBlockById, setActiveBlockId } from './blocks';
import {
  MAX_TARGET_FINAL_REPS,
  addUtcDays,
  computeMultiBlockWorkbook,
  computeSuggestedLighterOverride,
  formatIsoUtc,
  formatTargetLabel,
  isAllPlannedLogged,
} from './calculations';
import { getVariationsForSlot, resolveVariationSelection } from '../data/exerciseVariations';
import { isApartmentPulley } from './gymRules';
import { lastDayIndex } from './schedule';
import { validateAndNormalizeState } from './storage';
import type {
  ComputedExercisePlan,
  DraftExerciseSeed,
  MultiBlockWorkbookState,
  NextBlockDraft,
  TrainingBlock,
  TrainingState,
} from './types';

const MAX_CLOUD_BLOCKS = 50;
const MAX_BLOCK_NUMBER = 100;

function normalizeVariationKey(variationId: string, name: string): string {
  return variationId === 'custom'
    ? `custom:${name.trim().toLowerCase().replace(/\s+/g, ' ')}`
    : variationId;
}

export function generateNextBlockDraft(
  store: MultiBlockWorkbookState,
  sourceBlockId?: string
): NextBlockDraft {
  const sourceBlock =
    (sourceBlockId ? getBlockById(store, sourceBlockId) : undefined) ?? getActiveBlock(store);
  const sourceComputed = computeMultiBlockWorkbook(store, sourceBlock.id);
  const { assumptions } = sourceBlock.state;
  const { reassess } = sourceComputed;

  const maxBlockNumber = Math.max(
    sourceBlock.blockNumber,
    ...store.blocks.map((b) => b.blockNumber)
  );
  if (maxBlockNumber >= MAX_BLOCK_NUMBER) {
    throw new Error(`Maximum block number (${MAX_BLOCK_NUMBER}) reached.`);
  }
  const nextBlockNumber = maxBlockNumber + 1;
  const draftBlockId = `block-${nextBlockNumber}`;
  const alreadyGeneratedBlockId = store.blocks.some((b) => b.id === draftBlockId)
    ? draftBlockId
    : null;

  const nextMondayDt = addUtcDays(
    assumptions.week1Monday,
    lastDayIndex(sourceComputed.timeline) + 1
  );
  const week1Monday = nextMondayDt ? formatIsoUtc(nextMondayDt) : assumptions.week1Monday;

  // Suggest advancing macro phase if all Big 3 lifts are maintaining OR current phase RHR/VO2 target is reached
  const currentPhaseBlueprint = getMacroPhase(assumptions.activeMacroPhase);
  const phaseRhrRange = getPhaseRhrRange(currentPhaseBlueprint, assumptions);
  const rhrMilestone = reassess.roadmap.recoveryMilestones.find((m) => m.id === 'rhr');
  const rhrTargetReached =
    rhrMilestone?.latest !== null &&
    rhrMilestone?.latest !== undefined &&
    rhrMilestone.latest <= phaseRhrRange.targetBpm;
  const vo2Milestone = reassess.roadmap.recoveryMilestones.find((m) => m.id === 'vo2');
  const vo2PhaseTarget = getPhaseVo2Target(
    currentPhaseBlueprint,
    assumptions,
    vo2Milestone?.baseline ?? assumptions.baselineVo2Max
  );
  const vo2TargetReached =
    vo2Milestone?.latest !== null &&
    vo2Milestone?.latest !== undefined &&
    vo2Milestone.latest >= vo2PhaseTarget;
  const allBig3Maintaining = reassess.big3Progression.every((lift) => lift.isMaintaining);
  const activeMacroPhase: 1 | 2 | 3 | 4 =
    assumptions.activeMacroPhase < 4 && (allBig3Maintaining || rhrTargetReached || vo2TargetReached)
      ? ((assumptions.activeMacroPhase + 1) as 1 | 2 | 3 | 4)
      : assumptions.activeMacroPhase;

  const flagByExercise = new Map(reassess.flaggedExercises.map((f) => [f.exerciseId, f]));

  const exercises: DraftExerciseSeed[] = EXERCISE_TEMPLATES.map((ex) => {
    const config = sourceBlock.state.exerciseConfigs[ex.id];
    const nonSwapPlans = sourceComputed.exercisePlans.filter(
      (ep) => ep.exerciseId === ex.id && !ep.isSessionSwap
    );
    const regularNonSwap = nonSwapPlans.filter(
      (ep) => ep.phase === 'Introduce' || ep.phase === 'Build'
    );
    const latestPlannedEp =
      nonSwapPlans[nonSwapPlans.length - 1] ??
      regularNonSwap[regularNonSwap.length - 1];

    // Resolve active baseline variation from latest scheduled change (<= W12) or config
    const scheduledChanges = config?.scheduledChanges ?? [];
    let latestScheduled: (typeof scheduledChanges)[number] | null = null;
    for (const ch of scheduledChanges) {
      if (ch.fromWeek <= 12 && (!latestScheduled || ch.fromWeek >= latestScheduled.fromWeek)) {
        latestScheduled = ch;
      }
    }
    const baseSelection = latestScheduled
      ? { variationId: latestScheduled.variationId, customName: latestScheduled.customName }
      : {
          variationId: config?.selectedVariationId ?? latestPlannedEp?.activeVariationId,
          customName: config?.customVariationName,
        };
    const resolvedVar = resolveVariationSelection(ex, baseSelection);
    const loadMode = latestScheduled?.loadMode ?? latestPlannedEp?.loadMode ?? config?.loadMode ?? ex.loadMode;
    const incrementLb =
      loadMode === 'Bodyweight'
        ? null
        : (latestScheduled?.incrementLb ??
          latestPlannedEp?.incrementLb ??
          config?.incrementLb ??
          ex.defaultIncrementLb);

    // Find latest logged regular comparable session on the matching variation/loadMode track
    const targetVarKey = normalizeVariationKey(resolvedVar.activeVariationId, resolvedVar.name);
    let latestLoggedRegular: ComputedExercisePlan | undefined;
    for (let i = regularNonSwap.length - 1; i >= 0; i--) {
      const candidate = regularNonSwap[i];
      if (
        candidate.calendarDay !== null &&
        isAllPlannedLogged(candidate) &&
        normalizeVariationKey(candidate.activeVariationId, candidate.exerciseName) === targetVarKey &&
        candidate.loadMode === loadMode
      ) {
        latestLoggedRegular = candidate;
        break;
      }
    }

    const fallbackEp =
      latestLoggedRegular ??
      regularNonSwap[regularNonSwap.length - 1] ??
      latestPlannedEp;

    let startingTopLoadLb: number | null =
      loadMode === 'Bodyweight'
        ? null
        : latestLoggedRegular
          ? latestLoggedRegular.nextBaseLb
          : (fallbackEp?.baseTopLb ?? latestScheduled?.topLoadLb ?? config?.topLoadLb ?? ex.defaultTopLoadLb);

    let startingFinalReps = latestLoggedRegular
      ? latestLoggedRegular.nextTargetFinalReps
      : (fallbackEp?.targetFinalReps ?? ex.targetFinalReps);

    const priorTargetLabel = latestLoggedRegular
      ? formatTargetLabel(loadMode, latestLoggedRegular.finalLb, latestLoggedRegular.finalReps ?? startingFinalReps)
      : formatTargetLabel(loadMode, startingTopLoadLb, startingFinalReps);

    const flag = flagByExercise.get(ex.id);
    const hasUnresolvedDifficulty = flag?.kind === 'repeated-difficulty';
    const hasUnresolvedPlateau = flag?.kind === 'plateau';
    const alreadyReduced = Boolean(flag?.alreadyReduced);
    let adjustmentNote: string | null = null;

    if (hasUnresolvedDifficulty && flag) {
      if (alreadyReduced) {
        adjustmentNote = `Auto-reduction already applied from ${flag.weekLabel} (${formatTargetLabel(loadMode, startingTopLoadLb, startingFinalReps)}) — no extra cut stacked.`;
      } else if (fallbackEp) {
        const lighter = computeSuggestedLighterOverride({
          targetEp: {
            ...fallbackEp,
            loadMode,
            incrementLb,
            activeVariationId: resolvedVar.activeVariationId,
            exerciseName: resolvedVar.name,
            variationEquipment: resolvedVar.equipment,
          },
          refLoadLb: startingTopLoadLb,
          refReps: startingFinalReps,
          assumptions,
        });
        if (lighter) {
          startingTopLoadLb = lighter.loadLb;
          startingFinalReps = lighter.reps;
          adjustmentNote = `Unresolved repeated difficulty (${flag.weekLabel}) — proposed lighter start ${formatTargetLabel(loadMode, lighter.loadLb, lighter.reps)}.`;
        } else {
          adjustmentNote = `Unresolved repeated difficulty (${flag.weekLabel}) — review starting target before Week 1.`;
        }
      }
    } else if (hasUnresolvedPlateau && flag) {
      adjustmentNote = `3-session plateau (${flag.weekLabel}) — consider adjusting load/reps or rotating variation.`;
    }

    // Double-check no-rack and Apartment single-pulley planning limits
    const varMeta = getVariationsForSlot(ex.id).find((v) => v.id === resolvedVar.activeVariationId);
    if (varMeta?.noRackLift && startingTopLoadLb !== null) {
      const limit =
        varMeta.noRackLift === 'press'
          ? assumptions.noRackPressLimitLb
          : assumptions.noRackSquatLimitLb;
      if (startingTopLoadLb > limit && fallbackEp?.gym === 'Apartment') {
        startingTopLoadLb = limit;
        adjustmentNote = `${adjustmentNote ? `${adjustmentNote} ` : ''}Capped to ${limit} lb apartment no-rack limit.`;
      }
    } else if (
      startingTopLoadLb !== null &&
      isApartmentPulley(fallbackEp?.gym ?? ex.gym, loadMode, resolvedVar.equipment, resolvedVar.name) &&
      startingTopLoadLb > assumptions.pulleyLimitLb
    ) {
      startingTopLoadLb = assumptions.pulleyLimitLb;
      adjustmentNote = `${adjustmentNote ? `${adjustmentNote} ` : ''}Capped to ${assumptions.pulleyLimitLb} lb Apartment pulley safety limit.`;
    }

    return {
      exerciseId: ex.id,
      exerciseName: resolvedVar.name,
      baseExerciseName: ex.name,
      day: ex.day,
      gym: ex.gym,
      category: ex.category,
      activeVariationId: resolvedVar.activeVariationId,
      ...(resolvedVar.activeVariationId === 'custom'
        ? { customVariationName: resolvedVar.name }
        : {}),
      loadMode,
      incrementLb,
      startingTopLoadLb,
      startingFinalReps: Math.max(1, Math.round(startingFinalReps)),
      priorTargetLabel,
      hasUnresolvedDifficulty,
      hasUnresolvedPlateau,
      alreadyReduced,
      adjustmentNote,
    };
  });

  // Build transparent, editable focus suggestions
  const focusSuggestions: string[] = [];
  const diffFlags = exercises.filter((e) => e.hasUnresolvedDifficulty);
  const plateauFlags = exercises.filter((e) => e.hasUnresolvedPlateau);
  if (diffFlags.length > 0) {
    focusSuggestions.push(
      `Manage recovery and crisp reps on repeated-difficulty lifts: ${diffFlags.map((e) => e.exerciseName).join(', ')}.`
    );
  }
  if (plateauFlags.length > 0) {
    focusSuggestions.push(
      `Break 3-session plateaus via rep-range or variation check on: ${plateauFlags.map((e) => e.exerciseName).join(', ')}.`
    );
  }
  const unmetBig3 = reassess.big3Progression.filter((b) => !b.isMaintaining);
  const maintainingBig3 = reassess.big3Progression.filter((b) => b.isMaintaining);
  if (unmetBig3.length > 0) {
    focusSuggestions.push(
      `Continue driving toward goal weights on ${unmetBig3.map((b) => `${b.label} (${b.goalLb} lb)`).join(', ')}.`
    );
  }
  if (maintainingBig3.length > 0) {
    focusSuggestions.push(
      `Hold maintenance mode on ${maintainingBig3.map((b) => b.label).join(', ')} to free aerobic recovery.`
    );
  }
  if (reassess.consistency.droppedWorkouts > 0) {
    focusSuggestions.push(
      `Protect weekend buffer days — ${reassess.consistency.droppedWorkouts} workout${reassess.consistency.droppedWorkouts === 1 ? ' was' : 's were'} dropped in ${sourceBlock.name}.`
    );
  }
  if (vo2Milestone?.latest !== null && vo2Milestone?.latest !== undefined && !vo2TargetReached) {
    focusSuggestions.push(
      `Drive VO2 max from ${vo2Milestone.latest.toFixed(1)} toward Phase ${currentPhaseBlueprint.phaseNumber} target ${vo2PhaseTarget.toFixed(1)} ml/kg/min (long-term ${assumptions.longTermVo2Target}).`
    );
  } else if (vo2Milestone?.latest == null) {
    focusSuggestions.push(
      `Log Garmin VO2 max readings to anchor your baseline toward the ${vo2PhaseTarget.toFixed(1)} ml/kg/min phase target (long-term ${assumptions.longTermVo2Target}).`
    );
  }
  const nextPhaseMeta = getMacroPhase(activeMacroPhase);
  focusSuggestions.push(nextPhaseMeta.focusSummary);

  return {
    draftBlockId,
    sourceBlockId: sourceBlock.id,
    sourceBlockName: sourceBlock.name,
    blockNumber: nextBlockNumber,
    name: `Block ${nextBlockNumber}`,
    week1Monday,
    activeMacroPhase,
    benchGoalLb: assumptions.benchGoalLb,
    squatGoalLb: assumptions.squatGoalLb,
    deadliftGoalLb: assumptions.deadliftGoalLb,
    rhrAspiration: assumptions.rhrAspiration,
    longTermVo2Target: assumptions.longTermVo2Target,
    noRackPressLimitLb: assumptions.noRackPressLimitLb,
    noRackSquatLimitLb: assumptions.noRackSquatLimitLb,
    focusSuggestions,
    exercises,
    alreadyGeneratedBlockId,
  };
}

export function confirmNextBlockDraft(
  store: MultiBlockWorkbookState,
  draft: NextBlockDraft,
  now = Date.now()
): { nextStore: MultiBlockWorkbookState; createdBlock: TrainingBlock; alreadyExisted: boolean } {
  const existing = store.blocks.find((b) => b.id === draft.draftBlockId);
  if (existing) {
    return {
      nextStore: setActiveBlockId(store, existing.id),
      createdBlock: existing,
      alreadyExisted: true,
    };
  }
  if (store.blocks.length >= MAX_CLOUD_BLOCKS) {
    throw new Error(`Maximum of ${MAX_CLOUD_BLOCKS} blocks reached.`);
  }
  if (draft.blockNumber < 1 || draft.blockNumber > MAX_BLOCK_NUMBER) {
    throw new Error(`Block number must be between 1 and ${MAX_BLOCK_NUMBER}.`);
  }

  const sourceBlock = getBlockById(store, draft.sourceBlockId) ?? getActiveBlock(store);
  const blank = createDefaultTrainingState();

  const cleanFocusNotes = draft.focusSuggestions
    .map((line) => line.trim())
    .filter(Boolean);

  const exerciseConfigs: TrainingState['exerciseConfigs'] = { ...blank.exerciseConfigs };
  const templateById = new Map(EXERCISE_TEMPLATES.map((t) => [t.id, t]));

  for (const seed of draft.exercises) {
    const template = templateById.get(seed.exerciseId);
    if (!template) continue;
    const prevCfg = sourceBlock.state.exerciseConfigs[seed.exerciseId];
    const nextReps = Math.max(1, Math.min(MAX_TARGET_FINAL_REPS, Math.round(seed.startingFinalReps)));
    const nextTopLoad =
      seed.loadMode === 'Bodyweight'
        ? null
        : seed.startingTopLoadLb !== null && Number.isFinite(seed.startingTopLoadLb) && seed.startingTopLoadLb > 0
          ? seed.startingTopLoadLb
          : null;

    exerciseConfigs[seed.exerciseId] = {
      loadMode: seed.loadMode,
      topLoadLb: nextTopLoad,
      incrementLb: seed.loadMode === 'Bodyweight' ? null : seed.incrementLb,
      ratios: prevCfg?.ratios ?? template.defaultRatios,
      selectedVariationId: seed.activeVariationId,
      ...(seed.activeVariationId === 'custom' && seed.customVariationName?.trim()
        ? { customVariationName: seed.customVariationName.trim() }
        : {}),
      ...(prevCfg?.restSecOverride !== undefined
        ? { restSecOverride: prevCfg.restSecOverride }
        : {}),
      ...(nextReps !== template.targetFinalReps ? { targetFinalReps: nextReps } : {}),
    };
  }

  const rawState: TrainingState = {
    version: 1,
    assumptions: {
      ...sourceBlock.state.assumptions,
      laterBlock: true,
      week1Monday: draft.week1Monday.trim(),
      activeMacroPhase: draft.activeMacroPhase,
      benchGoalLb: draft.benchGoalLb,
      squatGoalLb: draft.squatGoalLb,
      deadliftGoalLb: draft.deadliftGoalLb,
      rhrAspiration: draft.rhrAspiration,
      longTermVo2Target: draft.longTermVo2Target,
      noRackPressLimitLb: draft.noRackPressLimitLb,
      noRackSquatLimitLb: draft.noRackSquatLimitLb,
      breakDays: {},
      vacationWeeks: [],
    },
    exerciseConfigs,
    sessionLogs:
      cleanFocusNotes.length > 0
        ? {
            'w1-Monday': {
              actualMin: null,
              actualMode: '',
              avgHr: null,
              hardMin: null,
              status: '',
              notes: `Block Focus:\n${cleanFocusNotes.map((line) => `- ${line}`).join('\n')}`,
            },
          }
        : {},
    setLogs: {},
    exerciseNotes: {},
    garminDaily: {},
    treadmillTests: {},
  };

  const normalizedState = validateAndNormalizeState(rawState) ?? rawState;
  const trimmedName = draft.name.trim().slice(0, 80) || `Block ${draft.blockNumber}`;
  const ts = Math.max(1, Math.round(now));

  const createdBlock: TrainingBlock = {
    id: draft.draftBlockId,
    blockNumber: draft.blockNumber,
    name: trimmedName,
    createdAt: ts,
    updatedAt: ts,
    state: normalizedState,
  };

  return {
    nextStore: appendBlock(store, createdBlock, true),
    createdBlock,
    alreadyExisted: false,
  };
}
