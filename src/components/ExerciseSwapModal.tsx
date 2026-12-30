import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarRange,
  Check,
  History,
  MapPin,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getVariationsForSlot } from '../data/exerciseVariations';
import { EXERCISE_TEMPLATES } from '../data/templateData';
import { APT_PULLEY_MAX_LB, getNoRackLimitLb, isApartmentPulley } from '../engine/gymRules';
import { weekLabel } from '../engine/schedule';
import {
  findLastLoggedTopLoadForVariation,
  isVariationAvailableAtGym,
  type ApplySwapParams,
} from '../engine/swaps';
import type {
  ComputedExercisePlan,
  ComputedWorkbook,
  DayOfWeek,
  ExerciseConfigOverride,
  ExerciseVariation,
  GlobalAssumptions,
  GymLocation,
  LoadMode,
  SwapScope,
} from '../engine/types';

export interface SwapModalContext {
  slotId: string;
  week?: number;
  day?: DayOfWeek;
  gym: GymLocation;
  currentPlan?: ComputedExercisePlan;
  hasEnteredSetWeights?: boolean;
}

interface ExerciseSwapModalProps {
  context: SwapModalContext | null;
  config: ExerciseConfigOverride | null;
  computed: ComputedWorkbook;
  assumptions: GlobalAssumptions;
  onClose: () => void;
  onApplySwap: (params: ApplySwapParams) => void;
  onRevertSessionSwap?: (week: number, day: DayOfWeek, slotId: string) => void;
}

export function ExerciseSwapModal({
  context,
  config,
  computed,
  assumptions,
  onClose,
  onApplySwap,
  onRevertSessionSwap,
}: ExerciseSwapModalProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [scope, setScope] = useState<SwapScope>('session');
  const [showAllGyms, setShowAllGyms] = useState(false);
  const [topLoadInput, setTopLoadInput] = useState('');
  const [recalledLabel, setRecalledLabel] = useState<string | null>(null);
  const [clearEnteredWeights, setClearEnteredWeights] = useState(false);
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customLoadMode, setCustomLoadMode] = useState<LoadMode>('Total');
  const [customIncrement, setCustomIncrement] = useState<string>('5');

  const slot = context
    ? (EXERCISE_TEMPLATES.find((e) => e.id === context.slotId) ?? null)
    : null;
  const allVariations = useMemo(
    () => (slot ? getVariationsForSlot(slot.id) : []),
    [slot]
  );

  const isSessionContext = Boolean(
    context && context.week !== undefined && context.day !== undefined
  );
  const activeGym: GymLocation = context?.gym ?? slot?.gym ?? 'Office';
  const currentPlan = context?.currentPlan;
  const currentActiveVarId =
    currentPlan?.activeVariationId ?? config?.selectedVariationId ?? slot?.id ?? '';
  const currentActiveName = currentPlan?.exerciseName ?? slot?.name ?? '';
  const currentLoadMode: LoadMode = currentPlan?.loadMode ?? config?.loadMode ?? 'Total';

  const matchingVariations = useMemo(
    () => allVariations.filter((v) => isVariationAvailableAtGym(v.gymFit, activeGym)),
    [allVariations, activeGym]
  );
  const visibleVariations = showAllGyms ? allVariations : matchingVariations;

  const recalledByVarId = useMemo(() => {
    const map = new Map<string, { topLoadLb: number; week: number; day: DayOfWeek }>();
    if (!context) return map;
    for (const v of allVariations) {
      const found = findLastLoggedTopLoadForVariation(computed, {
        variationId: v.id,
        name: v.name,
        loadMode: v.loadMode,
        beforeOrAtWeek: context.week,
      });
      if (found) map.set(v.id, found);
    }
    return map;
  }, [allVariations, computed, context]);

  useEffect(() => {
    if (!slot || !config || !context) return;
    setScope(isSessionContext ? 'session' : 'all-unlogged');
    setShowAllGyms(false);
    setClearEnteredWeights(false);
    setRecalledLabel(null);
    setTopLoadInput('');

    if (currentActiveVarId === 'custom') {
      setSelectedId('custom');
      setShowCustom(true);
      setCustomName(currentActiveName);
      setCustomLoadMode(currentLoadMode);
      setCustomIncrement(
        (currentPlan?.incrementLb ?? config.incrementLb) !== null
          ? String(currentPlan?.incrementLb ?? config.incrementLb)
          : '5'
      );
    } else {
      setSelectedId(currentActiveVarId);
      setShowCustom(false);
      setCustomName('');
      setCustomLoadMode(currentLoadMode);
      setCustomIncrement(
        (currentPlan?.incrementLb ?? config.incrementLb) !== null
          ? String(currentPlan?.incrementLb ?? config.incrementLb)
          : '5'
      );
    }
  }, [
    context,
    slot,
    config,
    isSessionContext,
    currentActiveVarId,
    currentActiveName,
    currentLoadMode,
    currentPlan?.incrementLb,
  ]);

  useEffect(() => {
    if (!context) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [context, onClose]);

  if (!context || !slot || !config) return null;

  const chosenVariation: ExerciseVariation | undefined = allVariations.find(
    (v) => v.id === selectedId
  );
  const pendingLoadMode: LoadMode = showCustom
    ? customLoadMode
    : (chosenVariation?.loadMode ?? currentLoadMode);
  const loadModeChanged = pendingLoadMode !== currentLoadMode;
  const exerciseChanged = showCustom
    ? customName.trim().toLowerCase() !== currentActiveName.trim().toLowerCase()
    : Boolean(chosenVariation && chosenVariation.id !== currentActiveVarId);
  const needsRecalibration = exerciseChanged || loadModeChanged;
  const noRackLimitLb = showCustom
    ? null
    : getNoRackLimitLb(chosenVariation?.noRackLift, activeGym, assumptions);
  const isHomePulleyCapped =
    !showCustom &&
    Boolean(
      chosenVariation &&
        isApartmentPulley(
          activeGym,
          chosenVariation.loadMode,
          chosenVariation.equipment,
          chosenVariation.name
        )
    );
  const isSpecialtyBig3 =
    !showCustom && Boolean(slot.tracksE1rm && chosenVariation?.excludeFromBig3);

  const applyRecallForVariation = (v: ExerciseVariation) => {
    if (v.loadMode === 'Bodyweight') {
      setTopLoadInput('');
      setRecalledLabel(null);
      return;
    }
    const found = recalledByVarId.get(v.id);
    if (found) {
      setTopLoadInput(String(found.topLoadLb));
      setRecalledLabel(`Recalled from ${weekLabel(found.week)} ${found.day.slice(0, 3)}`);
    } else {
      setTopLoadInput('');
      setRecalledLabel(null);
    }
  };

  const handleSelectVariation = (v: ExerciseVariation) => {
    setShowCustom(false);
    setSelectedId(v.id);
    const modeDiff = v.loadMode !== currentLoadMode;
    setClearEnteredWeights(Boolean(context.hasEnteredSetWeights && modeDiff));
    if (v.id !== currentActiveVarId) {
      applyRecallForVariation(v);
    } else {
      setTopLoadInput('');
      setRecalledLabel(null);
    }
  };

  const handleSelectCustom = () => {
    setShowCustom(true);
    setSelectedId('custom');
    setRecalledLabel(null);
    const modeDiff = customLoadMode !== currentLoadMode;
    setClearEnteredWeights(Boolean(context.hasEnteredSetWeights && modeDiff));
  };

  const handleCustomLoadModeChange = (nextMode: LoadMode) => {
    setCustomLoadMode(nextMode);
    if (nextMode === 'Bodyweight') {
      setTopLoadInput('');
      setRecalledLabel(null);
    }
    setClearEnteredWeights(
      Boolean(context.hasEnteredSetWeights && nextMode !== currentLoadMode)
    );
  };

  const parseTopLoad = (): number | null => {
    if (pendingLoadMode === 'Bodyweight') return null;
    const trimmed = topLoadInput.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  const handleApply = () => {
    if (showCustom) {
      const trimmed = customName.trim();
      if (!trimmed) return;
      const incParsed =
        customLoadMode === 'Bodyweight'
          ? null
          : Math.max(0.5, Number(customIncrement) || 5);
      onApplySwap({
        slotId: slot.id,
        scope,
        week: context.week,
        day: context.day,
        customName: trimmed,
        loadMode: customLoadMode,
        incrementLb: incParsed,
        topLoadLb: parseTopLoad(),
        clearEnteredSetLoads: context.hasEnteredSetWeights ? clearEnteredWeights : false,
      });
      onClose();
      return;
    }

    if (!chosenVariation) return;
    onApplySwap({
      slotId: slot.id,
      scope,
      week: context.week,
      day: context.day,
      variationId: chosenVariation.id,
      loadMode: chosenVariation.loadMode,
      incrementLb: chosenVariation.incrementLb,
      topLoadLb: parseTopLoad(),
      clearEnteredSetLoads: context.hasEnteredSetWeights ? clearEnteredWeights : false,
    });
    onClose();
  };

  const handleResetDefault = () => {
    const isAlreadyDefault = currentActiveVarId === slot.id && currentLoadMode === slot.loadMode;
    onApplySwap({
      slotId: slot.id,
      scope: isSessionContext ? 'remaining' : 'all-unlogged',
      week: context.week,
      day: context.day,
      variationId: slot.id,
      loadMode: slot.loadMode,
      incrementLb: slot.defaultIncrementLb,
      topLoadLb: isAlreadyDefault
        ? (currentPlan?.baseTopLb ?? slot.defaultTopLoadLb)
        : null,
      clearEnteredSetLoads: false,
    });
    onClose();
  };

  const handleRevert = () => {
    if (context.week === undefined || !context.day || !onRevertSessionSwap) return;
    onRevertSessionSwap(context.week, context.day, slot.id);
    onClose();
  };

  const contextWeekLabel = context.week !== undefined ? weekLabel(context.week) : '';
  const submitLabel =
    scope === 'session'
      ? 'Swap This Workout'
      : scope === 'remaining' && context.week !== undefined
        ? `Swap ${contextWeekLabel}–W12`
        : 'Apply Swap';

  const hiddenCount = allVariations.length - matchingVariations.length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Swap exercise for ${slot.name}`}
        className="w-full sm:max-w-lg glass-card rounded-t-[var(--alpine-panel-radius)] sm:rounded-[var(--alpine-panel-radius)] border border-[var(--alpine-line)] overflow-hidden max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--alpine-line)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[var(--alpine-accent)] text-[11px] font-bold uppercase tracking-wider">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap Exercise Variation</span>
            </div>
            <h2 className="font-display font-bold text-white text-base sm:text-lg mt-0.5 truncate">
              {currentActiveName}
            </h2>
            <p className="text-[11px] text-[var(--alpine-muted)]">
              {isSessionContext ? `${contextWeekLabel} ${context.day}` : slot.day} · {activeGym} gym ·{' '}
              {slot.category} slot
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close swap modal"
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scope Selector + Gym Filter */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/8 bg-white/[0.015] space-y-2.5">
          {isSessionContext ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setScope('session')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  scope === 'session'
                    ? 'bg-violet-500/18 border-violet-400/50 text-white'
                    : 'bg-white/[0.03] border-white/8 text-[var(--alpine-muted)] hover:bg-white/[0.06]'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ArrowLeftRight className="w-3.5 h-3.5 text-violet-300" />
                  This workout only
                </div>
                <div className="text-[10px] opacity-75 mt-0.5">
                  {contextWeekLabel} {context.day?.slice(0, 3)} only · future unchanged
                </div>
              </button>
              <button
                type="button"
                onClick={() => setScope('remaining')}
                className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  scope === 'remaining'
                    ? 'bg-cyan-500/18 border-cyan-400/50 text-white'
                    : 'bg-white/[0.03] border-white/8 text-[var(--alpine-muted)] hover:bg-white/[0.06]'
                }`}
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5 text-[var(--alpine-accent)]" />
                  This &amp; remaining
                </div>
                <div className="text-[10px] opacity-75 mt-0.5">
                  {contextWeekLabel}–W12 · earlier weeks kept
                </div>
              </button>
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-cyan-500/10 border border-cyan-400/25 text-[11px] text-[var(--alpine-accent)] flex items-center gap-2">
              <History className="w-3.5 h-3.5 shrink-0" />
              <span>
                Applies to all unlogged weeks · past logged sessions keep their recorded exercise.
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
              <MapPin className="w-3.5 h-3.5 text-[var(--alpine-accent)]" />
              {showAllGyms
                ? `Showing all gyms (${allVariations.length})`
                : `${activeGym} gym equipment (${matchingVariations.length})`}
            </span>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllGyms((v) => !v)}
                className="text-[var(--alpine-accent)] hover:text-[var(--alpine-accent)] font-semibold cursor-pointer"
              >
                {showAllGyms
                  ? `${activeGym} only (${matchingVariations.length})`
                  : `Show all gyms (${allVariations.length})`}
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5 flex-1">
          {visibleVariations.map((v) => {
            const active = !showCustom && selectedId === v.id;
            const isCurrent = v.id === currentActiveVarId;
            const fitsGym = isVariationAvailableAtGym(v.gymFit, activeGym);
            const recalled = recalledByVarId.get(v.id);
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelectVariation(v)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                    : 'bg-white/[0.03] border-white/8 hover:bg-white/[0.06]'
                } ${!fitsGym ? 'opacity-80' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm text-white flex flex-wrap items-center gap-1.5">
                      <span>{v.name}</span>
                      {v.isDefault && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                          Default
                        </span>
                      )}
                      {isCurrent && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-lime-500/15 text-[#b3dca2] border border-lime-400/25">
                          Current
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                      <span className="px-2 py-0.5 rounded-md bg-white/6 text-slate-300">
                        {v.equipment}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border ${
                          fitsGym
                            ? 'bg-cyan-500/10 text-[var(--alpine-accent)] border-cyan-400/20'
                            : 'bg-amber-500/10 text-[#eaca9f] border-amber-400/30'
                        }`}
                      >
                        {v.gymFit}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/6 text-[var(--alpine-muted)] font-tabular">
                        {v.loadMode}
                        {v.incrementLb ? ` · +${v.incrementLb} lb` : ''}
                      </span>
                      {recalled && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-300 border border-emerald-400/25 font-tabular">
                          Last: {recalled.topLoadLb} lb ({weekLabel(recalled.week)})
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center border ${
                      active
                        ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                        : 'border-white/15 bg-white/5 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </div>
                </div>
                <p className="text-[11px] text-[var(--alpine-muted)] leading-relaxed">{v.cue}</p>
              </button>
            );
          })}

          {/* Custom Exercise Option */}
          <div
            className={`p-3.5 rounded-2xl border transition-all space-y-3 ${
              showCustom
                ? 'bg-lime-500/10 border-lime-400/40'
                : 'bg-white/[0.02] border-dashed border-white/15'
            }`}
          >
            <button
              type="button"
              onClick={handleSelectCustom}
              className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-lime-200">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Custom Exercise Name</span>
              </div>
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                  showCustom
                    ? 'bg-lime-400 border-lime-300 text-slate-950'
                    : 'border-white/15 bg-white/5 text-transparent'
                }`}
              >
                <Check className="w-3 h-3" />
              </div>
            </button>

            {showCustom && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  placeholder="e.g. Cable pullover"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm text-white placeholder:text-slate-500"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Custom exercise load mode"
                    value={customLoadMode}
                    onChange={(e) => handleCustomLoadModeChange(e.target.value as LoadMode)}
                    className="h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-xs text-white"
                  >
                    <option value="Total">Total</option>
                    <option value="Per hand">Per hand</option>
                    <option value="Per side">Per side</option>
                    <option value="Bodyweight">Bodyweight</option>
                  </select>
                  <input
                    type="number"
                    step="0.5"
                    disabled={customLoadMode === 'Bodyweight'}
                    placeholder="Inc lb (e.g. 5)"
                    value={customIncrement}
                    onChange={(e) => setCustomIncrement(e.target.value)}
                    className="h-10 px-2.5 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white disabled:opacity-40"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Load Recalibration Panel */}
          {needsRecalibration && (
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 ${
                loadModeChanged
                  ? 'bg-amber-500/10 border-amber-400/35'
                  : 'bg-cyan-500/8 border-cyan-400/25'
              }`}
            >
              <div className="flex items-start gap-2 text-xs text-slate-100">
                <AlertTriangle
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    loadModeChanged ? 'text-[#eaca9f]' : 'text-[var(--alpine-accent)]'
                  }`}
                />
                <div className="space-y-0.5">
                  {loadModeChanged ? (
                    <div>
                      Load convention changes from <strong>{currentLoadMode}</strong> to{' '}
                      <strong>{pendingLoadMode}</strong>. Target weight is reset so mismatched
                      loads are never prescribed.
                    </div>
                  ) : (
                    <div>
                      Different machine/leverage — target weight is cleared unless you set a
                      starting top load below.
                    </div>
                  )}
                </div>
              </div>

              {pendingLoadMode !== 'Bodyweight' && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold uppercase tracking-wider text-slate-300">
                      Starting top load (lb, optional)
                    </span>
                    {recalledLabel && (
                      <span className="text-emerald-300 font-semibold">{recalledLabel}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      step="2.5"
                      inputMode="decimal"
                      aria-label="Starting top load"
                      placeholder="Leave blank to log on sets"
                      value={topLoadInput}
                      onChange={(e) => {
                        setTopLoadInput(e.target.value);
                        setRecalledLabel(null);
                      }}
                      className="flex-1 h-9 px-3 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-xs text-white placeholder:text-slate-500"
                    />
                    {topLoadInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setTopLoadInput('');
                          setRecalledLabel(null);
                        }}
                        className="px-2.5 h-9 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] text-slate-300 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  {noRackLimitLb !== null && (
                    <p className="text-[11px] text-slate-300">
                      No safety bars here, so this is never planned above {noRackLimitLb} lb. Change
                      the limit in More.
                    </p>
                  )}
                  {isHomePulleyCapped && (
                    <p className="text-[11px] text-[#eaca9f]/90">
                      Single-pulley safety limit: never planned above {APT_PULLEY_MAX_LB} lb. Build
                      reps once you hit {APT_PULLEY_MAX_LB} lb.
                    </p>
                  )}
                  {isSpecialtyBig3 && (
                    <p className="text-[11px] text-slate-300">
                      Specialty lift — tracked on its own progression, excluded from Big 3 e1RM and
                      goal weight.
                    </p>
                  )}
                </div>
              )}

              {context.hasEnteredSetWeights && (
                <label className="flex items-center gap-2 text-[11px] text-[#eaca9f] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearEnteredWeights}
                    onChange={(e) => setClearEnteredWeights(e.target.checked)}
                    className="accent-amber-400 rounded"
                  />
                  Clear weights already typed on today&apos;s sets
                </label>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-[var(--alpine-line)] flex flex-wrap items-center justify-between gap-2 bg-[var(--alpine-sidebar)] safe-pb">
          {currentPlan?.isSessionSwap && isSessionContext && onRevertSessionSwap ? (
            <button
              type="button"
              onClick={handleRevert}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-violet-500/15 hover:bg-violet-500/25 text-violet-200 border border-violet-400/35 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Revert to Planned
            </button>
          ) : (
            <button
              type="button"
              onClick={handleResetDefault}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset to Default
            </button>
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={showCustom && !customName.trim()}
              onClick={handleApply}
              className="px-4 py-2.5 rounded-xl bg-[var(--alpine-accent)] hover:brightness-105 disabled:opacity-45 text-[var(--alpine-on-accent)] text-xs font-bold cursor-pointer"
            >
              {submitLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
