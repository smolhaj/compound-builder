import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { speciesGeos } from './FarTreeRenderer';

/** The regional far trees (two LODs per species) must stand on the ground: a crown with no bole hung over far slopes like a floating pancake. */
describe('far tree shells', () => {
  const geos = speciesGeos();
  const species = Object.keys(geos) as Array<keyof typeof geos>;
  const lowest = (g: THREE.BufferGeometry): number => { const p = g.getAttribute('position'); let m = Infinity; for (let i = 0; i < p.count; i++) m = Math.min(m, p.getY(i)); return m; };
  const tall = (g: THREE.BufferGeometry): number => { g.computeBoundingBox(); return g.boundingBox!.max.y; };
  it.each(species)('%s: both LODs reach the ground', (sp) => {
    for (const g of geos[sp]) expect(lowest(g)).toBeLessThan(0.16);
  });
  it('broadleaf and pine crowns are deeper than they are flat (no disc)', () => {
    for (const sp of ['broad', 'pine'] as const) {
      const g = geos[sp][1]; g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(tall(g)).toBeGreaterThan(0.9 * Math.max(b.max.x - b.min.x, 0.5) * 0.9);
    }
  });
});
