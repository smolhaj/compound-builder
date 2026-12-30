import { describe, expect, it } from 'vitest';
import { cliffFaces, cliffLength, standingFaces, type HeightFn } from './cliffFaces';
import { buildCliffGeometry } from './CliffWalls';
import { lotField, type LotKind } from '../../sim/lots';

const sst = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** A wall across the north: rock to z < 20, the valley floor south of it, 4 u of fall over 1.6 u. */
const wall: HeightFn = (_x, z) => 4 * (1 - sst(20, 21.6, z));
const R = { x0: 0, z0: 0, x1: 40, z1: 40 };

describe('cliffFaces', () => {
  it('finds the foot of a wall across the lot, uphill of it, with the top above', () => {
    const f = cliffFaces(wall, wall, R);
    expect(f.length).toBeGreaterThan(40);
    expect(cliffLength(f)).toBeGreaterThan(36);
    for (const s of f) {
      expect(s.nz).toBeGreaterThan(0.9);   // faces south, out of the rock
      expect(s.az).toBeGreaterThan(20); expect(s.az).toBeLessThan(21.6);
      expect(s.yta - s.ya).toBeGreaterThan(1.5);
    }
  });
  it('finds nothing on gentle ground and is deterministic', () => {
    expect(cliffFaces((x, z) => 0.2 * Math.sin(x / 4) + 0.1 * z, (_x, z) => 0.1 * z, R)).toEqual([]);
    expect(cliffFaces(wall, wall, R)).toEqual(cliffFaces(wall, wall, R));
  });
  it('builds triangles whose fronts face out of the rock', () => {
    const f = cliffFaces(wall, wall, R), b = buildCliffGeometry(f, 0x8a8478, 'medium')!;
    expect(b.tris).toBeGreaterThan(300);
    const p = b.geometry.getAttribute('position'), ix = b.geometry.getIndex()!;
    let face = 0, wrong = 0, flat = 0;
    for (let i = 0; i < ix.count; i += 3) {
      const a = [0, 1, 2].map(k => ix.getX(i + k)), v = a.map(j => [p.getX(j), p.getY(j), p.getZ(j)]);
      const u = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]], w = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (Math.abs(n[1]) > Math.hypot(n[0], n[2])) { flat++; continue; }
      face++; if (n[2] <= 0) wrong++;
    }
    expect(face).toBeGreaterThan(200);
    expect(wrong).toBe(0);
    expect(flat, 'no cap').toBe(0);
  });
});

describe('standingFaces', () => {
  it('drops a short line on its own, and keeps a long face, also one with a small gap in it', () => {
    const f = cliffFaces(wall, wall, R), short = f.filter(s => s.ax < 4 && s.bx < 4), far = f.filter(s => s.ax > 10 && s.bx > 10);
    expect(short.length).toBeGreaterThan(3);
    expect(standingFaces(f)).toEqual(f);
    expect(standingFaces([...short, ...far])).toEqual(far);
    expect(standingFaces(short)).toEqual([]);
    const gapped = f.filter(s => s.ax < 5 || s.ax > 5.5);
    expect(gapped.length).toBeLessThan(f.length);
    expect(standingFaces(gapped)).toEqual(gapped);
  });
});

describe('cliffFaces on the lots', () => {
  const rect = { x0: 0, z0: 0, x1: 67, z1: 67 };
  const want: Array<[LotKind, boolean]> = [['plateau', true], ['mesa', true], ['canyon_mouth', false], ['bench', false], ['lake_cove', false]];
  for (const [kind, faces] of want) {
    it(`${kind} ${faces ? 'has' : 'has no'} a rock face`, () => {
      const f = lotField({ kind, seed: 3, relief: 8, outlier: false, elevM: 1800, flip: 1, ...(kind === 'bench' ? { creek: true } : {}) }, rect);
      const faces2 = cliffFaces(f.h, f.h, rect, {}, f.rock);
      if (faces) expect(cliffLength(faces2), kind).toBeGreaterThan(15); else expect(cliffLength(faces2), kind).toBeLessThan(15);
    });
  }
});
