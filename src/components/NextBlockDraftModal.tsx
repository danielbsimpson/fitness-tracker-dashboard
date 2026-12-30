import { AlertTriangle, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { getVariationsForSlot } from '../data/exerciseVariations';
import { DAYS_ORDER } from '../data/templateData';
import type { DraftExerciseSeed, NextBlockDraft } from '../engine/types';

interface NextBlockDraftModalProps {
  draft: NextBlockDraft | null;
  onClose: () => void;
  onConfirm: (editedDraft: NextBlockDraft) => void;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function NextBlockDraftModal({
  draft,
  onClose,
  onConfirm,
}: NextBlockDraftModalProps) {
  const [edited, setEdited] = useState<NextBlockDraft | null>(draft);
  const [newFocus, setNewFocus] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEdited(draft ? structuredClone(draft) : null);
    setNewFocus('');
    setSearch('');
    setError(null);
  }, [draft]);

  useEffect(() => {
    if (!draft) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [draft, onClose]);

  const filteredByDay = useMemo(() => {
    if (!edited) return [];
    const q = search.trim().toLowerCase();
    return DAYS_ORDER.map((day) => ({
      day,
      exercises: edited.exercises.filter(
        (ex) =>
          ex.day === day &&
          (!q ||
            ex.exerciseName.toLowerCase().includes(q) ||
            ex.baseExerciseName.toLowerCase().includes(q))
      ),
    })).filter((g) => g.exercises.length > 0);
  }, [edited, search]);

  if (!edited) return null;

  const updateExercise = (exerciseId: string, patch: Partial<DraftExerciseSeed>) => {
    setEdited((prev) =>
      prev
        ? {
            ...prev,
            exercises: prev.exercises.map((e) =>
              e.exerciseId === exerciseId ? { ...e, ...patch } : e
            ),
          }
        : prev
    );
  };

  const handleAddFocus = () => {
    const trimmed = newFocus.trim();
    if (!trimmed) return;
    setEdited((prev) =>
      prev ? { ...prev, focusSuggestions: [...prev.focusSuggestions, trimmed] } : prev
    );
    setNewFocus('');
  };

  const handleSubmit = () => {
    if (!edited.name.trim()) {
      setError('Enter a block name.');
      return;
    }
    if (!ISO_DATE_RE.test(edited.week1Monday.trim())) {
      setError('Enter a valid Week 1 Monday date (YYYY-MM-DD).');
      return;
    }
    setError(null);
    onConfirm(edited);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Draft ${edited.name}`}
    >
      <div className="w-full sm:max-w-3xl max-h-[92dvh] flex flex-col rounded-t-[var(--alpine-panel-radius)] sm:rounded-[var(--alpine-panel-radius)] bg-[var(--alpine-card)] border border-[var(--alpine-line)] shadow-2xl overflow-hidden">
        {/* Sticky Header */}
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-[var(--alpine-line)] bg-[var(--alpine-sidebar)] shrink-0">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]">
              Next 12-Week Block Draft · From {edited.sourceBlockName}
            </p>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate mt-0.5">
              Review &amp; Edit {edited.name}
            </h2>
            <p className="text-[11px] text-[var(--alpine-muted)] mt-0.5">
              Canceling leaves {edited.sourceBlockName} and all prior blocks completely untouched.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft modal"
            className="w-10 h-10 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5">
          {edited.alreadyGeneratedBlockId && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-3 py-2 text-xs text-amber-100">
              <strong>{edited.draftBlockId}</strong> already exists. Confirming again is safe and will simply open that existing block without creating a duplicate.
            </div>
          )}

          {/* Core Block Settings */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1 text-xs">
              <span className="text-[var(--alpine-muted)] font-semibold">Block name</span>
              <input
                type="text"
                maxLength={80}
                value={edited.name}
                onChange={(e) => setEdited({ ...edited, name: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--alpine-muted)] font-semibold">Week 1 Monday</span>
              <input
                type="date"
                value={edited.week1Monday}
                onChange={(e) => setEdited({ ...edited, week1Monday: e.target.value })}
                className="w-full h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-white"
              />
            </label>
            <label className="space-y-1 text-xs">
              <span className="text-[var(--alpine-muted)] font-semibold">Macro Phase</span>
              <select
                value={edited.activeMacroPhase}
                onChange={(e) =>
                  setEdited({
                    ...edited,
                    activeMacroPhase: Number(e.target.value) as 1 | 2 | 3 | 4,
                  })
                }
                className="w-full h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-white"
              >
                <option value={1}>Phase 1 · Foundation</option>
                <option value={2}>Phase 2 · Aerobic Engine</option>
                <option value={3}>Phase 3 · Polarized 80/20</option>
                <option value={4}>Phase 4 · Longevity</option>
              </select>
            </label>
          </div>

          {/* Goals & Equipment Limits */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {(
              [
                ['benchGoalLb', 'Bench Goal (lb)'],
                ['squatGoalLb', 'Squat Goal (lb)'],
                ['deadliftGoalLb', 'Deadlift Goal (lb)'],
                ['rhrAspiration', 'RHR Target (bpm)'],
                ['longTermVo2Target', 'VO2 Goal (4-Phase)'],
                ['noRackPressLimitLb', 'No-Rack Press Cap (lb)'],
                ['noRackSquatLimitLb', 'No-Rack Squat Cap (lb)'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="space-y-1 text-xs">
                <span className="text-[var(--alpine-muted)] font-semibold">{label}</span>
                <input
                  type="number"
                  value={edited[field]}
                  onChange={(e) =>
                    setEdited({ ...edited, [field]: Number(e.target.value) || 0 })
                  }
                  className="w-full h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-white font-tabular text-sm sm:text-xs"
                />
              </label>
            ))}
          </div>

          {/* Focus Suggestions */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Focus Suggestions
            </h3>
            <div className="space-y-1.5">
              {edited.focusSuggestions.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="text"
                    aria-label={`Focus suggestion ${idx + 1}`}
                    value={item}
                    onChange={(e) => {
                      const next = [...edited.focusSuggestions];
                      next[idx] = e.target.value;
                      setEdited({ ...edited, focusSuggestions: next });
                    }}
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs text-slate-100"
                  />
                  <button
                    type="button"
                    aria-label={`Remove focus suggestion ${idx + 1}`}
                    onClick={() =>
                      setEdited({
                        ...edited,
                        focusSuggestions: edited.focusSuggestions.filter((_, i) => i !== idx),
                      })
                    }
                    className="w-10 h-10 rounded-xl bg-white/5 hover:bg-rose-500/20 text-[var(--alpine-muted)] hover:text-rose-200 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                aria-label="New focus suggestion"
                placeholder="Add a focus note for this block..."
                value={newFocus}
                onChange={(e) => setNewFocus(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddFocus();
                  }
                }}
                className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs text-slate-200 placeholder:text-[var(--alpine-muted)]"
              />
              <button
                type="button"
                onClick={handleAddFocus}
                className="h-10 px-3.5 rounded-xl bg-white/8 hover:bg-white/14 text-[var(--alpine-accent)] border border-white/10 text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </div>
          </div>

          {/* Starting Loads & Rep Targets */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Starting Loads &amp; Rep Targets ({edited.exercises.length})
              </h3>
              <input
                type="search"
                aria-label="Filter exercises"
                placeholder="Filter exercises..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full sm:w-56 h-10 px-3 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs text-slate-200 placeholder:text-[var(--alpine-muted)]"
              />
            </div>

            <div className="space-y-4">
              {filteredByDay.map(({ day, exercises }) => (
                <div key={day} className="space-y-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-[var(--alpine-accent)]/80">
                    {day}
                  </div>
                  <div className="space-y-2">
                    {exercises.map((ex) => (
                      <div
                        key={ex.exerciseId}
                        className={`rounded-2xl border p-3 space-y-2 ${
                          ex.hasUnresolvedDifficulty
                            ? 'bg-amber-500/[0.08] border-amber-400/35'
                            : ex.hasUnresolvedPlateau
                              ? 'bg-sky-500/[0.08] border-sky-400/35'
                              : 'bg-white/[0.03] border-white/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">
                              {ex.exerciseName}
                            </div>
                            <div className="text-[10px] text-[var(--alpine-muted)]">
                              {ex.loadMode} · Prior: {ex.priorTargetLabel}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {ex.hasUnresolvedDifficulty && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-[#eaca9f] border border-amber-400/40 text-[9px] font-bold uppercase">
                                <AlertTriangle className="w-3 h-3" />
                                Difficulty
                              </span>
                            )}
                            {ex.hasUnresolvedPlateau && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/40 text-[9px] font-bold uppercase">
                                <AlertTriangle className="w-3 h-3" />
                                Plateau
                              </span>
                            )}
                          </div>
                        </div>

                        {ex.adjustmentNote && (
                          <p className="text-[10px] text-slate-300 leading-snug">
                            {ex.adjustmentNote}
                          </p>
                        )}

                        <label className="block text-[10px] text-[var(--alpine-muted)] space-y-0.5">
                          <span>Variation</span>
                          <select
                            aria-label={`Variation for ${ex.baseExerciseName}`}
                            value={ex.activeVariationId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              if (nextId === 'custom') return;
                              const nextVar = getVariationsForSlot(ex.exerciseId).find(
                                (v) => v.id === nextId
                              );
                              if (!nextVar) return;
                              updateExercise(ex.exerciseId, {
                                activeVariationId: nextVar.id,
                                exerciseName: nextVar.name,
                                customVariationName: undefined,
                                loadMode: nextVar.loadMode,
                                incrementLb:
                                  nextVar.loadMode === 'Bodyweight' ? null : nextVar.incrementLb,
                                startingTopLoadLb:
                                  nextVar.loadMode === 'Bodyweight' ? null : ex.startingTopLoadLb,
                              });
                            }}
                            className="w-full h-10 px-2.5 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs text-white"
                          >
                            {ex.activeVariationId === 'custom' && (
                              <option value="custom">{ex.exerciseName} (Custom)</option>
                            )}
                            {getVariationsForSlot(ex.exerciseId).map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name} ({v.loadMode})
                              </option>
                            ))}
                          </select>
                        </label>

                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-[10px] text-[var(--alpine-muted)] space-y-0.5">
                            <span>Starting load (lb)</span>
                            {ex.loadMode === 'Bodyweight' ? (
                              <div className="h-10 px-3 rounded-lg bg-white/[0.04] border border-white/10 flex items-center text-xs text-[var(--alpine-muted)]">
                                Bodyweight
                              </div>
                            ) : (
                              <input
                                type="number"
                                step="any"
                                placeholder="Uncalibrated"
                                value={ex.startingTopLoadLb ?? ''}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  updateExercise(ex.exerciseId, {
                                    startingTopLoadLb: raw === '' ? null : Number(raw),
                                  });
                                }}
                                className="w-full h-10 px-2.5 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs font-tabular text-white"
                              />
                            )}
                          </label>
                          <label className="text-[10px] text-[var(--alpine-muted)] space-y-0.5">
                            <span>Final-set rep target</span>
                            <input
                              type="number"
                              min={1}
                              max={50}
                              value={ex.startingFinalReps}
                              onChange={(e) =>
                                updateExercise(ex.exerciseId, {
                                  startingFinalReps: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-full h-10 px-2.5 rounded-lg bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] text-sm sm:text-xs font-tabular text-white"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--alpine-line)] bg-[var(--alpine-sidebar)] space-y-2 shrink-0">
          {error && (
            <p role="alert" className="text-xs text-rose-300 font-semibold">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl bg-white/8 hover:bg-white/14 text-slate-200 border border-white/15 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {edited.alreadyGeneratedBlockId ? `Open ${edited.name}` : `Create ${edited.name}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
