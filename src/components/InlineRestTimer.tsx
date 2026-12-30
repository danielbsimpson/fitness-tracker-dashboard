import { Check, Pause, Pencil, Play, RotateCcw, Timer, X } from 'lucide-react';
import { useState } from 'react';
import { MAX_REST_SEC, clampRestSeconds } from '../engine/restTimer';
import { formatMmSs, type RestTimerState } from '../hooks/useTimers';
import { CountdownFlash } from './CountdownFlash';
import { parseNullableNumber } from './ui';

export interface RestTimerControls {
  start: (seconds: number, label: string, ownerKey: string) => void;
  toggle: () => void;
  adjust: (deltaSec: number) => void;
  reset: () => void;
}

interface InlineRestTimerProps {
  exerciseName: string;
  ownerKey: string;
  rest: RestTimerState;
  controls: RestTimerControls;
  /** Duration this exercise would start with right now. */
  effectiveSec: number;
  smartSec: number;
  isCustom: boolean;
  onSaveOverride: (seconds: number | null) => void;
}

const PRESETS_SEC = [45, 60, 90, 120, 180, 210];

const iconButtonCls =
  'min-h-[44px] min-w-[44px] px-3 inline-flex items-center justify-center rounded-[var(--alpine-control-radius)] bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] text-xs font-tabular font-semibold border border-[var(--alpine-line)] cursor-pointer';

export function InlineRestTimer({
  exerciseName,
  ownerKey,
  rest,
  controls,
  effectiveSec,
  smartSec,
  isCustom,
  onSaveOverride,
}: InlineRestTimerProps) {
  const [editing, setEditing] = useState(false);
  const [minutes, setMinutes] = useState('');
  const [seconds, setSeconds] = useState('');

  // The one shared rest timer belongs to whichever card started it last.
  const isMine = rest.ownerKey === ownerKey || rest.running || rest.remainingSec !== rest.totalSec;
  const isDone = isMine && !rest.running && rest.remainingSec === 0;
  const shownSec = isMine ? rest.remainingSec : effectiveSec;
  const progress = isMine && rest.totalSec > 0 ? rest.remainingSec / rest.totalSec : 0;

  const handlePrimary = () => {
    if (isMine && !isDone) {
      controls.toggle();
    } else {
      controls.start(effectiveSec, `${exerciseName} rest`, ownerKey);
    }
  };

  const openEditor = () => {
    setMinutes(String(Math.floor(effectiveSec / 60)));
    setSeconds(String(effectiveSec % 60));
    setEditing(true);
  };

  const saveOverride = (value: number | null) => {
    onSaveOverride(value);
    setEditing(false);
  };

  const customTotal =
    (parseNullableNumber(minutes) ?? 0) * 60 + (parseNullableNumber(seconds) ?? 0);

  return (
    <div
      role="group"
      aria-label={`${exerciseName} rest timer`}
      className={`relative overflow-hidden rounded-[var(--alpine-control-radius)] border transition-colors ${
        isDone
          ? 'bg-[#b3dca2]/15 border-[#b3dca2]/50'
          : isMine
            ? 'bg-[var(--alpine-tint)]/75 border-[var(--alpine-accent)]/55'
            : 'bg-[var(--alpine-input)]/75 border-[var(--alpine-line)]'
      }`}
    >
      {isMine && (
        <CountdownFlash
          running={rest.running}
          remainingSec={rest.remainingSec}
          className="rounded-[var(--alpine-control-radius)]"
        />
      )}
      <div className="rest-summary relative flex flex-wrap items-center gap-1.5 p-2 pl-3">
        <Timer
          className={`w-4 h-4 shrink-0 ${isDone ? 'text-[#b3dca2]' : 'text-[var(--alpine-accent)]'}`}
          aria-hidden="true"
        />
        <div className="min-w-[78px] flex-1 leading-none">
          <div
            className={`font-tabular text-sm font-bold ${isDone ? 'text-[#b3dca2]' : 'text-white'}`}
          >
            {formatMmSs(shownSec)}
          </div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--alpine-muted)] mt-1 truncate">
            {isDone
              ? 'Go!'
              : isMine
                ? rest.running
                  ? 'Resting'
                  : 'Paused'
                : isCustom
                  ? 'Custom'
                  : 'Smart rest'}
          </div>
        </div>

        <div className="rest-actions flex flex-wrap items-center gap-1.5 ml-auto">
          {isMine && !isDone && (
            <button
              type="button"
              onClick={() => controls.adjust(-15)}
              aria-label="Subtract 15 seconds"
              className={iconButtonCls}
            >
              −15
            </button>
          )}
          <button
            type="button"
            onClick={handlePrimary}
            aria-label={
              isMine && rest.running
                ? `Pause ${exerciseName} rest`
                : `Start ${exerciseName} rest`
            }
            className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] hover:brightness-105 text-[var(--alpine-on-accent)] text-sm font-bold cursor-pointer"
          >
            {isMine && rest.running ? (
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {!isMine && 'Start'}
          </button>
          {isMine && !isDone && (
            <button
              type="button"
              onClick={() => controls.adjust(15)}
              aria-label="Add 15 seconds"
              className={iconButtonCls}
            >
              +15
            </button>
          )}
          {isMine && (
            <button
              type="button"
              onClick={controls.reset}
              aria-label={`Reset ${exerciseName} rest`}
              title="Reset"
              className={iconButtonCls}
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => (editing ? setEditing(false) : openEditor())}
            aria-expanded={editing}
            aria-label={`Edit ${exerciseName} rest duration`}
            title="Edit rest duration"
            className={iconButtonCls}
          >
            {editing ? (
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {!isMine && !editing && <span className="ml-1.5 font-sans">Edit</span>}
          </button>
        </div>
      </div>

      {isMine && !isDone && (
        <div className="h-0.5 bg-[var(--alpine-line)]/50">
          <div
            className="h-full bg-[var(--alpine-accent)]"
            style={{ width: `${progress * 100}%`, transition: 'width 250ms linear' }}
          />
        </div>
      )}

      {editing && (
        <div className="px-3 pb-3 pt-2 space-y-2.5 border-t border-[var(--alpine-line)]">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS_SEC.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => saveOverride(sec)}
                className={`min-h-[44px] px-3 rounded-[var(--alpine-control-radius)] text-xs font-tabular font-semibold border cursor-pointer ${
                  isCustom && effectiveSec === sec
                    ? 'bg-[var(--alpine-tint)] text-[var(--alpine-accent)] border-[var(--alpine-accent)]/60'
                    : 'bg-[var(--alpine-card)] hover:bg-[var(--alpine-tint)] text-[var(--alpine-text)] border-[var(--alpine-line)]'
                }`}
              >
                {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, '0')}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max={MAX_REST_SEC / 60}
              aria-label="Custom rest minutes"
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
              className="w-16 min-h-[44px] px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-base text-[var(--alpine-text)] text-center"
            />
            <span className="text-xs text-[var(--alpine-muted)]">min</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="59"
              aria-label="Custom rest seconds"
              value={seconds}
              onChange={(e) => setSeconds(e.target.value)}
              className="w-16 min-h-[44px] px-2 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-input)] border border-[var(--alpine-input-line)] font-tabular text-base text-[var(--alpine-text)] text-center"
            />
            <span className="text-xs text-[var(--alpine-muted)]">sec</span>
            <button
              type="button"
              disabled={customTotal <= 0}
              onClick={() => saveOverride(clampRestSeconds(customTotal))}
              className="min-h-[44px] px-3.5 inline-flex items-center gap-1 rounded-[var(--alpine-control-radius)] bg-[var(--alpine-accent)] hover:brightness-105 disabled:opacity-45 text-[var(--alpine-on-accent)] text-xs font-bold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              Save
            </button>
            {isCustom && (
              <button
                type="button"
                onClick={() => saveOverride(null)}
                className="min-h-[44px] px-2.5 ml-auto text-xs font-semibold text-[var(--alpine-muted)] hover:text-[var(--alpine-text)] cursor-pointer"
              >
                Use smart ({formatMmSs(smartSec)})
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
