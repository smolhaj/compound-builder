/** Oriented-box checks of the clip audit (clip.ts): a tilted or turned part is tested by its tight box, so close layouts are neither flagged nor passed wrongly. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { boxFill, exactPenetration, fitObb, fitRound, penetration, roundOf, type Solid } from './clip';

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
    // an open half dome standing away from the origin is no box, wherever it stands
    for (const x of [0, 5]) { const dome = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, 3, x); expect(boxFill(posOf(dome), dome.index!.array, null)).toBeLessThan(0.7); }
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

describe('round parts as cylinders (the audit records them)', () => {
  const fit = (g: THREE.BufferGeometry) => fitRound(posOf(g), g.index?.array ?? null, g as unknown as { type: string });
  /** A geometry recorded as the audit records a raw round part. */
  const round = (g: THREE.BufferGeometry, o: Partial<Solid> = {}): Solid => {
    g.computeBoundingBox(); const b = g.boundingBox!, f = fit(g)!;
    const s = solid({ cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, hx: (b.max.x - b.min.x) / 2, hz: (b.max.z - b.min.z) / 2, y0: b.min.y, y1: b.max.y, gap: true, ...o });
    return { ...s, round: roundOf(f.cyl, s) };
  };
  it('fits an upright, a leaning and a lying drum, a ball, a cone, a ring and a bent tube; not a box or a wedge', () => {
    for (const g of [new THREE.CylinderGeometry(0.1, 0.1, 1, 12), new THREE.CylinderGeometry(0.1, 0.1, 1, 12).rotateX(0.6).rotateY(0.4), new THREE.CylinderGeometry(0.1, 0.1, 1, 12, 1, true).rotateZ(1.1)]) {
      const f = fit(g.translate(2, 1, -3))!; expect(f.cyl).toHaveLength(1);
      expect(f.cyl[0].h).toBeCloseTo(0.5, 3); expect(f.cyl[0].r).toBeGreaterThan(0.095); expect(f.cyl[0].r).toBeLessThanOrEqual(0.1); expect(f.cyl[0].c[0]).toBeCloseTo(2, 3);
    }
    expect(fit(new THREE.CylinderGeometry(0.1, 0.1, 1, 12))!.hollow).toBe(false); expect(fit(new THREE.CylinderGeometry(0.1, 0.1, 1, 12, 1, true))!.hollow).toBe(true);
    expect(fit(new THREE.SphereGeometry(0.2, 12, 8))!.cyl.length).toBeGreaterThan(4); expect(fit(new THREE.ConeGeometry(0.2, 0.4, 8))!.cyl.length).toBe(4);
    expect(fit(new THREE.TorusGeometry(0.2, 0.02, 6, 10))!.cyl).toHaveLength(10);
    const bend = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0, 0, 0], [0, 1, 0], [1, 1, 0]].map(p => new THREE.Vector3(...p))), 6, 0.05, 5);
    expect(fit(bend)!.cyl).toHaveLength(6); expect(fit(new THREE.BoxGeometry(1, 0.2, 0.3))).toBeNull(); expect(fit(new THREE.BoxGeometry(1, 1, 1).rotateX(0.5))).toBeNull();
  });
  it('a box in the empty corner of a drum is clear, one in its side is found with its true depth', () => {
    const drum = round(new THREE.CylinderGeometry(0.3, 0.3, 1, 32).translate(0, 0.5, 0)), at = (d: number) => solid({ item: 2, cx: d, cz: d, hx: 0.05, hz: 0.05, y0: 0.2, y1: 0.6 });
    expect(exactPenetration(drum, at(0.27))).toBe(0);
    const p = solid({ item: 2, cx: 0.33, hx: 0.05, hz: 0.05, y0: 0.2, y1: 0.6 }); expect(penetration(drum, p)).toBeCloseTo(0.02, 2);
  });
  it('a drum under a sloped slab: clear below it, found when its rim is in it', () => {
    const slab = (y: number) => { const g = new THREE.BoxGeometry(2, 0.02, 2).rotateZ(0.6).translate(0, y, 0); g.computeBoundingBox(); const b = g.boundingBox!; return solid({ kind: 'roof', item: -4, gap: true, hx: b.max.x, hz: b.max.z, y0: b.min.y, y1: b.max.y, obb: fitObb(posOf(g), g.index!.array)! }); };
    const drum = round(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 24).translate(0, 0.2, 0));
    expect(penetration(drum, slab(0.6))).toBe(0); expect(penetration(drum, slab(0.43))).toBeGreaterThan(0.015);
  });
  it('two crossing pipes touch only where they cross', () => {
    const a = round(new THREE.CylinderGeometry(0.02, 0.02, 1, 12)), b = round(new THREE.CylinderGeometry(0.02, 0.02, 1, 12).rotateX(Math.PI / 2).translate(0.03, 0, 0), { item: 2 }), c = round(new THREE.CylinderGeometry(0.02, 0.02, 1, 12).rotateX(Math.PI / 2).translate(0.05, 0, 0), { item: 3 });
    expect(penetration(a, b)).toBeCloseTo(0.01, 2); expect(penetration(a, c)).toBe(0);
  });
});
