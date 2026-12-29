import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { buildDeciduousTree, buildDesertTree, CARD_STEM } from './treeGeometry';

const verts = (g: BufferGeometry): number => g.attributes['position']!.count;

describe('forest broadleaf skeleton (leafless winter trees must not be bare poles)', () => {
  it('adds scaffold limbs at the near and mid levels at low detail, not the far one', () => {
    for (const variant of [0, 1] as const) {
      for (const lod of [0, 1] as const) {
        expect(verts(buildDeciduousTree(variant, 'low', 41, lod, true))).toBeGreaterThan(verts(buildDeciduousTree(variant, 'low', 41, lod)));
      }
      expect(verts(buildDeciduousTree(variant, 'low', 41, 2, true))).toBe(verts(buildDeciduousTree(variant, 'low', 41, 2)));
    }
  });
  it('stays cheap: well under 1,000 extra vertices per tree', () => {
    const extra = verts(buildDeciduousTree(0, 'low', 41, 0, true)) - verts(buildDeciduousTree(0, 'low', 41, 0));
    expect(extra).toBeLessThan(1000);
  });
  it('leaves the default (garden trees) unchanged', () => {
    expect(verts(buildDeciduousTree(0, 'low', 41, 1))).toBe(verts(buildDeciduousTree(0, 'low', 41, 1, false)));
  });
});

describe('a green stem is not a leaf', () => {
  it('palo verde stems carry the stem mark, so no season drops, turns or shrinks them', () => {
    for (const lod of [0, 1, 2] as const) {
      const g = buildDesertTree('paloverde', 'low', 23, lod), card = g.attributes['aCard']!, pos = g.attributes['position']!;
      let stems = 0, low = 0;
      for (let i = 0; i < card.count; i++) {
        if (card.getX(i) === CARD_STEM) stems++;
        if (pos.getY(i) < 0.1) { low++; expect(card.getX(i)).toBe(CARD_STEM); }   // (what stands on the ground is stem)
      }
      expect(stems).toBeGreaterThan(0);
      expect(low).toBeGreaterThan(0);
    }
  });
});
