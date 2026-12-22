import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { portal, portalMound } from './DomeLinks';

describe('tunnel portal', () => {
  it('stands on the terrain on a slope: nothing hangs below the lowest ground or rises above a person-high headwall', () => {
    const ground = (x: number, z: number) => 0.2 * x - 0.1 * z;
    const out: THREE.BufferGeometry[] = [];
    portal(out, 1, 2, 0.7, 0.34, ground);
    expect(out.length).toBe(8);
    const lo = Math.min(...[0, 0.34, 0.7, 1.0, 1.3].flatMap(d => [-0.5, -0.17, 0, 0.17, 0.5].map(a => ground(1 + Math.sin(0.7) * d + Math.cos(0.7) * a, 2 + Math.cos(0.7) * d - Math.sin(0.7) * a))));
    for (const g of out) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.min.y).toBeGreaterThanOrEqual(lo - 0.02); expect(b.max.y).toBeLessThan(lo + 0.45); }
  });
});

describe('tunnel portal mound', () => {
  it('is long and high enough to read from the air, and low enough to stay a mound', () => {
    const m = portalMound(0.34);
    expect(m.mLen * 2).toBeGreaterThanOrEqual(1.0);       // about 25 ft of earth over the run
    expect(m.mH).toBeGreaterThan(0.15);                   // 3 ft at the crown at least
    expect(m.mH).toBeLessThan(0.28);                      // and well under a house wall
    expect(m.headW).toBeGreaterThan(0.34);                // the headwall frames the cutting
    expect(m.openW).toBeLessThan(m.headW);
    expect(m.openH).toBeLessThan(m.headH);
  });
  it('the mound starts beyond the headwall, and the headwall is added to the geometry', () => {
    const out: THREE.BufferGeometry[] = [];
    portal(out, 0, 0, 0, 0.34, () => 0);
    expect(out.length).toBe(8);
    const m = portalMound(0.34);
    expect(m.mx - m.mLen).toBeGreaterThan(0.34);
  });
});
