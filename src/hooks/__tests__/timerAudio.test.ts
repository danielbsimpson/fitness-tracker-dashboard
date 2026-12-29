import { afterEach, describe, expect, it, vi } from 'vitest';

/** Minimal AudioContext that records the tones it was asked to start. */
function fakeAudioContext(state: 'running' | 'suspended', resume: () => Promise<void>) {
  const tones: number[] = [];
  let constructed = 0;
  class FakeAudioContext {
    state = state;
    currentTime = 0;
    destination = {};
    resume = resume;
    constructor() {
      constructed++;
    }
    createOscillator() {
      let hz = 0;
      return {
        frequency: { setValueAtTime: (v: number) => (hz = v) },
        connect: () => {},
        start: () => tones.push(hz),
        stop: () => {},
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: () => {},
      };
    }
  }
  return { FakeAudioContext, tones, constructedCount: () => constructed };
}

async function loadWith(ctor: unknown) {
  vi.resetModules();
  vi.stubGlobal('window', { AudioContext: ctor });
  vi.stubGlobal('navigator', {});
  return import('../timerAudio');
}

afterEach(() => vi.unstubAllGlobals());

describe('Timer sounds', () => {
  it('plays a countdown ding that differs from the completion chime', async () => {
    const { FakeAudioContext, tones } = fakeAudioContext('running', async () => {});
    const { playTimerSound } = await loadWith(FakeAudioContext);
    playTimerSound('countdown', true);
    const ding = tones.splice(0);
    playTimerSound('done', true);
    expect(ding).toHaveLength(1);
    expect(tones).toHaveLength(3);
    expect(tones).not.toContain(ding[0]);
  });

  it('stays silent when timer sound is muted', async () => {
    const { FakeAudioContext, tones, constructedCount } = fakeAudioContext('running', async () => {});
    const { playTimerSound, unlockTimerAudio } = await loadWith(FakeAudioContext);
    unlockTimerAudio(false);
    playTimerSound('countdown', false);
    expect(tones).toEqual([]);
    expect(constructedCount()).toBe(0);
  });

  it('never throws or plays late when the browser blocks autoplay', async () => {
    const blocked = fakeAudioContext('suspended', () => Promise.reject(new Error('NotAllowedError')));
    const { playTimerSound } = await loadWith(blocked.FakeAudioContext);
    expect(() => playTimerSound('countdown', true)).not.toThrow();
    await Promise.resolve();
    expect(blocked.tones).toEqual([]);

    const broken = await loadWith(
      class {
        constructor() {
          throw new Error('no audio hardware');
        }
      }
    );
    expect(() => broken.playTimerSound('countdown', true)).not.toThrow();
  });
});
