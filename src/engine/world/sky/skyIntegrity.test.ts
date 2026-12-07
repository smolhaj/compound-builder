/**
 * Visual integrity gate, layer 1c (docs/VISUAL_QA.md): the sky, fog and light numbers for EVERY hour x weather kind (and the season / climate
 * targets for every region x day of the year), as pure numbers: finite, in a plausible range, never black or blown out, and a clear sky stays
 * blue under any haze (the lavender-noon bug). It runs the same functions the world runs (phaseWeights, blendSkyPalettes, WorldScene's own
 * weather-on-sky pass, hazeTarget), so a palette edit that breaks a combination fails here, not in a screenshot weeks later.
 */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { SKY_PALETTES, blendSkyPalettes, createSkyPalette, type SkyPalette } from './ProceduralSky';
import { phaseWeights } from './dayPhase';
import { hazeTarget } from './skyHaze';
import { WorldScene } from '../WorldScene';
import { KIND_TARGETS, WEATHER_KINDS, type WeatherKind } from '../weather/weatherState';
import { CLIMATES, SEASON_KEYS, seasonTargets } from '../season/seasonState';

type Rig = Record<'day' | 'golden' | 'night', { sun: number; hemi: number; fill: number; rim: number }>;
const RIG = (WorldScene as unknown as { RIG: Rig }).RIG;
const applyWx = (WorldScene.prototype as unknown as { _applyWeatherToSky(this: unknown, s: SkyPalette, o: number, f: number, fl: number): void })._applyWeatherToSky;
const ctx = { _c: { tmp: new THREE.Color() } };

const COLORS = ['zenith', 'horizonSun', 'horizonAnti', 'fog', 'sunColor', 'cloudLit', 'cloudShade', 'glow'] as const;
const lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.55 + c.b * 0.15;

/** The sky the world draws at an hour under a weather kind (0 to 1 strength of the kind's target). */
function skyAt(hour: number, kind: WeatherKind, strength = 1): { sky: SkyPalette; wd: number; wg: number; wn: number } {
  const ph = phaseWeights(hour);
  const sky = blendSkyPalettes(createSkyPalette(), [[SKY_PALETTES.day, ph.day], [hour < 12 ? SKY_PALETTES.dawn : SKY_PALETTES.golden, ph.golden], [SKY_PALETTES.night, ph.night]]);
  const t = KIND_TARGETS[kind];
  const o = Math.min(1, t.cloud * strength), f = t.fog * strength, fl = 0;
  if (o > 0.001 || f > 0.001) applyWx.call(ctx, sky, o, f, fl);
  return { sky, wd: ph.day, wg: ph.golden, wn: ph.night };
}
const HOURS = Array.from({ length: 48 }, (_, i) => i / 2);

describe('sky and light palettes: every hour x every weather kind', () => {
  it('every color is finite and in a plausible range (no NaN, nothing over 4, no negatives)', () => {
    const bad: string[] = [];
    for (const kind of WEATHER_KINDS) for (const h of HOURS) {
      const { sky } = skyAt(h, kind);
      for (const k of COLORS) { const c = sky[k]; if (![c.r, c.g, c.b].every(v => Number.isFinite(v) && v >= -1e-6 && v < 4)) bad.push(`${kind}@${h} ${k} ${[c.r, c.g, c.b].map(v => v.toFixed(2))}`); }
      // (sunDisc and sunGlow are shader gains, not colors: the disc runs up to the teens)
      for (const [k, max] of [['sunDisc', 30], ['sunGlow', 30], ['cloudCover', 1.0001]] as const) if (!Number.isFinite(sky[k]) || sky[k] < -1e-6 || sky[k] > max) bad.push(`${kind}@${h} ${k} ${sky[k]}`);
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });

  it('the day sky is never black or blown out; the night sky is dark but never pure black; the fog is never black', () => {
    const bad: string[] = [];
    for (const kind of WEATHER_KINDS) for (const h of HOURS) {
      const { sky, wd, wn } = skyAt(h, kind);
      const zl = lum(sky.zenith), hl = (lum(sky.horizonSun) + lum(sky.horizonAnti)) / 2, fl = lum(sky.fog);
      if (wd > 0.95) {
        if (hl < 0.12 || hl > 2.2) bad.push(`${kind}@${h} day horizon luminance ${hl.toFixed(2)}`);
        if (zl < 0.03 || zl > 2.2) bad.push(`${kind}@${h} day zenith luminance ${zl.toFixed(2)}`);
        if (fl < 0.12) bad.push(`${kind}@${h} day fog ${fl.toFixed(2)} too dark`);
      }
      if (wn > 0.95) {
        if (hl > 0.2) bad.push(`${kind}@${h} night horizon ${hl.toFixed(2)} too bright`);
        if (sky.fog.b < 0.006) bad.push(`${kind}@${h} night fog b ${sky.fog.b.toFixed(3)} pure black`);
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });

  it('a clear or partly cloudy noon sky is blue at the zenith and the horizon; nothing else leads', () => {
    const bad: string[] = [];
    for (const kind of ['clear', 'partly'] as const) for (const h of [9, 10, 11, 12, 13, 14, 15]) {
      const { sky } = skyAt(h, kind);
      for (const k of ['zenith', 'horizonAnti'] as const) { const c = sky[k]; if (!(c.b >= c.g && c.g >= c.r)) bad.push(`${kind}@${h} ${k} not blue-led ${[c.r, c.g, c.b].map(v => v.toFixed(2))}`); }
    }
    expect(bad).toEqual([]);
  });

  it('thin haze keeps a blue noon blue (hue never turns lavender: green never falls below both red and blue), at every strength', () => {
    const bad: string[] = [];
    for (let a = 0; a <= 1.0001; a += 0.05) {
      const base = skyAt(12, 'clear').sky;
      const hz = hazeTarget([base.fog.r, base.fog.g, base.fog.b], a);
      if (!hz.every(Number.isFinite)) bad.push(`haze ${a} NaN`);
      if (a <= 0.45 && !(hz[2] >= hz[0])) bad.push(`haze ${a.toFixed(2)}: target ${hz.map(v => v.toFixed(2))} is not blue-led`);
      if (hz[1] < Math.min(hz[0], hz[2]) * 0.98) bad.push(`haze ${a.toFixed(2)}: green under red and blue (lavender)`);
      // and the sky after the world's own pass
      const s = base.zenith.clone(); const f = base.fog.clone().lerp(new THREE.Color(hz[0], hz[1], hz[2]), a * 0.6); s.lerp(f, a * 0.45);
      if (a <= 0.3 && !(s.b >= s.r)) bad.push(`zenith after haze ${a.toFixed(2)} not blue-led`);
    }
    expect(bad).toEqual([]);
  });

  it('every weather kind keeps day and golden-hour fog / horizon as one family (no wildly clashing hues): fog stays within the horizon luminance band', () => {
    const bad: string[] = [];
    for (const kind of WEATHER_KINDS) for (const h of [8.5, 12, 16, 18.3]) {
      const { sky, wn } = skyAt(h, kind);
      if (wn > 0.2) continue;
      const hl = (lum(sky.horizonSun) + lum(sky.horizonAnti)) / 2, fl = lum(sky.fog);
      if (fl > hl * 3 + 0.2 || fl < hl / 4 - 0.05) bad.push(`${kind}@${h} fog ${fl.toFixed(2)} vs horizon ${hl.toFixed(2)}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('light rig: every hour', () => {
  const light = (h: number) => {
    const ph = phaseWeights(h);
    const sun = (RIG.day.sun * ph.day + RIG.golden.sun * ph.golden) / Math.max(ph.day + ph.golden, 1e-4) * (1 - Math.min(1, ph.night * 2));
    const night = RIG.night.sun * Math.max(0, ph.night * 2 - 1);
    const amb = RIG.day.hemi * ph.day + RIG.golden.hemi * ph.golden + RIG.night.hemi * ph.night;
    const fill = RIG.day.fill * ph.day + RIG.golden.fill * ph.golden + RIG.night.fill * ph.night;
    return { sun: sun + night, amb, fill, total: sun + night + amb + fill, ph };
  };
  it('finite, continuous (under 1 unit between 6-minute steps: one second of the 2-minute day) and never zero: night keeps a floor of moon and sky light', () => {
    let prev = light(23.9).total;
    for (let h = 0; h < 24; h += 0.1) {
      const L = light(h);
      expect(Number.isFinite(L.total)).toBe(true);
      expect(L.total, `hour ${h}`).toBeGreaterThan(0.25);
      expect(Math.abs(L.total - prev), `jump at ${h.toFixed(1)}`).toBeLessThan(1.0);
      prev = L.total;
    }
  });
  it('day is clearly brighter than night and not absurdly hot (the rig stays inside an exposure the tone mapper holds)', () => {
    const noon = light(12).total, night = light(1).total;
    expect(night).toBeLessThan(noon / 3);
    expect(noon).toBeGreaterThan(2);
    expect(noon).toBeLessThan(14);
  });
  it('phase weights always sum to 1', () => { for (const h of HOURS) { const p = phaseWeights(h); expect(p.day + p.golden + p.night).toBeCloseTo(1, 5); } });
});

describe('season targets: every climate x every day of the year', () => {
  it('every parameter is finite and 0 to 1', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(CLIMATES)) for (let d = 1; d <= 365; d += 3) {
      const t = seasonTargets(c, d);
      for (const k of SEASON_KEYS) if (!(Number.isFinite(t[k]) && t[k] >= -1e-6 && t[k] <= 1 + 1e-6)) bad.push(`${id} d${d} ${k}=${t[k]}`);
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });
  it('contradictions stay out: no full snow cover with full green foliage, no bloom in deep winter', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(CLIMATES)) for (let d = 1; d <= 365; d += 2) {
      const t = seasonTargets(c, d);
      if (t.snow > 0.6 && t.fresh > 0.5) bad.push(`${id} d${d} snow ${t.snow.toFixed(2)} with fresh leaves ${t.fresh.toFixed(2)}`);
      if (t.bloom > 0.3 && t.snow > 0.3) bad.push(`${id} d${d} bloom under snow`);
      if (t.dry > 0.5 && t.snow > 0.2) bad.push(`${id} d${d} dry grass under snow`);
    }
    expect(bad.slice(0, 8)).toEqual([]);
  });
});
