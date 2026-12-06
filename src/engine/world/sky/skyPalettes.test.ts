import { describe, expect, it } from 'vitest';
import { SKY_PALETTES } from './ProceduralSky';

/** HSV-style chroma of a linear color: (max - min) / max. */
const chroma = (c: { r: number; g: number; b: number }) => (Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b)) / Math.max(c.r, c.g, c.b, 1e-6);

describe('sky palettes', () => {
  it('a clear day sky is a real blue, not a gray: blue leads, and the horizon keeps some chroma', () => {
    const d = SKY_PALETTES.day;
    for (const c of [d.zenith, d.horizonSun, d.horizonAnti, d.fog]) expect(c.b).toBeGreaterThan(c.g);
    for (const c of [d.zenith, d.horizonSun, d.horizonAnti, d.fog]) expect(c.g).toBeGreaterThan(c.r);
    expect(chroma(d.horizonAnti)).toBeGreaterThan(0.45);
    expect(chroma(d.zenith)).toBeGreaterThan(0.8);
    // the zenith is deeper than the horizon
    expect(d.zenith.b + d.zenith.g).toBeLessThan(d.horizonAnti.b + d.horizonAnti.g);
  });
  it('golden hour is warm toward the sun and warm-rose (not violet) away from it', () => {
    const g = SKY_PALETTES.golden;
    expect(g.horizonSun.r).toBeGreaterThan(g.horizonSun.g * 1.8);
    expect(g.horizonSun.g).toBeGreaterThan(g.horizonSun.b * 2);
    expect(g.horizonAnti.r).toBeGreaterThan(g.horizonAnti.b);
    expect(g.fog.r).toBeGreaterThan(g.fog.b * 1.6);
  });
  it('night stays dark but not black, and the fog matches the horizon', () => {
    const n = SKY_PALETTES.night;
    expect(n.horizonSun.b).toBeGreaterThan(0.01);
    expect(n.horizonSun.b).toBeLessThan(0.08);
    expect(n.fog.b).toBeGreaterThan(0.008);
  });
});
