import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildConiferTree, CARD_BOUGH } from './treeGeometry';

/**
 * r21: close-up conifer boughs are their own card kind (a soft needle-tuft
 * spray with snow along the twig), not the palm-frond cut-out whose 30 even
 * leaflets per card read as white comb stripes on snowy pines.
 */
describe('conifer bough cards', () => {
  const kinds = (lod: 0 | 1 | 2): number[] => {
    const a = buildConiferTree('high', 5, lod).getAttribute('aCard') as THREE.BufferAttribute;
    const out: number[] = [];
    for (let i = 0; i < a.count; i++) out.push(a.getZ(i));
    return out;
  };

  it('near conifers use bough cards, never the frond kind', () => {
    const k = kinds(0);
    const boughs = k.filter(z => z >= CARD_BOUGH && z < CARD_BOUGH + 1);
    expect(boughs.length).toBeGreaterThan(100);
    expect(k.some(z => z >= 3 && z < 4)).toBe(false);
  });

  it('each bough gets its own random seed (no identical repeating sprigs)', () => {
    const seeds = new Set(kinds(0).filter(z => z >= CARD_BOUGH && z < CARD_BOUGH + 1).map(z => z.toFixed(4)));
    expect(seeds.size).toBeGreaterThan(20);
  });

  it('far conifers stay solid (no cut-out cards)', () => {
    expect(kinds(2).every(z => Math.abs(z) < 0.25)).toBe(true);
  });
});

/** canopy59: the baked per-tier occlusion (aAO) on the conifer foliage: dark at the hub, open at rims, none on bark or other parts. */
describe('conifer baked tier occlusion', () => {
  it('near and mid LODs carry aAO in [0.02, 1] on foliage and 0 on bark and sprigs', () => {
    for (const lod of [0, 1, 2] as const) {
      const g = buildConiferTree('high', 5, lod);
      const ao = g.getAttribute('aAO') as THREE.BufferAttribute;
      const leaf = g.getAttribute('aLeaf') as THREE.BufferAttribute;
      const card = g.getAttribute('aCard') as THREE.BufferAttribute;
      expect(ao.count).toBe(leaf.count);
      let baked = 0, hi = 0, lo = 0;
      for (let i = 0; i < ao.count; i++) {
        const v = ao.getX(i);
        if (leaf.getX(i) < 0.5) { expect(v).toBe(0); continue; }
        if (card.getZ(i) >= CARD_BOUGH) { expect(v).toBe(0); continue; }
        expect(v).toBeGreaterThanOrEqual(0.02);
        expect(v).toBeLessThanOrEqual(1);
        baked++; if (v > 0.9) hi++; if (v < 0.2) lo++;
      }
      expect(baked).toBeGreaterThan(50);
      expect(hi).toBeGreaterThan(0);   // hubs
      expect(lo).toBeGreaterThan(0);   // rims
    }
  });
});
