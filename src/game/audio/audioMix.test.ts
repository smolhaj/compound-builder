import { describe, expect, it } from 'vitest';
import {
  GROUP_OF, LAYERS, birdDaylight, busGains, drawCount, edgeEvents, eventRates, layerTargets, nightness, parseAudioSettings, serializeAudioSettings, volToGain,
  DEFAULT_AUDIO, type AudioInputs,
} from './audioMix';

const base: AudioInputs = { region: 'appalachia', season: 'summer', weather: 'clear', hour: 9, paused: false, hidden: false, cut: 'none', fire: 0 };
const at = (p: Partial<AudioInputs>) => layerTargets({ ...base, ...p });

describe('audio mix: what plays when', () => {
  it('birds by day, crickets at night, never swapped', () => {
    expect(at({ hour: 7 }).birds).toBeGreaterThan(0.5);
    expect(at({ hour: 7 }).crickets).toBe(0);
    expect(at({ hour: 23 }).birds).toBe(0);
    expect(at({ hour: 23 }).crickets).toBeGreaterThan(0.5);
    expect(at({ hour: 2 }).crickets).toBeGreaterThan(0.5);
    expect(birdDaylight(12)).toBeGreaterThan(0.9);
    expect(nightness(12)).toBe(0);
  });
  it('rain and storm silence the birds and the crickets, and bring the rain', () => {
    const r = at({ weather: 'rain' }), s = at({ weather: 'storm', hour: 22 });
    expect(r.birds).toBe(0); expect(r.rain).toBeGreaterThan(0.3);
    expect(s.crickets).toBeLessThan(0.2); expect(s.wind).toBeGreaterThan(r.wind);
    expect(at({}).rain).toBe(0);
  });
  it('snow hushes the world and there are no insects in winter', () => {
    const w = at({ weather: 'snow', season: 'winter', hour: 22 });
    expect(w.hush).toBeGreaterThan(0.3); expect(w.crickets).toBe(0); expect(w.wind).toBeLessThan(at({ weather: 'clear' }).wind);
    expect(at({ season: 'winter', hour: 22 }).crickets).toBe(0);
  });
  it('region shapes the wind and the birds', () => {
    expect(at({ region: 'plains' }).wind).toBeGreaterThan(at({ region: 'north_woods' }).wind);
    expect(at({ region: 'desert' }).birds).toBeLessThan(at({ region: 'appalachia' }).birds);
  });
  it('the raid scene brings gunfire and impacts; the gate card alone does not', () => {
    expect(at({ cut: 'fight' }).gun).toBe(1); expect(at({ cut: 'fight' }).impact).toBeGreaterThan(0.5);
    expect(at({ cut: 'prompt' }).gun).toBe(0); expect(at({ cut: 'tail' }).gun).toBe(0);
    expect(at({ cut: 'lead' }).gun).toBeGreaterThan(0); expect(at({ cut: 'lead' }).gun).toBeLessThan(1);
    expect(at({ cut: 'fight' }).birds).toBeLessThan(at({}).birds);
  });
  it('fire crackle follows the fire; a paused game is calmer, a paused cutscene is not', () => {
    expect(at({ fire: 0 }).fire).toBe(0); expect(at({ fire: 0.8 }).fire).toBe(0.8);
    expect(at({ fire: 0.8, paused: true }).fire).toBeLessThan(0.8);
    expect(at({ cut: 'fight', paused: true }).gun).toBe(1);
  });
  it('a hidden tab is silent in every layer', () => {
    const t = at({ hidden: true, cut: 'fight', fire: 1, weather: 'storm' });
    for (const k of LAYERS) expect(t[k]).toBe(0);
  });
});

describe('audio mix: levels and settings', () => {
  it('mute silences every bus; sliders scale by group', () => {
    const t = at({ cut: 'fight', fire: 1 });
    for (const v of Object.values(busGains(t, { ...DEFAULT_AUDIO, muted: true }))) expect(v).toBe(0);
    const loud = busGains(t, { master: 1, ambience: 1, effects: 1, muted: false });
    const quietFx = busGains(t, { master: 1, ambience: 1, effects: 0.2, muted: false });
    expect(quietFx.gun).toBeLessThan(loud.gun); expect(quietFx.wind).toBe(loud.wind);
    for (const k of LAYERS) { expect(loud[k]).toBeLessThanOrEqual(1); expect(GROUP_OF[k]).toBeTruthy(); }
    expect(busGains(t, { ...DEFAULT_AUDIO, master: 0 }).gun).toBe(0);
  });
  it('the slider curve is monotone and capped', () => {
    expect(volToGain(0)).toBe(0); expect(volToGain(1)).toBeLessThan(0.95);
    expect(volToGain(0.5)).toBeLessThan(volToGain(0.6));
    expect(volToGain(5)).toBe(volToGain(1)); expect(volToGain(NaN)).toBe(0);
  });
  it('settings round-trip and bad input falls back to the defaults', () => {
    const s = { master: 0.3, ambience: 0.5, effects: 0.9, muted: true };
    expect(parseAudioSettings(serializeAudioSettings(s))).toEqual(s);
    expect(parseAudioSettings(null)).toEqual(DEFAULT_AUDIO); expect(parseAudioSettings('{nope')).toEqual(DEFAULT_AUDIO);
    expect(parseAudioSettings('{"master":9,"muted":"yes"}')).toEqual({ ...DEFAULT_AUDIO, master: 1 });
  });
});

describe('audio mix: events', () => {
  it('scheduled sounds only run when their layer is up, and are capped per step', () => {
    expect(eventRates(at({ hour: 23 })).chirp).toBe(0); expect(eventRates(at({ hour: 8 })).chirp).toBeGreaterThan(0);
    expect(eventRates(at({})).pop).toBe(0); expect(eventRates(at({ fire: 1 })).pop).toBeGreaterThan(5);
    expect(eventRates(at({ cut: 'fight' })).shot).toBeGreaterThan(1);
    expect(drawCount(0, 1, () => 0)).toBe(0); expect(drawCount(100, 1, () => 0)).toBe(2); expect(drawCount(1, 0.25, () => 0.99)).toBe(0);
  });
  it('the alarm fires when a raid reaches the gate, the warning when the wave clock turns', () => {
    expect(edgeEvents(null, { wave: 'warning', cut: 'prompt' })).toEqual([]);
    expect(edgeEvents({ wave: 'quiet', cut: 'none' }, { wave: 'quiet', cut: 'prompt' })).toEqual(['alarm']);
    expect(edgeEvents({ wave: 'quiet', cut: 'none' }, { wave: 'warning', cut: 'none' })).toEqual(['warn']);
    expect(edgeEvents({ wave: 'warning', cut: 'none' }, { wave: 'warning', cut: 'none' })).toEqual([]);
    expect(edgeEvents({ wave: 'warning', cut: 'prompt' }, { wave: 'arriving', cut: 'playing' as never })).toEqual([]);
  });
});
