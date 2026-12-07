import { describe, expect, it } from 'vitest';
import { bearingDir, fireFrontLevel, fireFrontPlan, smokePlan } from './FireFront';

describe('FireFront', () => {
  it('lies in the sky glow direction (0 = south, pi = north)', () => {
    const [dx, dz] = bearingDir(Math.PI);
    expect(Math.abs(dx)).toBeLessThan(1e-9); expect(dz).toBeCloseTo(-1);
    const pts = fireFrontPlan(7, Math.PI, 10, 20);
    expect(pts.length).toBeGreaterThan(40);
    const mean = pts.reduce((a, p) => a + p.z, 0) / pts.length;
    expect(mean).toBeLessThan(20 - 40);
    expect(fireFrontPlan(7, Math.PI, 10, 20)).toEqual(pts);
  });
  it('builds through the warning, is full on the hit, then fades', () => {
    expect(fireFrontLevel(-30)).toBe(0);
    expect(fireFrontLevel(-10)).toBeGreaterThan(0.3);
    expect(fireFrontLevel(-1)).toBeGreaterThan(fireFrontLevel(-10));
    expect(fireFrontLevel(0.1)).toBe(1);
    expect(fireFrontLevel(10)).toBeLessThan(1);
    expect(fireFrontLevel(40)).toBe(0);
  });
  it('the smoke column rises from the front, leans downwind and is deterministic', () => {
    const a = smokePlan(7, Math.PI, 10, 20), b = smokePlan(7, Math.PI, 10, 20);
    expect(a).toEqual(b); expect(a.length).toBe(11 * 24);
    const top = a.filter(p => p.shade === 1), foot = a.filter(p => p.shade === 0);
    expect(top.reduce((s, p) => s + p.rise, 0) / top.length).toBeGreaterThan(foot.reduce((s, p) => s + p.rise, 0) / foot.length + 5);
    expect(top.reduce((s, p) => s + p.z, 0) / top.length).toBeLessThan(foot.reduce((s, p) => s + p.z, 0) / foot.length);   // north front: downwind is further north (-z)
  });
});

import { emberAt, emberPlan } from './FireFront';
describe('wildfire embers', () => {
  it('are deterministic and lie along the front bearing', () => {
    const a = emberPlan(7, Math.PI, 0, 0), b = emberPlan(7, Math.PI, 0, 0);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(100);
    expect(a.every(e => e.z < 0)).toBe(true);   // north = -z
  });
  it('climb, blow toward the camp and burn out at both ends of their life', () => {
    const [e] = emberPlan(3, 0, 0, 0, 44, 1);
    const early = emberAt(e, 0, [0, -1]);
    expect(early.y).toBeGreaterThan(0.5);
    for (let t = 0; t < 60; t += 0.7) { const p = emberAt(e, t, [0, -1]); expect(p.glow).toBeGreaterThanOrEqual(-1e-9); expect(p.glow).toBeLessThanOrEqual(1); }
  });
});
