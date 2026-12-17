import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { portal } from './DomeLinks';

describe('tunnel portal', () => {
  it('stands on the terrain on a slope: nothing hangs below the lowest ground or rises above a person-high headwall', () => {
    const ground = (x: number, z: number) => 0.2 * x - 0.1 * z;
    const out: THREE.BufferGeometry[] = [];
    portal(out, 1, 2, 0.7, 0.34, ground);
    expect(out.length).toBe(5);
    const lo = Math.min(...[0, 0.34].flatMap(d => [-0.17, 0, 0.17].map(a => ground(1 + Math.sin(0.7) * d + Math.cos(0.7) * a, 2 + Math.cos(0.7) * d - Math.sin(0.7) * a))));
    for (const g of out) { g.computeBoundingBox(); const b = g.boundingBox!; expect(b.min.y).toBeGreaterThanOrEqual(lo - 0.02); expect(b.max.y).toBeLessThan(lo + 0.25); }
  });
});
