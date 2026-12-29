import { isCountdownWarning } from '../engine/timerCues';

/**
 * Overlay for a `relative` timer surface. Re-keyed on each second so the pulse
 * restarts exactly once per second and vanishes as soon as the timer stops.
 */
export function CountdownFlash({
  running,
  remainingSec,
  className = '',
}: {
  running: boolean;
  remainingSec: number;
  className?: string;
}) {
  if (!isCountdownWarning(running, remainingSec)) return null;
  return (
    <span
      key={remainingSec}
      aria-hidden="true"
      data-countdown-flash={remainingSec}
      className={`timer-flash absolute inset-0 pointer-events-none ${className}`}
    />
  );
}
