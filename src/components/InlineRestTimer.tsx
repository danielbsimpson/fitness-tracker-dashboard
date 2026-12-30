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
  'h-9 min-w-9 px-2 inline-flex items-center justify-center rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-[11px] font-tabular font-semibold border border-white/10 cursor-pointer';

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
      className={`relative overflow-hidden rounded-xl border transition-colors ${
        isDone
          ? 'bg-lime-500/12 border-lime-400/40'
          : isMine
            ? 'bg-cyan-500/12 border-cyan-400/40'
            : 'bg-white/[0.03] border-white/8'
      }`}
    >
      {isMine && <CountdownFlash running={rest.running} remainingSec={rest.remainingSec} className="rounded-xl" />}
      <div className="relative flex items-center gap-1.5 p-1.5 pl-2.5">
        <Timer
          className={`w-3.5 h-3.5 shrink-0 ${isDone ? 'text-lime-300' : 'text-cyan-300'}`}
        />
        <div className="min-w-0 flex-1 leading-none">
          <div
            className={`font-tabular text-sm font-bold ${isDone ? 'text-lime-200' : 'text-white'}`}
          >
            {formatMmSs(shownSec)}
          </div>
          <div className="text-[9px] font-semibold uppercase tracking-wider text-slate-400 mt-1 truncate">
            {isDone ? 'Go!' : isMine ? (rest.running ? 'Resting' : 'Paused') : isCustom ? 'Custom' : 'Smart rest'}
          </div>
        </div>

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
          className="h-9 px-3 inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-[11px] font-bold cursor-pointer"
        >
          {isMine && rest.running ? (
            <Pause className="w-3.5 h-3.5" />
          ) : (
            <Play className="w-3.5 h-3.5" />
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
            <RotateCcw className="w-3.5 h-3.5" />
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
          {editing ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
          {!isMine && !editing && <span className="ml-1 font-sans">Edit</span>}
        </button>
      </div>

      {isMine && !isDone && (
        <div className="h-0.5 bg-white/8">
          <div
            className="h-full bg-cyan-400"
            style={{ width: `${progress * 100}%`, transition: 'width 250ms linear' }}
          />
        </div>
      )}

      {editing && (
        <div className="px-2.5 pb-2.5 pt-1.5 space-y-2 border-t border-white/8">
          <div className="flex flex-wrap gap-1.5">
            {PRESETS_SEC.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => saveOverride(sec)}
                className={`h-9 rounded-lg text-[11px] font-tabular font-semibold border cursor-pointer ${
                  isCustom && effectiveSec === sec
                    ? 'bg-cyan-400/20 text-cyan-200 border-cyan-400/40'
                    : 'bg-white/5 hover:bg-white/10 text-slate-200 border-white/10'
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
              className="w-12 h-9 px-2 rounded-lg bg-[#090D16] border border-white/10 font-tabular text-sm text-white text-center focus:outline-none focus:border-cyan-400/60"
            />
            <span className="text-[10px] text-slate-400">min</span>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max="59"
              aria-label="Custom rest seconds"
              value={seconds}
              onChange={(e) => setSeconds(e.target.value)}
              className="w-12 h-9 px-2 rounded-lg bg-[#090D16] border border-white/10 font-tabular text-sm text-white text-center focus:outline-none focus:border-cyan-400/60"
            />
            <span className="text-[10px] text-slate-400">sec</span>
            <button
              type="button"
              disabled={customTotal <= 0}
              onClick={() => saveOverride(clampRestSeconds(customTotal))}
              className="h-9 px-3 inline-flex items-center gap-1 rounded-lg bg-cyan-400/20 hover:bg-cyan-400/30 disabled:opacity-45 text-cyan-100 text-[11px] font-bold border border-cyan-400/40 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Save
            </button>
            {isCustom && (
              <button
                type="button"
                onClick={() => saveOverride(null)}
                className="h-9 px-2 ml-auto text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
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
