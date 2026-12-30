import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { Vector3 } from 'three';
import { buildDeciduousTree, buildDesertTree, CARD_STEM, makeBole } from './treeGeometry';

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

describe('the foot of a hardwood', () => {
  it('sweeps into the bole with no rim: one skin, never wider higher up, one normal at every point of it', () => {
    const g = makeBole(0.32, 0.185, 0.1, [[new Vector3(0, 0.45, 0), 0.082], [new Vector3(0, 1.5, 0), 0.014]], 5, 12, 1, () => 1);
    const p = g.attributes['position']!, n = g.attributes['normal']!, at = new Map<string, number[]>(), wide = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i).toFixed(4), k = [p.getX(i).toFixed(4), y, p.getZ(i).toFixed(4)].join(), v = [n.getX(i), n.getY(i), n.getZ(i)], was = at.get(k);
      if (was) for (let c = 0; c < 3; c++) expect(v[c]).toBeCloseTo(was[c], 4); else at.set(k, v);
      wide.set(y, Math.max(wide.get(y) ?? 0, Math.hypot(p.getX(i), p.getZ(i))));
    }
    const rows = [...wide].map(([y, r]) => [Number(y), r]).sort((a, b) => a[0] - b[0]);
    expect(rows).toHaveLength(5);
    for (let i = 1; i < rows.length; i++) expect(rows[i][1]).toBeLessThan(rows[i - 1][1]);
  });
});
