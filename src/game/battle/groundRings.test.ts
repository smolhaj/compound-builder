import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { GroundRings, RING_R, RING_SEG, ringOn, ringWidth, ringY } from './groundRings';

const bank = (x: number, z: number): number => 0.5 * x + 0.1 * Math.sin(z * 9);
const pos = (r: GroundRings) => r.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;

describe('the rings under the people of a fight', () => {
  it('every point lies just over the ground under it, on a bank too', () => {
    const r = new GroundRings(4, bank); r.begin(); r.add(3, -2, 0, 1, 3, 0xff0000, 1, false); r.end();
    const p = pos(r); let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < RING_SEG * 4; i++) { const over = p.getY(i) - bank(p.getX(i), p.getZ(i)); lo = Math.min(lo, over); hi = Math.max(hi, over); }
    expect(lo).toBeGreaterThan(0.002); expect(hi).toBeLessThan(0.02);
  });
  it('stays at the height of the man under or on the edge of a bridge: no point is on the deck when he is on the ground, nor the other way', () => {
    // a deck 1.2 up (24 ft) over ground that falls gently: the far half of a ring by the edge reads the other surface
    const slope = (x: number): number => 0.15 * x, edge = (x: number): number => (x > 1 ? 1.2 : slope(x));
    for (const [x, far] of [[0.9, 1], [0.99, 8], [0.5, 24], [1.01, 1], [1.3, 8], [1.6, 24]] as const) {
      const r = new GroundRings(4, edge); r.begin(); r.add(x, 0, 0, Math.max(1, far / 8), far, 0xff0000, 1, true); r.end();
      const p = pos(r), own = edge(x), reach = RING_R * Math.max(1, far / 8) * 1.4;
      for (let i = 0; i < RING_SEG * 4; i++) expect(Math.abs(p.getY(i) - own), `x ${x}, point ${i}`).toBeLessThan(reach * 0.2 + 0.03);
    }
  });
  it('a break on one side carries the slope of the other through; one on both sides is level; plain ground is followed as it is', () => {
    expect(ringY(1, 1.1, 0.9, 0.2)).toBe(1.1);
    expect(ringY(1, 2.4, 0.9, 0.2)).toBeCloseTo(1.1, 9);
    expect(ringY(1, 2.4, -3, 0.2)).toBe(1);
  });
  it('is level under someone on a wall walk', () => {
    const r = new GroundRings(4, bank); r.begin(); r.add(0, 0, 0.6, 1, 3, 0xff0000, 1, false); r.end();
    const y = Array.from({ length: RING_SEG * 4 }, (_, i) => pos(r).getY(i)); expect(Math.max(...y) - Math.min(...y)).toBeLessThan(1e-6);
  });
  it('is thin: under a tenth of its radius from close by', () => { expect(ringWidth(2)).toBeLessThan(RING_R * 0.1); expect(ringWidth(20)).toBeGreaterThan(ringWidth(5)); });
  it("a raider's ring is broken and a defender's is whole, so color is not the only sign", () => {
    const on = (b: boolean) => Array.from({ length: RING_SEG }, (_, i) => ringOn(b, i)).filter(Boolean).length;
    expect(on(false)).toBe(RING_SEG); expect(on(true)).toBeLessThan(RING_SEG * 0.8); expect(on(true)).toBeGreaterThan(RING_SEG * 0.6);
  });
  it('is out of the scene while there is no fight (the idle draw count does not grow)', () => {
    const r = new GroundRings(4, () => 0); expect(r.mesh.visible).toBe(false);
    r.begin(); r.add(0, 0, 0, 1, 3, 0xff0000, 1, false); r.end(); expect(r.mesh.visible).toBe(true);
    r.clear(); expect(r.mesh.visible).toBe(false);
  });
  it('samples the ground again only for someone who moved', () => {
    let n = 0; const r = new GroundRings(4, () => { n++; return 0; });
    const draw = (x: number) => { r.begin(); r.add(x, 0, 0, 1, 3, 0xff0000, 1, false); r.end(); };
    draw(0); const first = n; draw(0); expect(n).toBe(first); draw(0.1); expect(n).toBe(first * 2);
  });
  it('lies on the ground as it is now: a pad graded between two fights moves the ring of someone back at the same post', () => {
    let h = 0; const r = new GroundRings(4, () => h), draw = () => { r.begin(); r.add(1, 2, 0, 1, 3, 0xff0000, 1, false); r.end(); return pos(r).getY(1); };
    const low = draw(); r.clear(); h = 0.8;
    expect(draw() - low).toBeCloseTo(0.8, 5);
  });
});
