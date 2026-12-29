import { Check, CheckCircle2, ChevronUp, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ComputedSetLog, SetLogInput } from '../engine/types';
import { fmtNum, parseNullableNumber } from './ui';

const RPE_CHIPS = [6, 7, 8, 9, 10];

/**
 * Grace period after leaving a row, so tapping another control in the same row
 * (which briefly blurs the input on touch devices) does not fold it underneath.
 */
const SETTLE_MS = 220;

const inputCls =
  'h-11 px-2.5 rounded-xl bg-[#090D16] border border-white/10 font-tabular text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/60';

function fmtLb(lb: number | null): string {
  return lb === null ? '—' : fmtNum(lb, lb % 1 === 0 ? 0 : 1);
}

interface SetRowProps {
  exerciseName: string;
  set: ComputedSetLog;
  onUpdate: (patch: Partial<SetLogInput>) => void;
  /** Logs the set, filling gaps from the plan, or un-logs it when already logged. */
  onToggleLogged: (rpe?: number) => void;
  /** The user finished typing a new set in and left the row. */
  onTypedSetLogged: () => void;
  /** Takes the set away. Only sets the user added can be removed. */
  onRemove?: () => void;
}

export function SetRow({
  exerciseName,
  set,
  onUpdate,
  onToggleLogged,
  onTypedSetLogged,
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
  const label = `${exerciseName} set ${set.setNumber}`;

  if (isFolded) {
    return (
      <button
        type="button"
        onClick={() => setIsEditing(true)}
        aria-label={`Edit ${label}`}
        className="w-full min-h-[44px] px-3 sm:px-4 py-2 flex items-center gap-2 sm:gap-3 text-left bg-lime-500/[0.05] hover:bg-lime-500/[0.09] cursor-pointer"
      >
        <span className="w-11 shrink-0 text-center text-[10px] font-semibold uppercase text-slate-400">
          Set {set.setNumber}
        </span>
        <span className="flex-1 min-w-0 truncate font-tabular text-xs text-slate-200">
          {isBw ? 'BW' : `${fmtLb(set.actualLb)} lb`} × {set.actualReps}
          <span className="text-slate-400"> @ RPE {set.rpe}</span>
        </span>
        <Pencil className="w-3 h-3 shrink-0 text-slate-500" />
        <CheckCircle2 className="w-5 h-5 shrink-0 text-lime-400" />
      </button>
    );
  }

  // Typing always counts as editing, even if focus events were missed on touch devices
  const typeInto = (patch: Partial<SetLogInput>) => {
    cancelSettle();
    setIsEditing(true);
    onUpdate(patch);
  };

  const handleToggle = (rpe?: number) => {
    cancelSettle();
    isNewSet.current = set.isLogged;
    onToggleLogged(rpe);
    // Logging folds the row; un-logging leaves it open because it is no longer complete
    setIsEditing(false);
    setConfirmingRemove(false);
  };

  const handleRpeChip = (rpe: number) => {
    const completesSet =
      !set.isLogged && (isBw || set.actualLb !== null) && set.actualReps !== null;
    if (completesSet) handleToggle(rpe);
    else onUpdate({ rpe });
  };

  return (
    <div
      ref={rowRef}
      onFocusCapture={() => {
        cancelSettle();
        setIsEditing(true);
      }}
      onPointerDownCapture={cancelSettle}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) settleSoon();
      }}
      className={`p-3 sm:px-4 space-y-2 transition-colors ${
        set.isLogged ? 'bg-lime-500/[0.05]' : ''
      }`}
    >
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="w-11 shrink-0 text-center">
          <div className="text-[10px] font-semibold uppercase text-slate-500">
            Set {set.setNumber}
          </div>
          <div className="font-tabular text-[11px] text-slate-300 leading-tight">
            {isBw ? `×${set.planReps}` : `${fmtLb(set.planLb)}×${set.planReps}`}
          </div>
        </div>

        <div className={`flex-1 grid gap-2 ${isBw ? 'grid-cols-2' : 'grid-cols-3'}`}>
          {!isBw && (
            <input
              type="number"
              inputMode="decimal"
              aria-label={`${label} weight`}
              placeholder={set.planLb !== null ? fmtLb(set.planLb) : 'lb'}
              value={set.actualLb ?? ''}
              onChange={(e) => typeInto({ actualLb: parseNullableNumber(e.target.value) })}
              className={inputCls}
            />
          )}
          <input
            type="number"
            inputMode="numeric"
            aria-label={`${label} reps`}
            placeholder={set.planReps !== null ? `${set.planReps} reps` : 'reps'}
            value={set.actualReps ?? ''}
            onChange={(e) => typeInto({ actualReps: parseNullableNumber(e.target.value) })}
            className={inputCls}
          />
          <input
            type="number"
            inputMode="decimal"
            step="0.5"
            min="1"
            max="10"
            aria-label={`${label} RPE`}
            placeholder="RPE"
            value={set.rpe ?? ''}
            onChange={(e) => typeInto({ rpe: parseNullableNumber(e.target.value) })}
            className={inputCls}
          />
        </div>

        <button
          type="button"
          onClick={() => handleToggle()}
          title={set.isLogged ? 'Unmark set' : 'Log set'}
          className={`w-11 h-11 rounded-xl shrink-0 flex items-center justify-center border transition-all cursor-pointer ${
            set.isLogged
              ? 'bg-lime-400 text-slate-950 border-lime-300 shadow-[0_0_16px_rgba(163,230,53,0.3)]'
              : 'bg-white/5 hover:bg-cyan-500/20 text-slate-400 hover:text-cyan-200 border-white/10'
          }`}
        >
          <Check className="w-5 h-5" />
        </button>
      </div>

      {confirmingRemove && onRemove ? (
        <div className="flex items-center justify-between pl-13 gap-2">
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
        <div className="flex items-center justify-between pl-13 gap-1">
          <div className="flex items-center gap-1">
            <span className="text-[10px] text-slate-500 mr-1">RPE:</span>
            {RPE_CHIPS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRpeChip(r)}
                className={`px-2 py-0.5 rounded-md font-tabular text-[11px] font-semibold cursor-pointer border transition-colors ${
                  set.rpe === r
                    ? r === 10
                      ? 'bg-rose-500/25 text-rose-200 border-rose-400/40'
                      : 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40'
                    : 'bg-white/[0.03] text-slate-400 border-white/5 hover:bg-white/10'
                }`}
              >
                {r}
              </button>
            ))}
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
          {set.isLogged && (
            <button
              type="button"
              onClick={() => {
                cancelSettle();
                announceTypedSet();
                setIsEditing(false);
              }}
              aria-label={`Collapse ${label}`}
              className="h-7 px-2 inline-flex items-center gap-1 rounded-md text-[11px] font-semibold text-lime-300 hover:bg-white/5 cursor-pointer"
            >
              {set.tracksE1rm && set.e1rmLb !== null && (
                <span className="font-tabular text-[10px] text-lime-300/90 hidden sm:inline">
                  e1RM {fmtNum(set.e1rmLb, 1)}
                </span>
              )}
              Done
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
