import { useCallback, useEffect, useRef, useState } from 'react';
import { clampRestSeconds } from '../engine/restTimer';
import type { IntervalProtocol } from '../engine/types';

function playChime(type: 'done' | 'step', enabled: boolean) {
  if (!enabled) return;
  try {
    if (navigator.vibrate) {
      navigator.vibrate(type === 'done' ? [220, 100, 220, 100, 320] : [140, 80, 140]);
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = type === 'done' ? [523.25, 659.25, 783.99] : [659.25, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.14);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.16, ctx.currentTime + i * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.3);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore audio errors when autoplay is restricted
  }
}

export interface RestTimerState {
  running: boolean;
  totalSec: number;
  remainingSec: number;
  endAtMs: number | null;
  label: string;
  /** Duration it was started with, before any ±15s nudges. */
  baseSec: number;
  /** Exercise card that started this rest, or null for the Gym Timers drawer. */
  ownerKey: string | null;
}

export interface IntervalTimerState {
  protocol: IntervalProtocol | null;
  stepIndex: number;
  running: boolean;
  remainingSec: number;
  stepEndAtMs: number | null;
  completed: boolean;
}

export function useTimers(soundEnabled: boolean) {
  const [rest, setRest] = useState<RestTimerState>({
    running: false,
    totalSec: 90,
    remainingSec: 90,
    endAtMs: null,
    label: 'Rest timer',
    baseSec: 90,
    ownerKey: null,
  });

  const [intervalState, setIntervalState] = useState<IntervalTimerState>({
    protocol: null,
    stepIndex: 0,
    running: false,
    remainingSec: 0,
    stepEndAtMs: null,
    completed: false,
  });

  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  // Timestamp-driven tick so timers stay accurate across phone sleep / tab switches
  useEffect(() => {
    if (!rest.running && !intervalState.running) return;
    const id = window.setInterval(() => {
      const now = Date.now();

      if (rest.running && rest.endAtMs !== null) {
        const rem = Math.max(0, Math.ceil((rest.endAtMs - now) / 1000));
        if (rem <= 0) {
          playChime('done', soundRef.current);
          setRest((prev) => ({
            ...prev,
            running: false,
            remainingSec: 0,
            endAtMs: null,
          }));
        } else {
          setRest((prev) => (prev.remainingSec === rem ? prev : { ...prev, remainingSec: rem }));
        }
      }

      if (intervalState.running && intervalState.stepEndAtMs !== null && intervalState.protocol) {
        const rem = Math.max(0, Math.ceil((intervalState.stepEndAtMs - now) / 1000));
        if (rem <= 0) {
          const nextIdx = intervalState.stepIndex + 1;
          if (nextIdx >= intervalState.protocol.steps.length) {
            playChime('done', soundRef.current);
            setIntervalState((prev) => ({
              ...prev,
              running: false,
              remainingSec: 0,
              stepEndAtMs: null,
              completed: true,
            }));
          } else {
            const nextStep = intervalState.protocol.steps[nextIdx];
            playChime('step', soundRef.current);
            setIntervalState((prev) => ({
              ...prev,
              stepIndex: nextIdx,
              remainingSec: nextStep.durationSec,
              stepEndAtMs: now + nextStep.durationSec * 1000,
            }));
          }
        } else {
          setIntervalState((prev) =>
            prev.remainingSec === rem ? prev : { ...prev, remainingSec: rem }
          );
        }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [rest.running, rest.endAtMs, intervalState.running, intervalState.stepEndAtMs, intervalState.protocol, intervalState.stepIndex]);

  const startRest = useCallback((
    seconds: number,
    label = 'Rest timer',
    ownerKey: string | null = null
  ) => {
    const clean = clampRestSeconds(seconds);
    setRest({
      running: true,
      totalSec: clean,
      remainingSec: clean,
      endAtMs: Date.now() + clean * 1000,
      label,
      baseSec: clean,
      ownerKey,
    });
  }, []);

  const toggleRest = useCallback(() => {
    setRest((prev) => {
      if (prev.running) {
        const rem = prev.endAtMs ? Math.max(0, Math.ceil((prev.endAtMs - Date.now()) / 1000)) : prev.remainingSec;
        return { ...prev, running: false, remainingSec: rem, endAtMs: null };
      }
      const sec = prev.remainingSec > 0 ? prev.remainingSec : prev.baseSec;
      return { ...prev, running: true, remainingSec: sec, endAtMs: Date.now() + sec * 1000 };
    });
  }, []);

  const adjustRest = useCallback((deltaSec: number) => {
    setRest((prev) => {
      const base = prev.running && prev.endAtMs
        ? Math.max(0, Math.ceil((prev.endAtMs - Date.now()) / 1000))
        : prev.remainingSec;
      const nextRem = Math.max(0, base + deltaSec);
      return {
        ...prev,
        totalSec: Math.max(prev.totalSec, nextRem),
        remainingSec: nextRem,
        endAtMs: prev.running ? Date.now() + nextRem * 1000 : null,
      };
    });
  }, []);

  const resetRest = useCallback(() => {
    setRest((prev) => ({
      ...prev,
      running: false,
      totalSec: prev.baseSec,
      remainingSec: prev.baseSec,
      endAtMs: null,
      ownerKey: null,
    }));
  }, []);

  const loadProtocol = useCallback((protocol: IntervalProtocol, autoStart = false) => {
    const first = protocol.steps[0];
    const dur = first?.durationSec ?? 0;
    setIntervalState({
      protocol,
      stepIndex: 0,
      running: autoStart && dur > 0,
      remainingSec: dur,
      stepEndAtMs: autoStart && dur > 0 ? Date.now() + dur * 1000 : null,
      completed: false,
    });
  }, []);

  const toggleInterval = useCallback(() => {
    setIntervalState((prev) => {
      if (!prev.protocol || prev.completed) return prev;
      if (prev.running) {
        const rem = prev.stepEndAtMs
          ? Math.max(0, Math.ceil((prev.stepEndAtMs - Date.now()) / 1000))
          : prev.remainingSec;
        return { ...prev, running: false, remainingSec: rem, stepEndAtMs: null };
      }
      const sec = prev.remainingSec > 0 ? prev.remainingSec : prev.protocol.steps[prev.stepIndex].durationSec;
      return { ...prev, running: true, remainingSec: sec, stepEndAtMs: Date.now() + sec * 1000 };
    });
  }, []);

  const skipIntervalStep = useCallback(() => {
    setIntervalState((prev) => {
      if (!prev.protocol) return prev;
      const nextIdx = prev.stepIndex + 1;
      if (nextIdx >= prev.protocol.steps.length) {
        playChime('done', soundRef.current);
        return {
          ...prev,
          running: false,
          remainingSec: 0,
          stepEndAtMs: null,
          completed: true,
        };
      }
      const nextStep = prev.protocol.steps[nextIdx];
      return {
        ...prev,
        stepIndex: nextIdx,
        remainingSec: nextStep.durationSec,
        stepEndAtMs: prev.running ? Date.now() + nextStep.durationSec * 1000 : null,
        completed: false,
      };
    });
  }, []);

  const resetInterval = useCallback(() => {
    setIntervalState((prev) => {
      if (!prev.protocol) return prev;
      const first = prev.protocol.steps[0];
      return {
        ...prev,
        stepIndex: 0,
        running: false,
        remainingSec: first?.durationSec ?? 0,
        stepEndAtMs: null,
        completed: false,
      };
    });
  }, []);

  return {
    rest,
    intervalState,
    startRest,
    toggleRest,
    adjustRest,
    resetRest,
    loadProtocol,
    toggleInterval,
    skipIntervalStep,
    resetInterval,
  };
}

export function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
