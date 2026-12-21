/** Oriented-box checks of the clip audit (clip.ts): a tilted or turned part is tested by its tight box, so close layouts are neither flagged nor passed wrongly. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxFill, fitObb, penetration, type Solid } from './clip';

const posOf = (g: THREE.BufferGeometry) => g.getAttribute('position').array as Float32Array;
const solid = (o: Partial<Solid>): Solid => ({ kind: 'item', owner: 't', item: 1, tag: 't', cx: 0, cz: 0, hx: 0.5, hz: 0.5, rot: 0, y0: 0, y1: 1, solid: true, layer: 'interior', ...o });
/** A box geometry turned like a stair stringer (pitch) and recorded the way piece() records it (bounding box plus tight box). */
function tilted(len: number, ang: number, cx = 0, cy = 0.5, cz = 0): Solid {
  const g = new THREE.BoxGeometry(0.04, 0.04, len).rotateX(ang).translate(cx, cy, cz);
  g.computeBoundingBox();
  const b = g.boundingBox!;
  const ob = fitObb(posOf(g), g.index!.array)!;
  return solid({ cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, hx: (b.max.x - b.min.x) / 2, hz: (b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y, obb: ob });
}

describe('clip oriented boxes', () => {
  it('fits a tilted box tightly and leaves an axis-aligned one alone', () => {
    const t = new THREE.BoxGeometry(0.1, 0.2, 1).rotateX(0.7);
    const ob = fitObb(posOf(t), t.index!.array)!;
    expect(ob).not.toBeNull();
    const h = [...ob.h].sort((a, b) => a - b);
    expect(h[0]).toBeCloseTo(0.05, 4); expect(h[1]).toBeCloseTo(0.1, 4); expect(h[2]).toBeCloseTo(0.5, 4);
    const flat = new THREE.BoxGeometry(1, 1, 1);
    expect(fitObb(posOf(flat), flat.index!.array)).toBeNull();
  });
  it('only boxes get a tight box: a cylinder does not, and a slab with a hole fills its box poorly', () => {
    const c = new THREE.CylinderGeometry(0.3, 0.3, 1, 12).rotateX(0.6);
    expect(fitObb(posOf(c), c.index!.array)).toBeNull();
    const box = new THREE.BoxGeometry(1, 0.1, 1);
    expect(boxFill(posOf(box), box.index!.array, null)).toBeCloseTo(1, 3);
  });
  it('a post beside a diagonal board is not flagged (its bounding box is, its true box is not)', () => {
    const board = tilted(1.2, 0.8);
    const post = solid({ cx: 0, cz: -0.3, hx: 0.04, hz: 0.04, y0: 0, y1: 0.3, item: 2 });
    // the board's bounding box covers the post...
    expect(penetration({ ...board, obb: undefined }, post)).toBeGreaterThan(0.005);
    // ...but the board itself rises above it
    expect(penetration(board, post)).toBeLessThan(0.005);
  });
  it('a post through a diagonal board is still found', () => {
    const board = tilted(1.2, 0.8);
    const post = solid({ cx: 0, cz: 0, hx: 0.04, hz: 0.04, y0: 0, y1: 1, item: 2 });
    expect(penetration(board, post)).toBeGreaterThan(0.02);
  });
  it('plain boxes keep their old depth', () => {
    const a = solid({}), b = solid({ cx: 0.4, item: 2 });
    expect(penetration(a, b)).toBeCloseTo(0.6, 6);
  });
});
