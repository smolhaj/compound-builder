import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { treadColor } from './RetainWalls';

/** A seeded stream (mulberry32) so the sample is the same every run. */
const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

describe("retaining-wall stair treads and coping", () => {
  const r = rng(107), hsl = { h: 0, s: 0, l: 0 };
  const sample = Array.from({ length: 400 }, () => treadColor(r).getHSL(hsl) && { ...hsl });
  it('are never the old flat pale gray (hsl .09 .05 .27 on every step)', () => {
    expect(Math.max(...sample.map(c => c.l))).toBeLessThan(0.27);
    expect(sample.filter(c => Math.abs(c.l - 0.27) < 0.01 && c.s < 0.06).length).toBe(0);
  });
  it('vary from step to step (a laid stone mix: spread in value, in hue and in saturation)', () => {
    const spread = (k: 'h' | 's' | 'l') => Math.max(...sample.map(c => c[k])) - Math.min(...sample.map(c => c[k]));
    expect(spread('l')).toBeGreaterThan(0.1);
    expect(spread('h')).toBeGreaterThan(0.12);
    expect(spread('s')).toBeGreaterThan(0.1);
  });
  it('stay stone: dark enough to sit with the wall face at night, light enough to read against the ground by day', () => {
    for (const c of sample) { expect(c.l).toBeGreaterThan(0.09); expect(c.l).toBeLessThan(0.27); }
    const mean = sample.reduce((a, c) => a + c.l, 0) / sample.length;
    expect(mean).toBeGreaterThan(0.13); expect(mean).toBeLessThan(0.21);
    expect(new THREE.Color()).toBeTruthy();
  });
});
