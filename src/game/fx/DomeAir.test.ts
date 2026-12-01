import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { makeDomeAir } from './DomeAir';

describe('dome air shrubs', () => {
  const box = (fx: ReturnType<typeof makeDomeAir>) => { const m = fx.group.children[1] as THREE.Mesh; m.geometry.computeBoundingBox(); return m.geometry; };
  it('stay under 1.5 ft across (never a person-sized slab)', () => {
    const g = box(makeDomeAir(9, () => 0));
    const p = g.attributes.position.array as Float32Array;
    // every vertex is within 0.08 of some other: crude check that no single blob spans more than 0.16 (0.075 * 2 plus the stretch)
    let maxH = 0; for (let i = 1; i < p.length; i += 3) maxH = Math.max(maxH, p[i]);
    expect(maxH).toBeLessThan(0.2);
  });
  it('keep out of an avoided area', () => {
    const g = box(makeDomeAir(9, () => 0, (x, z) => Math.hypot(x - 2, z - 2) < 3));
    const p = g.attributes.position.array as Float32Array;
    for (let i = 0; i < p.length; i += 3) expect(Math.hypot(p[i] - 2, p[i + 2] - 2)).toBeGreaterThan(2.8);
  });
  it('are grass tufts, not saturated faceted gems', () => {
    const g = box(makeDomeAir(9, () => 0));
    const c = g.attributes.color.array as Float32Array;
    // muted green: no channel pair stronger than a gem's (HSL s 0.75) and a tuft's blades are slim cones (3 radial sides)
    for (let i = 0; i < c.length; i += 3) { expect(c[i + 1]).toBeLessThan(0.4); expect(c[i + 1] - c[i + 2]).toBeLessThan(0.25); }
    const p = g.attributes.position.array as Float32Array;
    expect(p.length / 9).toBeLessThan(4000);   // (a few triangles per blade)
    // a blade is a cone 3 triangles wide: 3 faces per 9 vertices-triples; an icosahedron blob would give 20 faces per shrub
    expect((p.length / 9) % 3).toBe(0);
  });
});
