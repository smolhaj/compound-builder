import { describe, expect, it } from 'vitest';
import { yardPadHalf, spurGradeOk, YARD_GAPS, YARD_SITE, yardBesideDrive, yardCorners, yardSpur, spurProfileOk, spurReachesRoad, spurMeetsRoad } from './yardSite';
import { distToPolyline, pointAtArc } from '../perimeter/gateKitLayout';
import type { Pt } from '../../sim/perimeter';

const HALF = 1, W = 0.55;
const straight: Pt[] = [[0, 0], [20, 0]];
const diagonal: Pt[] = [[0, 0], [14, 14]];
const bend: Pt[] = [[0, 0], [8, 0], [11, 1], [13, 4], [14, 8], [14, 16]];

describe('yard beside the drive', () => {
  for (const [name, drive] of [['straight', straight], ['diagonal', diagonal]] as const) for (const side of [1, -1] as const) {
    it(`${name} drive, side ${side}: aligned to the road, gate toward it, a gap of clear ground`, () => {
      const mid = drive[1][0] / 2, y = yardBesideDrive(drive, [mid + 0.2, drive[1][1] / 2 + side * 0.3 * (name === 'straight' ? 1 : 0)], HALF, W, side)!;
      expect(y).toBeTruthy();
      // the gate faces the drive: the way from the gate to the road's center line is the yard's front
      const rp = pointAtArc(drive, y.arc), v: Pt = [rp[0] - y.gate[0], rp[1] - y.gate[1]], vl = Math.hypot(v[0], v[1]);
      expect((v[0] * y.front[0] + v[1] * y.front[1]) / vl).toBeGreaterThan(0.999);
      // the yard's sides run parallel to the heading: its front edge is perpendicular to it
      const th = y.rot * Math.PI / 2, side0: Pt = [Math.cos(th), -Math.sin(th)];
      expect(Math.abs(side0[0] * y.heading[0] + side0[1] * y.heading[1])).toBeGreaterThan(0.999);
      // the gate's distance to the road edge is the gap; no corner reaches the roadway
      const dg = distToPolyline(drive, y.gate) - W / 2;
      expect(dg).toBeGreaterThan(YARD_SITE.gap - 0.02);
      // (a diagonal drive pushes the lot out a little: the box its pad is graded as reaches toward the road)
      expect(dg).toBeLessThan(YARD_SITE.gap + (name === 'diagonal' ? 1.5 : 0.1));
      // the graded pad and its skirt never reach the roadway
      const hp = yardPadHalf(y.rot, HALF) + YARD_SITE.pad;
      for (const p of [[y.x - hp, y.z - hp], [y.x + hp, y.z - hp], [y.x - hp, y.z + hp], [y.x + hp, y.z + hp]] as Pt[]) expect(distToPolyline(drive, p) - W / 2).toBeGreaterThanOrEqual(YARD_SITE.skirt - 1e-6);
      for (const c of yardCorners(y.x, y.z, y.rot, HALF)) expect(distToPolyline(drive, c)).toBeGreaterThan(W / 2 + YARD_SITE.edge - 1e-6);
    });
  }
  it('a bend pushes the lot out so no part of the outline reaches the road', () => {
    for (const at of [[9, 3], [12, 3], [12.5, 6], [16, 6]] as Pt[]) {
      const y = yardBesideDrive(bend, at, HALF, W)!;
      const cs = yardCorners(y.x, y.z, y.rot, HALF);
      for (const c of cs) expect(distToPolyline(bend, c)).toBeGreaterThanOrEqual(W / 2 + YARD_SITE.edge - 1e-6);
    }
  });
  it('the turn is a fractional quarter turn on a diagonal and a whole one on an axis road', () => {
    const d = yardBesideDrive(diagonal, [6, 8], HALF, W)!;
    expect(d.rot % 1).toBeGreaterThan(0.01);
    const s = yardBesideDrive(straight, [8, 3], HALF, W)!;
    expect(Math.abs(s.rot - Math.round(s.rot))).toBeLessThan(1e-3);
  });
  it('a bigger setback keeps everything else true, and the spur reaches the road edge', () => {
    for (const gap of YARD_GAPS) for (const drive of [straight, diagonal]) {
      const y = yardBesideDrive(drive, [drive[1][0] / 2, drive[1][1] / 2 + 2], HALF, W, 1, gap)!;
      const sp = yardSpur(drive, y.x, y.z, y.rot, HALF, W);
      expect(distToPolyline(drive, y.gate) - W / 2).toBeGreaterThanOrEqual(gap - 0.02);
      expect(sp).toBeGreaterThanOrEqual(Math.min(2, gap + 0.03) - 0.03);
    }
  });
  it('a spur grades like a farm drive: level ground is fine, a yard above a road cut is not', () => {
    expect(spurGradeOk(0.3, 0.03)).toBe(true);
    expect(spurGradeOk(0.3, -0.12)).toBe(false);
    expect(spurGradeOk(1.6, 0.25)).toBe(true);
    expect(spurGradeOk(0.3, 1.2)).toBe(false);
  });
  it('the pad under a turned yard is the box around it, and a whole turn is the yard itself', () => {
    expect(yardPadHalf(0, 1)).toBeCloseTo(1, 9);
    expect(yardPadHalf(2, 1)).toBeCloseTo(1, 9);
    expect(yardPadHalf(0.5, 1)).toBeCloseTo(Math.SQRT2, 9);
    for (const c of yardCorners(0, 0, 0.37, 1)) expect(Math.max(Math.abs(c[0]), Math.abs(c[1]))).toBeLessThanOrEqual(yardPadHalf(0.37, 1) + 1e-9);
  });
  it('no drive, no site', () => { expect(yardBesideDrive(undefined, [0, 0], HALF, W)).toBeNull(); });
});

describe('spurProfileOk: the way from the gate to the road is one plain slope', () => {
  const rows = (f: (t: number) => number, n = 5) => Array.from({ length: n }, (_, i) => [f(i / (n - 1)), f(i / (n - 1)), f(i / (n - 1))]);
  it('accepts level ground and an even fall', () => {
    expect(spurProfileOk(5, 5, rows(() => 5))).toBe(true);
    expect(spurProfileOk(5, 4.9, rows(t => 5 - 0.1 * t))).toBe(true);
  });
  it('refuses a bank across the way (a road cut below a bench)', () => {
    expect(spurProfileOk(5, 4.5, rows(t => (t < 0.7 ? 5 : 4.5)))).toBe(false);
  });
  it('refuses a bank beside the spur', () => {
    const h = rows(() => 5); h[3][2] = 5.4;
    expect(spurProfileOk(5, 5, h)).toBe(false);
  });
});

describe('spurReachesRoad: the mesa case (a yard beside the end of a road in a shallow cut)', () => {
  // the drive runs east to west along z = 0 and stops at x = 0; its bed is cut 0.25 below the natural ground (5.5) with 0.5-wide banks
  const road: Pt[] = [[0, 0], [10, 0]], Y = 5.25, N = 5.5;
  const ground = (x: number, z: number): number => {
    const d = Math.abs(z) - W / 2; // distance from the road edge
    const onRoad = x >= -0.001 && d <= 0;
    if (onRoad) return Y;
    if (x >= 0 && d < 0.5) return Y + (N - Y) * (d / 0.5);
    return N;
  };
  it('a yard mid-drive, pad level with the road, is good', () => {
    const flat = () => 5.25;
    expect(spurReachesRoad(road, 5, 1.8, 2, HALF, W, flat, 5.25)).toBeNull();
  });
  it('refuses a yard whose spur ends at the end of the road (beyond it)', () => {
    expect(spurReachesRoad(road, 0.1, 1.8, 2, HALF, W, ground, 5.5)).not.toBeNull();
  });
  it('refuses a spur that stops on the cut shoulder above the road', () => {
    // the pad is on the natural ground (5.5) and the gravel ends on the shoulder, 0.25 above the road bed
    const shelf = (_x: number, z: number): number => (Math.abs(z) < 0.9 ? 5.5 : 5.5) - (Math.abs(z) < W / 2 + 0.02 ? 0.25 : 0);
    expect(spurReachesRoad(road, 5, 1.8, 2, HALF, W, shelf, 5.5)).not.toBeNull();
  });
  it('refuses a bank across the way, and accepts a plain even fall', () => {
    const bank = (_x: number, z: number): number => (z > 0.9 ? 5.5 : 5.0);
    expect(spurReachesRoad(road, 5, 1.8, 2, HALF, W, bank, 5.5)).not.toBeNull();
    const fall = (_x: number, z: number): number => 5.25 + Math.min(0.1, 0.05 * Math.max(0, z - W / 2));
    expect(spurReachesRoad(road, 5, 1.8, 2, HALF, W, fall, fall(5, 1.8 - 0))).toBeNull();
  });
  it('the real mesa yard (drive end, 0.25 cut) is refused', () => {
    expect(spurReachesRoad(road, 1.1, 1.6, 2, HALF, W, ground, 5.45)).not.toBeNull();
  });
});

describe('spurMeetsRoad (gfx116): no gravel stub that ends in the meadow', () => {
  it('a yard sited beside the drive lays its spur to the road', () => {
    const y = yardBesideDrive(straight, [10, 0.3], HALF, W, 1)!;
    expect(spurMeetsRoad(straight, y.x, y.z, y.rot, HALF, W)).toBe(true);
  });
  it('a yard far from the drive, or turned away from it, does not', () => {
    expect(spurMeetsRoad(straight, 10, 9, 0, HALF, W)).toBe(false);      // 9 units off, gate toward +z (away from a drive at z = 0)
    expect(spurMeetsRoad(straight, 10, -9, 0, HALF, W)).toBe(false);     // 9 units off, gate toward +z (toward it, but the clamped 2 u spur ends short)
  });
});
