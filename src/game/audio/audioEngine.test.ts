import { describe, expect, it } from 'vitest';
import { audioEngine, readInputs, useAudioSettings } from './audioEngine';

describe('audio engine without WebAudio', () => {
  it('start is a no-op (no window or no AudioContext) and never throws', () => {
    expect(() => audioEngine.start()).not.toThrow();
    expect(() => audioEngine.start()).not.toThrow();
  });
  it('reads the game into mixer inputs', () => {
    const i = readInputs();
    expect(typeof i.region).toBe('string'); expect(i.hour).toBeGreaterThanOrEqual(0); expect(i.cut).toBe('none');
  });
  it('mute toggles and drives the master gain', () => {
    const s = useAudioSettings.getState(); s.set({ muted: false, master: 0.5 });
    expect(audioEngine.masterGain()).toBeGreaterThan(0);
    s.toggleMute(); expect(audioEngine.masterGain()).toBe(0);
    s.toggleMute(); expect(useAudioSettings.getState().muted).toBe(false);
  });
});
