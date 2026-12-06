import { describe, expect, it } from 'vitest';
import { fogZenithPull, hazeTarget, overcastGrayAmount, zenithShare } from './skyHaze';

const FOG: [number, number, number] = [0.29, 0.43, 0.67];

describe('hazeTarget', () => {
  it('a thin haze keeps the sky blue (blue still well above red), not a lavender gray', () => {
    const t = hazeTarget(FOG, 0.24);
    expect(t[2] / t[0]).toBeGreaterThan(2);
    expect(t[1]).toBeGreaterThan(t[0]);
  });
  it('a heavy fog is a near-neutral gray-white', () => {
    const t = hazeTarget(FOG, 1);
    expect(t[2] / t[0]).toBeLessThan(1.1);
    expect(t[0]).toBeGreaterThan(FOG[2]);
  });
  it('goes from tinted to neutral steadily', () => {
    let prev = Infinity;
    for (const a of [0.1, 0.3, 0.5, 0.7, 0.9]) { const t = hazeTarget(FOG, a); const r = t[2] / t[0]; expect(r).toBeLessThanOrEqual(prev + 1e-9); prev = r; }
  });
});

describe('the zenith keeps its blue under a light veil', () => {
  it('a tint under a quarter strength never reaches the zenith, a full one does', () => {
    expect(zenithShare(0)).toBe(0);
    expect(zenithShare(0.25)).toBe(0);
    expect(zenithShare(0.27)).toBeLessThan(0.01);
    expect(zenithShare(1)).toBe(1);
  });
  it('a few percent of cloud cover is not an overcast sky, a real deck goes as gray as before', () => {
    expect(overcastGrayAmount(0.1)).toBe(0);
    expect(overcastGrayAmount(0.15)).toBeLessThan(0.02);
    expect(overcastGrayAmount(0.82)).toBeCloseTo(0.85);
    let prev = -1;
    for (let o = 0; o <= 1; o += 0.05) { const v = overcastGrayAmount(o); expect(v).toBeGreaterThanOrEqual(prev); prev = v; }
  });
  it('a thin haze leaves the zenith alone, a thick fog covers it like before', () => {
    expect(fogZenithPull(0.1)).toBe(0);
    expect(fogZenithPull(0.24)).toBeLessThan(0.02);
    expect(fogZenithPull(1)).toBeCloseTo(0.45);
  });
});
