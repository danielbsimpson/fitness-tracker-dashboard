import { useLayoutEffect, useRef } from 'react';
import {
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { formatMmSs, type IntervalTimerState, type RestTimerState } from '../hooks/useTimers';
import type { IntervalProtocol } from '../engine/types';
import { CountdownFlash } from './CountdownFlash';

interface GymTimerDrawerProps {
  open: boolean;
  mode: 'rest' | 'interval';
  onModeChange: (mode: 'rest' | 'interval') => void;
  onClose: () => void;
  rest: RestTimerState;
  intervalState: IntervalTimerState;
  onStartRest: (sec: number, label?: string) => void;
  onToggleRest: () => void;
  onAdjustRest: (delta: number) => void;
  onResetRest: () => void;
  onLoadProtocol: (protocol: IntervalProtocol, autoStart?: boolean) => void;
  onToggleInterval: () => void;
  onSkipIntervalStep: () => void;
  onResetInterval: () => void;
  suggestedWeekProtocol: IntervalProtocol;
  treadmillProtocol: IntervalProtocol;
  autoStartRest: boolean;
  onToggleAutoStartRest: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onLogProtocolToSession?: (minutes: number, modeLabel: string) => void;
}

const REST_PRESETS = [
  { sec: 60, label: '60s' },
  { sec: 90, label: '90s' },
  { sec: 120, label: '2:00' },
  { sec: 180, label: '3:00' },
  { sec: 210, label: '3:30' },
];

export function GymTimerDrawer({
  open,
  mode,
  onModeChange,
  onClose,
  rest,
  intervalState,
  onStartRest,
  onToggleRest,
  onAdjustRest,
  onResetRest,
  onLoadProtocol,
  onToggleInterval,
  onSkipIntervalStep,
  onResetInterval,
  suggestedWeekProtocol,
  treadmillProtocol,
  autoStartRest,
  onToggleAutoStartRest,
  soundEnabled,
  onToggleSound,
  onLogProtocolToSession,
}: GymTimerDrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => node.close();
  }, [open]);

  if (!open) return null;

  const dismiss = () => {
    // Close while still mounted so the browser restores the invoking control.
    dialog.current?.close();
    onClose();
  };

  const restPct = rest.totalSec > 0 ? Math.max(0, Math.min(1, rest.remainingSec / rest.totalSec)) : 0;
  const radius = 84;
  const circ = 2 * Math.PI * radius;

  const currentStep = intervalState.protocol?.steps[intervalState.stepIndex] ?? null;
  const stepPct =
    currentStep && currentStep.durationSec > 0
      ? Math.max(0, Math.min(1, intervalState.remainingSec / currentStep.durationSec))
      : 0;

  const stepColor =
    currentStep?.kind === 'hard'
      ? '#FB7185'
      : currentStep?.kind === 'test-window'
        ? '#eaca9f'
        : currentStep?.kind === 'warmup'
          ? '#a3d1fa'
          : '#b3dca2';

  return (
    <dialog
      ref={dialog}
      aria-labelledby="gym-timers-title"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
      className="fixed inset-0 m-auto w-full max-w-none h-dvh max-h-none bg-transparent text-inherit open:flex items-end sm:items-center justify-center p-0 sm:p-4 backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="w-full sm:max-w-md glass-card rounded-t-[var(--alpine-panel-radius)] sm:rounded-[var(--alpine-panel-radius)] border border-[var(--alpine-line)] overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--alpine-line)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Timer className="w-4 h-4 text-[var(--alpine-accent)]" />
            <h2 id="gym-timers-title" className="font-display font-bold text-white text-base">Gym Timers</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? 'Mute chime' : 'Enable chime'}
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-[var(--alpine-accent)]" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
            </button>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Close gym timers"
              title="Close"
              className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 p-1 rounded-xl bg-[var(--alpine-input)] border border-[var(--alpine-line)]">
            <button
              type="button"
              onClick={() => onModeChange('rest')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                mode === 'rest'
                  ? 'bg-cyan-400/20 text-[var(--alpine-accent)] border border-cyan-400/35'
                  : 'text-[var(--alpine-muted)] border border-transparent'
              }`}
            >
              Rest Timer
            </button>
            <button
              type="button"
              onClick={() => onModeChange('interval')}
              className={`py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                mode === 'interval'
                  ? 'bg-lime-400/15 text-lime-200 border border-lime-400/35'
                  : 'text-[var(--alpine-muted)] border border-transparent'
              }`}
            >
              Interval / Test
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 safe-pb">
          {mode === 'rest' ? (
            <>
              <div className="flex flex-col items-center">
                <div className="relative w-48 h-48 flex items-center justify-center">
                  <CountdownFlash running={rest.running} remainingSec={rest.remainingSec} className="rounded-full" />
                  <svg width="192" height="192" className="-rotate-90">
                    <circle
                      cx="96"
                      cy="96"
                      r={radius}
                      fill="none"
                      stroke="rgba(172,191,214,0.16)"
                      strokeWidth="10"
                    />
                    <circle
                      cx="96"
                      cy="96"
                      r={radius}
                      fill="none"
                      stroke={rest.remainingSec === 0 ? '#b3dca2' : '#a3d1fa'}
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={circ}
                      strokeDashoffset={circ * (1 - restPct)}
                      style={{ transition: 'stroke-dashoffset 250ms linear' }}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="font-tabular text-4xl font-bold text-white">
                      {formatMmSs(rest.remainingSec)}
                    </span>
                    <span className="text-[11px] uppercase tracking-wider text-[var(--alpine-muted)] mt-1">
                      {rest.remainingSec === 0 ? 'Ready!' : rest.label}
                    </span>
                  </div>
                </div>

                {/* Primary Controls */}
                <div className="flex items-center gap-3 mt-4">
                  <button
                    type="button"
                    onClick={() => onAdjustRest(-15)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold border border-white/10 cursor-pointer"
                  >
                    −15s
                  </button>
                  <button
                    type="button"
                    onClick={onToggleRest}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[var(--alpine-accent)] text-[var(--alpine-on-accent)] font-bold text-sm hover:brightness-105 cursor-pointer"
                  >
                    {rest.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {rest.running ? 'Pause' : 'Start'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustRest(15)}
                    className="px-3.5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-semibold border border-white/10 cursor-pointer"
                  >
                    +15s
                  </button>
                  <button
                    type="button"
                    onClick={onResetRest}
                    title="Reset"
                    className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Presets */}
              <div className="grid grid-cols-5 gap-2">
                {REST_PRESETS.map((p) => (
                  <button
                    key={p.sec}
                    type="button"
                    onClick={() => onStartRest(p.sec, `${p.label} rest`)}
                    className="py-2.5 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-slate-200 hover:text-[var(--alpine-accent)] text-xs font-tabular font-semibold border border-white/10 hover:border-cyan-400/35 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <label className="flex items-center justify-between px-3.5 py-3 rounded-xl bg-white/5 border border-white/8 text-xs text-slate-300 cursor-pointer">
                <span>Auto-start rest when logging a set</span>
                <input
                  type="checkbox"
                  checked={autoStartRest}
                  onChange={onToggleAutoStartRest}
                  className="w-4 h-4 accent-[var(--alpine-accent)] cursor-pointer"
                />
              </label>
            </>
          ) : (
            <>
              {/* Protocol Selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onLoadProtocol(suggestedWeekProtocol, false)}
                  className={`p-3 rounded-xl text-left border cursor-pointer transition-all ${
                    intervalState.protocol?.id === suggestedWeekProtocol.id
                      ? 'bg-lime-500/15 border-lime-400/40 text-lime-100'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                    {suggestedWeekProtocol.weeksLabel}
                  </div>
                  <div className="text-xs font-semibold mt-0.5 leading-snug">
                    {suggestedWeekProtocol.title}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onLoadProtocol(treadmillProtocol, false)}
                  className={`p-3 rounded-xl text-left border cursor-pointer transition-all ${
                    intervalState.protocol?.id === treadmillProtocol.id
                      ? 'bg-amber-500/15 border-amber-400/40 text-amber-100'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  <div className="text-[11px] font-bold uppercase tracking-wider opacity-80">
                    Thu Test
                  </div>
                  <div className="text-xs font-semibold mt-0.5 leading-snug">
                    Treadmill Test ({treadmillProtocol.totalMinutes}m)
                  </div>
                </button>
              </div>

              {intervalState.protocol ? (
                <div className="space-y-4">
                  <div className="flex flex-col items-center">
                    <div className="relative w-48 h-48 flex items-center justify-center">
                      <CountdownFlash
                        running={intervalState.running}
                        remainingSec={intervalState.remainingSec}
                        className="rounded-full"
                      />
                      <svg width="192" height="192" className="-rotate-90">
                        <circle
                          cx="96"
                          cy="96"
                          r={radius}
                          fill="none"
                          stroke="rgba(172,191,214,0.16)"
                          strokeWidth="10"
                        />
                        <circle
                          cx="96"
                          cy="96"
                          r={radius}
                          fill="none"
                          stroke={intervalState.completed ? '#b3dca2' : stepColor}
                          strokeWidth="10"
                          strokeLinecap="round"
                          strokeDasharray={circ}
                          strokeDashoffset={circ * (1 - (intervalState.completed ? 1 : stepPct))}
                          style={{ transition: 'stroke-dashoffset 250ms linear' }}
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
                        {intervalState.completed ? (
                          <>
                            <CheckCircle2 className="w-9 h-9 text-[#b3dca2] mb-1" />
                            <span className="font-display font-bold text-white text-lg">Done!</span>
                            <span className="text-[11px] text-[#b3dca2]">
                              {intervalState.protocol.totalMinutes} min complete
                            </span>
                          </>
                        ) : (
                          <>
                            <span
                              className="text-[10px] font-bold uppercase tracking-wider"
                              style={{ color: stepColor }}
                            >
                              {currentStep?.label}
                            </span>
                            <span className="font-tabular text-4xl font-bold text-white mt-0.5">
                              {formatMmSs(intervalState.remainingSec)}
                            </span>
                            <span className="font-tabular text-[11px] text-slate-300 mt-1">
                              {currentStep?.targetHrLabel}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5 mt-4">
                      {!intervalState.completed && (
                        <>
                          <button
                            type="button"
                            onClick={onToggleInterval}
                            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#b3dca2] text-[var(--alpine-on-accent)] font-bold text-sm hover:brightness-105 cursor-pointer"
                          >
                            {intervalState.running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                            {intervalState.running ? 'Pause' : 'Start'}
                          </button>
                          <button
                            type="button"
                            onClick={onSkipIntervalStep}
                            title="Skip step"
                            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 cursor-pointer"
                          >
                            <SkipForward className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={onResetInterval}
                        title="Restart protocol"
                        className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                    </div>

                    {intervalState.completed && onLogProtocolToSession && (
                      <button
                        type="button"
                        onClick={() =>
                          onLogProtocolToSession(
                            intervalState.protocol!.totalMinutes,
                            intervalState.protocol!.title
                          )
                        }
                        className="mt-3 w-full py-2.5 rounded-xl bg-cyan-400/20 hover:bg-cyan-400/30 text-[var(--alpine-accent)] border border-cyan-400/40 text-xs font-semibold cursor-pointer"
                      >
                        Log {intervalState.protocol.totalMinutes} min to Active Session
                      </button>
                    )}
                  </div>

                  {/* Step List */}
                  <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                    {intervalState.protocol.steps.map((st, idx) => {
                      const isCurrent = idx === intervalState.stepIndex && !intervalState.completed;
                      const isPast = intervalState.completed || idx < intervalState.stepIndex;
                      return (
                        <div
                          key={`${st.label}-${idx}`}
                          className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs border ${
                            isCurrent
                              ? 'bg-white/10 border-cyan-400/40 text-white'
                              : isPast
                                ? 'bg-white/[0.02] border-white/5 text-slate-500 line-through'
                                : 'bg-white/[0.03] border-white/5 text-slate-300'
                          }`}
                        >
                          <span className="font-medium">{st.label}</span>
                          <span className="font-tabular">
                            {Math.round(st.durationSec / 60)}m · {st.targetHrLabel}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="text-center py-6 text-xs text-[var(--alpine-muted)]">
                  Select a protocol above to begin your interval or treadmill test timer.
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </dialog>
  );
}
