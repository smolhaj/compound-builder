import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILD, P, settleOnGround, type PropKind } from './propGeometry';

const slope = (x: number, z: number): number => 0.25 * x + 0.1 * z;   // a 25% grade, steeper than any yard is graded to
const opts = { season: 'summer' as const, variant: 0, rnd: () => 0.5, count: 3 };

function build(kind: PropKind, ground: ((x: number, z: number) => number) | null, y: number): Float32Array[] {
  const p = new P();
  p.begin(10, y, 4, 0.6, 1, ground);
  BUILD[kind](p, opts);
  return Object.values(p.out).flat().map(g => g.attributes.position.array as Float32Array);
}

/** How far the prop's feet (vertices on its level base) stand off the slope: the worst of them. */
function worstFoot(kind: PropKind, settled: boolean): number {
  const y = slope(10, 4), level = build(kind, null, y), real = build(kind, settled ? slope : null, y);
  let worst = 0;
  level.forEach((arr, k) => {
    for (let i = 0; i < arr.length; i += 3) if (arr[i + 1] - y < 0.004) worst = Math.max(worst, Math.abs(real[k][i + 1] - slope(real[k][i], real[k][i + 2])));
  });
  return worst;
}

describe('props follow the ground under their feet', () => {
  for (const kind of ['bench', 'lumber', 'swingset', 'sawhorses', 'haybales'] as PropKind[]) {
    it(`${kind}: its feet meet a 25% slope`, () => {
      expect(worstFoot(kind, true)).toBeLessThan(0.02);
      expect(worstFoot(kind, false)).toBeGreaterThan(0.02);   // (level, they float or sink: the defect this fixes)
    });
  }
  it('a part high on the prop keeps its shape', () => {
    const g = new THREE.BoxGeometry(1, 1, 1).translate(0, 5, 0);
    const before = g.attributes.position.getY(0);
    settleOnGround(g, 0, () => 0.1);
    expect(g.attributes.position.getY(0)).toBeCloseTo(before, 6);
  });
});
