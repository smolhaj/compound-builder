import { afterEach, describe, expect, it } from 'vitest';
import { PALETTES, PALETTE_IDS, VISIONS, activePaletteId, applyPalette, colorGap, parsePalette } from './palette';
import { TONE } from './hud/style';
import { SCENES, T, roleContrast } from './hud/tokens';

afterEach(() => applyPalette('default'));
const hexOf = (n: number) => '#' + n.toString(16).padStart(6, '0');
const rgbHex = (c: number[]) => '#' + c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');

describe('palette', () => {
  it('the default palette is exactly the shipped HUD colors', () => {
    expect(PALETTES.default.tone).toEqual({ good: '#a8d080', warn: '#f0c070', bad: '#ff9070', info: '#8fc0e8' });
    expect(PALETTES.default.fire.high).toBe(0xe03020);
  });
  it('parsePalette falls back to the default', () => {
    expect(parsePalette(null)).toBe('default'); expect(parsePalette('nope')).toBe('default'); expect(parsePalette('colorblind')).toBe('colorblind');
  });
  it('good, warn, bad and info stay apart under every kind of color blindness in the color-blind set', () => {
    const t = PALETTES.colorblind.tone, ks = ['good', 'warn', 'bad', 'info'] as const;
    for (const v of [undefined, ...VISIONS]) for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++)
      expect(colorGap(t[ks[i]], t[ks[j]], v), `${ks[i]} vs ${ks[j]} (${v ?? 'normal'})`).toBeGreaterThanOrEqual(18);
  });
  it('the fire and lane colors stay apart too', () => {
    const f = PALETTES.colorblind.fire, l = PALETTES.colorblind.lane;
    const fire = [hexOf(f.low), hexOf(f.moderate), hexOf(f.high)], lane = [l.easy, l.scramble, l.cliff, l.creek].map(rgbHex);
    for (const set of [fire, lane]) for (const v of [undefined, ...VISIONS]) for (let i = 0; i < set.length; i++) for (let j = i + 1; j < set.length; j++)
      expect(colorGap(set[i], set[j], v), `${set[i]} vs ${set[j]} (${v ?? 'normal'})`).toBeGreaterThanOrEqual(18);
  });
  it('every tone color reads on the panel over every reference scene (4.5:1 like the default)', () => {
    for (const id of PALETTE_IDS) for (const k of ['good', 'warn', 'bad', 'info'] as const) for (const scene of Object.values(SCENES))
      expect(roleContrast(PALETTES[id].tone[k], T.color.panel, scene), `${id} ${k}`).toBeGreaterThanOrEqual(4.5);
  });
  it('applyPalette swaps the live tone colors and back', () => {
    applyPalette('colorblind');
    expect(activePaletteId()).toBe('colorblind'); expect(TONE.good).toBe('#56b4e9'); expect(T.color.bad).toBe('#ff8c42');
    applyPalette('default');
    expect(TONE.good).toBe('#a8d080'); expect(T.color.bad).toBe('#ff9070');
  });
});
