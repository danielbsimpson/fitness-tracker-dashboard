type TimerSound = 'done' | 'step' | 'countdown';

interface SoundSpec {
  notesHz: number[];
  peakGain: number;
  noteSec: number;
  vibrate?: number[];
}

const SOUNDS: Record<TimerSound, SoundSpec> = {
  done: {
    notesHz: [523.25, 659.25, 783.99],
    peakGain: 0.16,
    noteSec: 0.28,
    vibrate: [220, 100, 220, 100, 320],
  },
  step: { notesHz: [659.25, 880], peakGain: 0.16, noteSec: 0.28, vibrate: [140, 80, 140] },
  // One quiet low note, so it reads as "almost" rather than "go"
  countdown: { notesHz: [440], peakGain: 0.05, noteSec: 0.14 },
};

const NOTE_GAP_SEC = 0.14;
/** A sound that could not start within this window is dropped, not played late. */
const MAX_START_DELAY_MS = 400;

let sharedCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (sharedCtx && sharedCtx.state !== 'closed') return sharedCtx;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  sharedCtx = Ctor ? new Ctor() : null;
  return sharedCtx;
}

function scheduleNotes(ctx: AudioContext, spec: SoundSpec) {
  spec.notesHz.forEach((freq, i) => {
    const startAt = ctx.currentTime + i * NOTE_GAP_SEC;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(spec.peakGain, startAt + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + spec.noteSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + spec.noteSec + 0.02);
  });
}

/**
 * Call from a tap so mobile browsers allow the timer's later, unprompted sounds.
 */
export function unlockTimerAudio(enabled: boolean): void {
  if (!enabled) return;
  try {
    const ctx = getContext();
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch {
    // Audio is optional; the visual timer still works
  }
}

export function playTimerSound(sound: TimerSound, enabled: boolean): void {
  if (!enabled) return;
  try {
    const spec = SOUNDS[sound];
    if (spec.vibrate && navigator.vibrate) navigator.vibrate(spec.vibrate);
    const ctx = getContext();
    if (!ctx) return;
    if (ctx.state === 'running') {
      scheduleNotes(ctx, spec);
      return;
    }
    const requestedAt = Date.now();
    ctx
      .resume()
      .then(() => {
        if (Date.now() - requestedAt <= MAX_START_DELAY_MS) scheduleNotes(ctx, spec);
      })
      .catch(() => {});
  } catch {
    // Ignore audio errors when autoplay is restricted
  }
}
