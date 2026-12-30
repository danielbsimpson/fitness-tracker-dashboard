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
  'w-full min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-base text-[var(--alpine-text)] placeholder:text-[var(--alpine-muted)]';
const invalidInputCls =
  'w-full min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-rose-500/12 border border-rose-400/80 font-tabular text-base text-[var(--alpine-text)] placeholder:text-[var(--alpine-muted)]';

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
  onTypedSetLogged: () => void;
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
  const weightRef = useRef<HTMLInputElement>(null);
  const repsRef = useRef<HTMLInputElement>(null);
  const settleTimer = useRef<number | null>(null);
  // False once the set has been logged and folded, so later corrections are not "new"
  const isNewSet = useRef(true);
  const latest = useRef({ isLogged: set.isLogged, onTypedSetLogged });

  const isFolded = set.isLogged && !isEditing && !confirmingRemove;
  useEffect(() => {
    latest.current = { isLogged: set.isLogged, onTypedSetLogged };
    if (isFolded) isNewSet.current = false;
  });

  const announceTypedSet = () => {
    if (!latest.current.isLogged || !isNewSet.current) return;
    isNewSet.current = false;
    latest.current.onTypedSetLogged();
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
  const missingWeight = !isBw && set.actualLb === null;
  const missingReps = set.actualReps === null;
  const needsInput =
    (missingWeight && set.planLb === null) || (missingReps && set.planReps === null);
  const entry = [
    isBw ? 'Bodyweight' : set.actualLb !== null ? `${fmtLb(set.actualLb)} lb` : null,
    set.actualReps !== null ? (missingWeight ? `${set.actualReps} reps` : `× ${set.actualReps}`) : null,
    set.rpe !== null ? `RPE ${set.rpe}` : null,
  ].filter(Boolean).join(' ');
  const action = set.hasValidationError
    ? 'Fix invalid entry'
    : set.isLogged
      ? 'Save set'
      : needsInput
        ? 'Enter missing values'
        : !hasNumbers
          ? 'Log planned set'
          : missingWeight || missingReps
            ? 'Log with planned values'
            : 'Log entered set';
  const label = `${exerciseName} set ${set.setNumber}`;
  const prevText = formatPreviousSet(set);
  const renderDeltaAndPrev = (className: string) =>
    prevText || set.comparisonDelta ? (
      <span className={className}>
        {set.comparisonDelta && (
          <span className="text-[var(--alpine-accent)] font-semibold">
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
        className="w-full min-h-[44px] px-3 sm:px-4 py-2 flex items-center gap-2 bg-[#b3dca2]/[0.06] hover:bg-[#b3dca2]/[0.11]"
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
          <span className="w-11 shrink-0 text-center text-[10px] font-semibold uppercase text-[var(--alpine-muted)]">
            Set {set.setNumber}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block break-words font-tabular text-xs text-[var(--alpine-text)]">
              {isBw ? 'BW' : `${fmtLb(set.actualLb)} lb`} × {set.actualReps}
              {set.actualReps === 0 && (
                <span className="ml-1 text-rose-300 font-semibold">(missed)</span>
              )}
              <span className={set.isRpeEstimated ? 'text-[#eaca9f]' : 'text-[var(--alpine-muted)]'}>
                {' '}
                @ {set.isRpeEstimated ? `Est. RPE ${set.rpe}` : `RPE ${set.rpe}`}
              </span>
            </span>
            {renderDeltaAndPrev('block break-words font-tabular text-[10px] text-[var(--alpine-muted)]')}
          </span>
          <Pencil className="w-3.5 h-3.5 shrink-0 text-[var(--alpine-muted)]" aria-hidden="true" />
        </button>
        {set.isRpeEstimated && (
          <button
            type="button"
            onClick={onConfirmRpe}
            aria-label={`Confirm RPE ${set.rpe} for ${label}`}
            className="shrink-0 min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] border border-[#eaca9f]/50 text-[11px] font-bold cursor-pointer"
          >
            Confirm
          </button>
        )}
        <CheckCircle2 className="w-5 h-5 shrink-0 text-[#b3dca2]" aria-hidden="true" />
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
      announceTypedSet();
    } else {
      if (needsInput) {
        const field = missingWeight && set.planLb === null ? weightRef : repsRef;
        field.current?.focus();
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
      className={`p-3 sm:px-4 space-y-2 transition-colors ${
        set.isLogged
          ? 'bg-[#b3dca2]/[0.06]'
          : isNextSet
            ? 'border-l-2 border-[var(--alpine-accent)] bg-[var(--alpine-tint)]/25'
            : ''
      }`}
    >
      <div className="set-entry">
        <strong className="short-screen-exercise">{exerciseName}</strong>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong className={isNextSet ? 'text-[var(--alpine-accent)]' : 'text-[var(--alpine-text)]'}>
            Set {set.setNumber} {isNextSet && '· Next'}
          </strong>
          <span className="font-tabular text-[var(--alpine-muted)]">
            Target · {isBw ? 'Bodyweight' : fmtLb(set.planLb) + ' lb'} × {set.planReps ?? '—'}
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
                ref={weightRef}
                aria-invalid={Boolean(set.validationErrors.actualLb)}
                placeholder="lb"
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
              ref={repsRef}
              aria-invalid={Boolean(set.validationErrors.actualReps)}
              placeholder="reps"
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

        {hasNumbers && !set.hasValidationError && (
          <div className="text-sm text-[var(--alpine-text)]">
            Your entry · {entry}
            {missingWeight && set.planLb !== null && (
              <div>Uses planned weight · {fmtLb(set.planLb)} lb</div>
            )}
            {missingReps && set.planReps !== null && (
              <div>Uses planned reps · {set.planReps}</div>
            )}
          </div>
        )}
        <button
          type="button"
          onClick={() => handleComplete(set.rpe ?? undefined)}
          disabled={set.hasValidationError}
          aria-label={`${action} · ${label}`}
          className={`w-full gap-2 h-11 rounded-[var(--alpine-control-radius)] shrink-0 flex items-center justify-center border transition-all ${
            set.hasValidationError
              ? 'bg-rose-500/15 text-rose-200 border-rose-400/60 cursor-not-allowed'
              : set.isLogged
                ? 'bg-[#b3dca2] text-[#132b43] border-[#b3dca2] font-bold cursor-pointer'
                : 'bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] border-transparent font-bold cursor-pointer'
          }`}
        >
          <Check className="w-5 h-5" aria-hidden="true" /> {action}
        </button>
      </div>

      {renderDeltaAndPrev('block font-tabular text-[11px] text-[var(--alpine-muted)] break-words')}

      {!isBw && set.planLb === null && set.actualLb === null && (
        <p className="text-sm text-[#eaca9f]">Enter a weight before logging.</p>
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
          <span className="text-[11px] text-[var(--alpine-text)]">Remove set {set.setNumber}?</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                // This button unmounts, so no blur will settle the row
                setConfirmingRemove(false);
                setIsEditing(false);
              }}
              className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-tint)]/60 text-xs font-semibold text-[var(--alpine-text)] border border-[var(--alpine-line)] cursor-pointer"
            >
              Keep
            </button>
            <button
              type="button"
              onClick={onRemove}
              className="min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] bg-rose-500 text-xs font-bold text-white cursor-pointer"
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(isNextSet || isEditing) && (
              <span className="text-xs text-[var(--alpine-muted)] mr-0.5">RPE</span>
            )}
            {(isNextSet || isEditing) &&
              RPE_CHIPS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={label + ' RPE ' + r}
                  aria-pressed={set.rpe === r}
                  onClick={() => handleRpeChip(r)}
                  className={`min-w-[44px] min-h-[44px] px-2.5 rounded-[var(--alpine-control-radius)] font-tabular text-sm font-semibold cursor-pointer border transition-colors ${
                    set.rpe === r
                      ? set.isRpeEstimated
                        ? 'bg-amber-500/20 text-[#eaca9f] border-[#eaca9f]/60 border-dashed'
                        : r === 10
                          ? 'bg-rose-500/25 text-rose-200 border-rose-400/50'
                          : 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/60'
                      : 'bg-[var(--alpine-tint)]/40 text-[var(--alpine-muted)] border-[var(--alpine-line)]/70 hover:bg-[var(--alpine-tint)]'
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
                className="min-h-[36px] px-2.5 rounded-[var(--alpine-control-radius)] bg-amber-500/20 hover:bg-amber-500/30 text-[#eaca9f] border border-[#eaca9f]/50 text-[11px] font-bold cursor-pointer"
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
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-[var(--alpine-control-radius)] text-[var(--alpine-muted)] hover:text-rose-300 hover:bg-[var(--alpine-tint)]/50 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {set.isLogged && set.tracksE1rm && set.e1rmLb !== null && (
            <span className="font-tabular text-[11px] text-[#b3dca2] hidden sm:inline">
              e1RM {fmtNum(set.e1rmLb, 1)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
