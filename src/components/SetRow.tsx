import { Check, CheckCircle2, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ComputedSetLog, SetLogInput } from '../engine/types';
import { fmtLb, fmtNum, parseNullableNumber } from './ui';

const RPE_CHIPS = [6, 7, 8, 9, 10];

/**
 * Grace period after leaving a row, so tapping another control in the same row
 * (which briefly blurs the input on touch devices) does not fold it underneath.
 */
const SETTLE_MS = 220;

const inputCls =
  'h-11 px-2.5 rounded-xl bg-[#090D16] border border-white/10 font-tabular text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60';
const invalidInputCls =
  'h-11 px-2.5 rounded-xl bg-rose-500/10 border border-rose-400/70 font-tabular text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-300';

function formatPreviousSet(set: ComputedSetLog): string | null {
  const prev = set.previousSet;
  if (!prev) return null;
  const load = set.loadMode === 'Bodyweight' ? 'BW' : `${fmtLb(prev.actualLb)} lb`;
  const rpeText = prev.rpeSource === 'estimated' ? `${prev.rpe} est.` : `${prev.rpe}`;
  const prefix =
    prev.isFinalPlannedSet && prev.setNumber !== set.setNumber
      ? `Last final (S${prev.setNumber})`
      : 'Last';
  return `${prefix}: ${load} × ${prev.actualReps} @ ${rpeText}`;
}

interface SetRowProps {
  exerciseName: string;
  set: ComputedSetLog;
  isNextSet?: boolean;
  rowId?: string;
  onUpdate: (patch: Partial<SetLogInput>) => void;
  /** Logs an incomplete set, filling gaps from the plan. */
  onLogSet: (rpe?: number, confirmRpe?: boolean) => void;
  /** The user finished typing a new set in and left or confirmed the row. */
  onTypedSetLogged: (collapseCard?: boolean) => void;
  /** Confirms an estimated RPE value without reopening edit inputs. */
  onConfirmRpe: () => void;
  /** Takes the set away. Only sets the user added can be removed. */
  onRemove?: () => void;
}

export function SetRow({
  exerciseName,
  set,
  isNextSet = false,
  rowId,
  onUpdate,
  onLogSet,
  onTypedSetLogged,
  onConfirmRpe,
  onRemove,
}: SetRowProps) {
  // A logged row folds unless the user is working in it
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const settleTimer = useRef<number | null>(null);
  // False once the set has been logged and folded, so later corrections are not "new"
  const isNewSet = useRef(true);
  const latest = useRef({ isLogged: set.isLogged, onTypedSetLogged });

  const isFolded = set.isLogged && !isEditing && !confirmingRemove;
  useEffect(() => {
    latest.current = { isLogged: set.isLogged, onTypedSetLogged };
    if (isFolded) isNewSet.current = false;
  });

  const announceTypedSet = (collapseCard = false) => {
    if (!latest.current.isLogged || !isNewSet.current) return;
    isNewSet.current = false;
    latest.current.onTypedSetLogged(collapseCard);
  };
  const cancelSettle = () => {
    if (settleTimer.current !== null) window.clearTimeout(settleTimer.current);
    settleTimer.current = null;
  };
  const settleSoon = () => {
    cancelSettle();
    settleTimer.current = window.setTimeout(() => {
      settleTimer.current = null;
      if (rowRef.current?.contains(document.activeElement)) return;
      announceTypedSet();
      setIsEditing(false);
    }, SETTLE_MS);
  };
  useEffect(
    () => () => {
      // Leaving the last set can fold the whole card before the row settles
      if (settleTimer.current !== null) announceTypedSet();
      cancelSettle();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const isBw = set.loadMode === 'Bodyweight';
  const hasNumbers = set.actualLb !== null || set.actualReps !== null || set.rpe !== null;
  const label = `${exerciseName} set ${set.setNumber}`;
  const prevText = formatPreviousSet(set);
  const renderDeltaAndPrev = (className: string) =>
    prevText || set.comparisonDelta ? (
      <span className={className}>
        {set.comparisonDelta && (
          <span className="text-cyan-300 font-semibold">
            {set.comparisonDelta.summary}
            {prevText ? ' · ' : ''}
          </span>
        )}
        {prevText}
      </span>
    ) : null;

  if (isFolded) {
    return (
      <div
        id={rowId}
        className="w-full min-h-[44px] px-3 sm:px-4 py-2 flex items-center gap-2 bg-lime-500/[0.05] hover:bg-lime-500/[0.09]"
      >
        <button
          type="button"
          onClick={() => {
            setIsEditing(true);
            requestAnimationFrame(() => rowRef.current?.querySelector('input')?.focus());
          }}
          aria-label={`Edit ${label}`}
          className="flex-1 min-w-0 flex items-center gap-2 sm:gap-3 text-left cursor-pointer"
        >
          <span className="w-11 shrink-0 text-center text-[10px] font-semibold uppercase text-slate-400">
            Set {set.setNumber}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block break-words font-tabular text-xs text-slate-200">
              {isBw ? 'BW' : `${fmtLb(set.actualLb)} lb`} × {set.actualReps}
              {set.actualReps === 0 && (
                <span className="ml-1 text-rose-300 font-semibold">(missed)</span>
              )}
              <span className={set.isRpeEstimated ? 'text-amber-300' : 'text-slate-400'}>
                {' '}
                @ {set.isRpeEstimated ? `Est. RPE ${set.rpe}` : `RPE ${set.rpe}`}
              </span>
            </span>
            {renderDeltaAndPrev('block break-words font-tabular text-[10px] text-slate-400')}
          </span>
          <Pencil className="w-3 h-3 shrink-0 text-slate-500" />
        </button>
        {set.isRpeEstimated && (
          <button
            type="button"
            onClick={onConfirmRpe}
            aria-label={`Confirm RPE ${set.rpe} for ${label}`}
            className="shrink-0 h-8 px-2.5 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border border-amber-400/40 text-[11px] font-bold cursor-pointer"
          >
            Confirm
          </button>
        )}
        <CheckCircle2 className="w-5 h-5 shrink-0 text-lime-400" />
      </div>
    );
  }

  // Typing always counts as editing, even if focus events were missed on touch devices
  const typeInto = (patch: Partial<SetLogInput>) => {
    cancelSettle();
    setIsEditing(true);
    onUpdate(patch);
  };

  const handleComplete = (rpe?: number) => {
    cancelSettle();
    if (set.hasValidationError) return;
    if (set.isLogged) {
      // Values are already saved via onUpdate; confirm and fold without clearing RPE
      announceTypedSet(true);
    } else {
      const willBeLogged =
        (isBw || set.actualLb !== null || set.planLb !== null) &&
        (set.actualReps !== null || set.planReps !== null);
      if (!willBeLogged) {
        rowRef.current
          ?.querySelector<HTMLInputElement>('input:not(:disabled):placeholder-shown')
          ?.focus();
        return;
      }
      isNewSet.current = false;
      onLogSet(rpe, true);
    }
    setIsEditing(false);
    setConfirmingRemove(false);
  };

  const handleRpeChip = (rpe: number) => {
    const canAutoComplete =
      !set.isLogged &&
      !set.validationErrors.actualLb &&
      !set.validationErrors.actualReps &&
      (isBw || set.actualLb !== null) &&
      set.actualReps !== null;
    if (canAutoComplete) {
      cancelSettle();
      isNewSet.current = false;
      onLogSet(rpe, true);
      setIsEditing(false);
      setConfirmingRemove(false);
    } else {
      onUpdate({ rpe, rpeSource: 'confirmed' });
    }
  };

  const errorMessages = [
    set.validationErrors.actualLb,
    set.validationErrors.actualReps,
    set.validationErrors.rpe,
  ].filter((msg): msg is string => Boolean(msg));

  return (
    <div
      id={rowId}
      ref={rowRef}
      tabIndex={-1}
      onFocusCapture={() => {
        cancelSettle();
        setIsEditing(true);
        const input = rowRef.current?.querySelector(':focus');
        if (input?.matches('input'))
          requestAnimationFrame(() => input.scrollIntoView({ block: 'center' }));
      }}
      onPointerDownCapture={cancelSettle}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) settleSoon();
      }}
      className={`p-3 sm:px-4 space-y-2 transition-colors focus:outline-none ${
        set.isLogged
          ? 'bg-lime-500/[0.05]'
          : isNextSet
            ? 'border-l-2 border-cyan-400 bg-cyan-500/[0.04]'
            : ''
      }`}
    >
      <div className="set-entry">
        <div className="flex items-center justify-between gap-2">
          <strong className={isNextSet ? 'text-cyan-200' : 'text-slate-200'}>
            Set {set.setNumber} {isNextSet && '· Next'}
          </strong>
          <span className="font-tabular">
            {isBw ? 'Bodyweight' : fmtLb(set.planLb) + ' lb'} × {set.planReps}
          </span>
        </div>
        <div className={`flex-1 grid gap-2 ${isBw ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {!isBw && (
            <label>
              Weight (lb)
              <input
                step="any"
                type="number"
                inputMode="decimal"
                aria-label={`${label} weight`}
                aria-invalid={Boolean(set.validationErrors.actualLb)}
                placeholder={set.planLb !== null ? fmtLb(set.planLb) : 'lb'}
                value={set.actualLb ?? ''}
                onChange={(e) => typeInto({ actualLb: parseNullableNumber(e.target.value) })}
                className={set.validationErrors.actualLb ? invalidInputCls : inputCls}
              />
            </label>
          )}
          <label>
            Reps
            <input
              type="number"
              inputMode="numeric"
              aria-label={`${label} reps`}
              aria-invalid={Boolean(set.validationErrors.actualReps)}
              placeholder={set.planReps !== null ? String(set.planReps) : 'reps'}
              value={set.actualReps ?? ''}
              onChange={(e) => typeInto({ actualReps: parseNullableNumber(e.target.value) })}
              className={set.validationErrors.actualReps ? invalidInputCls : inputCls}
            />
          </label>
          <label>
            RPE
            <input
              type="number"
              inputMode="decimal"
              step="0.5"
              min="1"
              max="10"
              aria-label={`${label} RPE`}
              aria-invalid={Boolean(set.validationErrors.rpe)}
              placeholder="RPE"
              value={set.rpe ?? ''}
              onChange={(e) => {
                const val = parseNullableNumber(e.target.value);
                typeInto({ rpe: val, rpeSource: val === null ? undefined : 'confirmed' });
              }}
              className={set.validationErrors.rpe ? invalidInputCls : inputCls}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => handleComplete(set.rpe ?? undefined)}
          disabled={set.hasValidationError}
          aria-label={set.isLogged ? `Complete ${label}` : `Log ${label}`}
          title={
            set.hasValidationError
              ? 'Fix invalid entry before logging'
              : set.isLogged
                ? 'Done — collapse set'
                : 'Log set'
          }
          className={`w-full gap-2 h-11 rounded-xl shrink-0 flex items-center justify-center border transition-all ${
            set.hasValidationError
              ? 'bg-rose-500/15 text-rose-300 border-rose-400/45 cursor-not-allowed'
              : set.isLogged
                ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-[0_0_16px_rgba(163,230,53,0.3)] cursor-pointer'
                : 'bg-white/5 hover:bg-cyan-500/20 text-slate-400 hover:text-cyan-200 border-white/10 cursor-pointer'
          }`}
        >
          <Check className="w-5 h-5" /> {set.isLogged ? 'Save set' : 'Log set'}
        </button>
      </div>

      {renderDeltaAndPrev('block font-tabular text-[11px] text-slate-400 break-words')}

      {!isBw && set.planLb === null && set.actualLb === null && (
        <p className="text-sm text-amber-200">Enter a weight before logging.</p>
      )}
      {errorMessages.length > 0 && (
        <div role="alert" className="space-y-0.5 text-[11px] font-medium text-rose-300">
          {errorMessages.map((msg) => (
            <p key={msg}>{msg}</p>
          ))}
        </div>
      )}

      {confirmingRemove && onRemove ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-200">Remove set {set.setNumber}?</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                // This button unmounts, so no blur will settle the row
                setConfirmingRemove(false);
                setIsEditing(false);
              }}
              className="h-9 px-3 rounded-lg bg-white/8 text-[11px] font-semibold text-slate-200 cursor-pointer"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="h-9 px-3 rounded-lg bg-rose-500 text-[11px] font-bold text-white cursor-pointer"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1">
            {(isNextSet || isEditing) && <span className="text-xs text-slate-300">RPE</span>}
            {(isNextSet || isEditing) &&
              RPE_CHIPS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={label + ' RPE ' + r}
                  aria-pressed={set.rpe === r}
                  onClick={() => handleRpeChip(r)}
                  className={`px-2 py-0.5 rounded-md font-tabular text-sm font-semibold cursor-pointer border transition-colors ${
                    set.rpe === r
                      ? set.isRpeEstimated
                        ? 'bg-amber-400/20 text-amber-200 border-amber-400/45 border-dashed'
                        : r === 10
                          ? 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                          : 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40'
                      : 'bg-white/[0.03] text-slate-400 border-white/5 hover:bg-white/10'
                  }`}
                >
                  {r}
                </button>
              ))}
            {set.isRpeEstimated && (
              <button
                type="button"
                onClick={onConfirmRpe}
                aria-label={`Confirm RPE ${set.rpe} for ${label}`}
                className="px-2 py-0.5 rounded-md bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 border border-amber-400/45 text-[10px] font-bold cursor-pointer"
              >
                Est. · Confirm {set.rpe}
              </button>
            )}
            {onRemove && (
              <button
                type="button"
                onClick={hasNumbers ? () => setConfirmingRemove(true) : onRemove}
                aria-label={`Remove ${label}`}
                title="Remove set"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
          {set.isLogged && set.tracksE1rm && set.e1rmLb !== null && (
            <span className="font-tabular text-[10px] text-lime-300/90 hidden sm:inline">
              e1RM {fmtNum(set.e1rmLb, 1)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
