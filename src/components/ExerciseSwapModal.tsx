import { AlertTriangle, ArrowLeftRight, Check, RotateCcw, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getVariationsForSlot } from '../data/exerciseVariations';
import { EXERCISE_TEMPLATES } from '../data/templateData';
import type { ExerciseConfigOverride, ExerciseVariation, LoadMode } from '../engine/types';

interface ExerciseSwapModalProps {
  slotId: string | null;
  config: ExerciseConfigOverride | null;
  onClose: () => void;
  onApply: (slotId: string, patch: Partial<ExerciseConfigOverride>) => void;
}

export function ExerciseSwapModal({
  slotId,
  config,
  onClose,
  onApply,
}: ExerciseSwapModalProps) {
  const [selectedId, setSelectedId] = useState<string>('');
  const [clearLoadOnModeChange, setClearLoadOnModeChange] = useState(true);
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customLoadMode, setCustomLoadMode] = useState<LoadMode>('Total');
  const [customIncrement, setCustomIncrement] = useState<string>('5');

  const slot = slotId ? EXERCISE_TEMPLATES.find((e) => e.id === slotId) ?? null : null;
  const variations = slot ? getVariationsForSlot(slot.id) : [];

  useEffect(() => {
    if (!slot || !config) return;
    if (config.customVariationName && config.customVariationName.trim().length > 0) {
      setSelectedId('custom');
      setShowCustom(true);
      setCustomName(config.customVariationName);
      setCustomLoadMode(config.loadMode);
      setCustomIncrement(config.incrementLb !== null ? String(config.incrementLb) : '');
    } else {
      setSelectedId(config.selectedVariationId ?? slot.id);
      setShowCustom(false);
      setCustomName('');
      setCustomLoadMode(config.loadMode);
      setCustomIncrement(config.incrementLb !== null ? String(config.incrementLb) : '5');
    }
    setClearLoadOnModeChange(true);
  }, [slot, config]);

  useEffect(() => {
    if (!slotId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slotId, onClose]);

  if (!slot || !config) return null;

  const chosenVariation: ExerciseVariation | undefined = variations.find(
    (v) => v.id === selectedId
  );
  const pendingLoadMode: LoadMode = showCustom
    ? customLoadMode
    : (chosenVariation?.loadMode ?? config.loadMode);
  const loadModeChanged = pendingLoadMode !== config.loadMode;

  const handleSelectVariation = (v: ExerciseVariation) => {
    setShowCustom(false);
    setSelectedId(v.id);
  };

  const handleApply = () => {
    if (showCustom) {
      const trimmed = customName.trim();
      if (!trimmed) return;
      const incParsed =
        customLoadMode === 'Bodyweight'
          ? null
          : Math.max(0.5, Number(customIncrement) || 5);
      onApply(slot.id, {
        selectedVariationId: undefined,
        customVariationName: trimmed,
        loadMode: customLoadMode,
        incrementLb: incParsed,
        ...(customLoadMode === 'Bodyweight' || (loadModeChanged && clearLoadOnModeChange)
          ? { topLoadLb: null }
          : {}),
      });
      onClose();
      return;
    }

    if (!chosenVariation) return;
    onApply(slot.id, {
      selectedVariationId: chosenVariation.isDefault ? undefined : chosenVariation.id,
      customVariationName: undefined,
      loadMode: chosenVariation.loadMode,
      incrementLb: chosenVariation.incrementLb,
      ...(chosenVariation.loadMode === 'Bodyweight' ||
      (loadModeChanged && clearLoadOnModeChange)
        ? { topLoadLb: null }
        : {}),
    });
    onClose();
  };

  const handleResetDefault = () => {
    const modeChanged = slot.loadMode !== config.loadMode;
    onApply(slot.id, {
      selectedVariationId: undefined,
      customVariationName: undefined,
      loadMode: slot.loadMode,
      incrementLb: slot.defaultIncrementLb,
      ...(modeChanged ? { topLoadLb: slot.defaultTopLoadLb } : {}),
    });
    onClose();
  };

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
        className="w-full sm:max-w-lg glass-card rounded-t-3xl sm:rounded-3xl border border-white/15 overflow-hidden max-h-[88vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-cyan-300 text-[11px] font-bold uppercase tracking-wider">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Swap Exercise Variation</span>
            </div>
            <h2 className="font-display font-bold text-white text-base sm:text-lg mt-0.5 truncate">
              {slot.name}
            </h2>
            <p className="text-[11px] text-slate-400">
              {slot.day} · {slot.gym} · {slot.category} slot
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

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
          {variations.map((v) => {
            const active = !showCustom && selectedId === v.id;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => handleSelectVariation(v)}
                className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                  active
                    ? 'bg-cyan-500/15 border-cyan-400/50 shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                    : 'bg-white/[0.03] border-white/8 hover:bg-white/[0.06]'
                }`}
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
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10px]">
                      <span className="px-2 py-0.5 rounded-md bg-white/6 text-slate-300">
                        {v.equipment}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-200 border border-cyan-400/20">
                        {v.gymFit}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-white/6 text-slate-400 font-tabular">
                        {v.loadMode}
                        {v.incrementLb ? ` · +${v.incrementLb} lb` : ''}
                      </span>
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
                <p className="text-[11px] text-slate-400 leading-relaxed">{v.cue}</p>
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
              onClick={() => {
                setShowCustom(true);
                setSelectedId('custom');
              }}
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
                  placeholder="e.g. Chest-supported T-bar row"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-[#090D16] border border-white/15 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-lime-400/60"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Custom exercise load mode"
                    value={customLoadMode}
                    onChange={(e) => setCustomLoadMode(e.target.value as LoadMode)}
                    className="h-10 px-2.5 rounded-xl bg-[#090D16] border border-white/15 text-xs text-white"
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
                    className="h-10 px-2.5 rounded-xl bg-[#090D16] border border-white/15 font-tabular text-xs text-white disabled:opacity-40"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Load Mode Change Warning */}
          {loadModeChanged && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/35 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <div>
                  Load convention changes from <strong>{config.loadMode}</strong> to{' '}
                  <strong>{pendingLoadMode}</strong>.
                </div>
              </div>
              {pendingLoadMode !== 'Bodyweight' && (
                <label className="flex items-center gap-2 text-[11px] text-amber-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearLoadOnModeChange}
                    onChange={(e) => setClearLoadOnModeChange(e.target.checked)}
                    className="accent-amber-400 rounded"
                  />
                  Clear W1 top load to recalibrate safely
                </label>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 bg-[#0A0E17]/90 safe-pb">
          <button
            type="button"
            onClick={handleResetDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/6 hover:bg-white/12 text-slate-300 border border-white/10 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Default
          </button>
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
              className="px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-45 text-slate-950 text-xs font-bold shadow-[0_0_18px_rgba(34,211,238,0.28)] cursor-pointer"
            >
              Apply Swap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
