import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_REST_SEC, clampRestSeconds } from '../engine/restTimer';
import { createCountdownCue } from '../engine/timerCues';
import type { IntervalProtocol } from '../engine/types';
import { triggerHaptic } from './feedback';
import { playTimerSound, unlockTimerAudio } from './timerAudio';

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

const REST_STORAGE_KEY = 'fitness.rest.v1';
const idleRest: RestTimerState = {
  running: false,
  totalSec: 90,
  remainingSec: 90,
  endAtMs: null,
  label: 'Rest timer',
  baseSec: 90,
  ownerKey: null,
};

export function restoreRest(raw: unknown, now: number): RestTimerState {
  if (!raw || typeof raw !== 'object') return idleRest;
  const saved = raw as RestTimerState;
  if (
    typeof saved.running !== 'boolean' ||
    typeof saved.label !== 'string' ||
    (saved.ownerKey !== null && typeof saved.ownerKey !== 'string') ||
    ![saved.baseSec, saved.totalSec, saved.remainingSec].every(
      (n) => Number.isInteger(n) && n > 0 && n <= MAX_REST_SEC
    )
  )
    return idleRest;
  if (!saved.running) return { ...saved, endAtMs: null };
  if (!saved.endAtMs || !Number.isSafeInteger(saved.endAtMs)) return idleRest;
  const remainingSec = Math.ceil((saved.endAtMs - now) / 1000);
  return remainingSec > 0 && remainingSec <= saved.totalSec ? { ...saved, remainingSec } : idleRest;
}

export function useTimers(soundEnabled: boolean, hapticsEnabled = false) {
  const [rest, setRest] = useState<RestTimerState>(() => {
    try {
      return restoreRest(
        JSON.parse(sessionStorage.getItem(REST_STORAGE_KEY) ?? 'null'),
        Date.now()
      );
    } catch {
      return idleRest;
    }
  });

  useEffect(() => {
    try {
      if (
        rest.running ||
        (rest.remainingSec > 0 && (rest.ownerKey || rest.remainingSec !== rest.totalSec))
      ) {
        sessionStorage.setItem(REST_STORAGE_KEY, JSON.stringify(rest));
      } else sessionStorage.removeItem(REST_STORAGE_KEY);
    } catch {
      // The in-memory timer still works when browser storage is disabled.
    }
  }, [rest]);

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
  const hapticsRef = useRef(hapticsEnabled);
  hapticsRef.current = hapticsEnabled;
  const [restCue] = useState(() => {
    const cue = createCountdownCue();
    // A reload during the last seconds must not repeat the current cue.
    if (rest.running) cue.shouldDing(rest.remainingSec);
    return cue;
  });
  const [intervalCue] = useState(createCountdownCue);

  // Timestamp-driven tick so timers stay accurate across phone sleep / tab switches
  useEffect(() => {
    if (!rest.running && !intervalState.running) return;
    const id = window.setInterval(() => {
      const now = Date.now();

      if (rest.running && rest.endAtMs !== null) {
        const rem = Math.max(0, Math.ceil((rest.endAtMs - now) / 1000));
        if (restCue.shouldDing(rem)) playTimerSound('countdown', soundRef.current);
        if (rem <= 0) {
          playTimerSound('done', soundRef.current);
          triggerHaptic('complete', hapticsRef.current);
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
        if (intervalCue.shouldDing(rem)) playTimerSound('countdown', soundRef.current);
        if (rem <= 0) {
          const nextIdx = intervalState.stepIndex + 1;
          if (nextIdx >= intervalState.protocol.steps.length) {
            playTimerSound('done', soundRef.current);
            triggerHaptic('complete', hapticsRef.current);
            setIntervalState((prev) => ({
              ...prev,
              running: false,
              remainingSec: 0,
              stepEndAtMs: null,
              completed: true,
            }));
          } else {
            const nextStep = intervalState.protocol.steps[nextIdx];
            playTimerSound('step', soundRef.current);
            triggerHaptic('tap', hapticsRef.current);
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
  }, [
    rest.running,
    rest.endAtMs,
    intervalState.running,
    intervalState.stepEndAtMs,
    intervalState.protocol,
    intervalState.stepIndex,
    restCue,
    intervalCue,
  ]);

  const startRest = useCallback(
    (seconds: number, label = 'Rest timer', ownerKey: string | null = null) => {
      unlockTimerAudio(soundRef.current);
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
    },
    []
  );

  const toggleRest = useCallback(() => {
    unlockTimerAudio(soundRef.current);
    setRest((prev) => {
      if (prev.running) {
        const rem = prev.endAtMs
          ? Math.max(0, Math.ceil((prev.endAtMs - Date.now()) / 1000))
          : prev.remainingSec;
        return { ...prev, running: false, remainingSec: rem, endAtMs: null };
      }
      const sec = prev.remainingSec > 0 ? prev.remainingSec : prev.baseSec;
      return { ...prev, running: true, remainingSec: sec, endAtMs: Date.now() + sec * 1000 };
    });
  }, []);

  const adjustRest = useCallback((deltaSec: number) => {
    setRest((prev) => {
      const base =
        prev.running && prev.endAtMs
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
    unlockTimerAudio(soundRef.current);
    setIntervalState((prev) => {
      if (!prev.protocol || prev.completed) return prev;
      if (prev.running) {
        const rem = prev.stepEndAtMs
          ? Math.max(0, Math.ceil((prev.stepEndAtMs - Date.now()) / 1000))
          : prev.remainingSec;
        return { ...prev, running: false, remainingSec: rem, stepEndAtMs: null };
      }
      const sec =
        prev.remainingSec > 0 ? prev.remainingSec : prev.protocol.steps[prev.stepIndex].durationSec;
      return { ...prev, running: true, remainingSec: sec, stepEndAtMs: Date.now() + sec * 1000 };
    });
  }, []);

  const skipIntervalStep = useCallback(() => {
    setIntervalState((prev) => {
      if (!prev.protocol) return prev;
      const nextIdx = prev.stepIndex + 1;
      if (nextIdx >= prev.protocol.steps.length) {
        playTimerSound('done', soundRef.current);
        triggerHaptic('complete', hapticsRef.current);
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
