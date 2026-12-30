import { describe, expect, it } from 'vitest';
import { POOL_MAX, poolRadius, spatter, stain, stainRim, STAIN_GLSL, woundPatch, woundSpot } from './bloodFx';

describe('blood', () => {
  it('a pool spreads and then stops, and never passes its limit', () => {
    expect(poolRadius(0, 0.12)).toBe(0);
    expect(poolRadius(2, 0.12)).toBeGreaterThan(poolRadius(1, 0.12));
    expect(poolRadius(60, 0.12)).toBeLessThanOrEqual(0.12);
    expect(poolRadius(60, 0.12) - poolRadius(20, 0.12)).toBeLessThan(0.001);
  });
  it('spatter lands behind the hit, small, deterministic', () => {
    const a = spatter(3, 1, 1, { x: 0, z: 1 }, true), b = spatter(3, 1, 1, { x: 0, z: 1 }, true);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(4);
    for (const p of a) { expect(p.z).toBeGreaterThan(1); expect(p.r).toBeLessThan(0.05); expect(Math.hypot(p.x - 1, p.z - 1)).toBeLessThan(0.45); }
  });
  it('graphic stains deeper than restrained, and a worse wound stains more', () => {
    expect(stain(0.5, true)).toBeGreaterThan(stain(0.5, false));
    expect(stain(1, true)).toBeGreaterThan(stain(0.3, true));
  });
  it('wound patches sit where the wound is', () => {
    expect(woundSpot('head', false).h).toBeGreaterThan(woundSpot('torso', false).h);
    expect(woundSpot('torso', false).h).toBeGreaterThan(woundSpot('leg', false).h);
    expect(woundSpot('torso', true).h).toBeLessThan(woundSpot('torso', false).h);
  });
  it('a wound on somebody who is up is on the front of him: smaller than his chest, turned with him, and not drawn when he shows his back', () => {
    for (const rot of [0, 1.2, -2.5]) {
      const fx = Math.sin(rot), fz = Math.cos(rot), front = woundPatch(rot, fx * 3, fz * 3, 100, 1)!;
      expect(front.yaw).toBe(rot); expect(front.r).toBeLessThan(0.014); expect(front.out).toBeLessThan(0.03);
      expect(woundPatch(rot, -fx * 3, -fz * 3, 100, 1)).toBeNull();
      expect(woundPatch(rot, fz * 3, -fx * 3, 100, 1)).toBeNull();
    }
  });
  it('a pool is two to three feet across at the most, takes seconds to spread, and has a rim of its own shape', () => {
    // (1 unit is 20 ft; a pool is drawn 1.25 times as long as it is wide)
    for (const max of Object.values(POOL_MAX)) {
      expect(poolRadius(2, max) / max).toBeLessThan(0.45); expect(poolRadius(12, max) / max).toBeGreaterThan(0.9);
      for (let s = 1; s < 7; s += 0.7) {
        const rim = Array.from({ length: 64 }, (_, i) => stainRim(i / 64 * Math.PI * 2, s)), feet = 2 * max * 20 * rim.reduce((a, r) => a + r, 0) / 64;
        expect(feet).toBeGreaterThan(1.8); expect(feet * 1.25).toBeLessThan(3);
        expect(Math.max(...rim)).toBeLessThanOrEqual(1); expect(Math.max(...rim) - Math.min(...rim)).toBeGreaterThan(0.15);
      }
    }
    for (const k of ['0.8 + 0.1', '0.06', '0.04']) expect(STAIN_GLSL).toContain(k);   // (the shader's copy of stainRim)
  });
});
