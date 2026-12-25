/** The quick rock-bore search and the quick grade limiter against the plain ones they replaced (kept here word for word), on real lots. */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { limitGrade } from './countyBed';
import { makeLotSite, REGION_LOTS } from './lotListing';
import type { LotKind } from './lots';
import { mulberry32 } from './rng';
import type { RegionId } from './regions';
import type { Rect } from './land';
import type { Pt } from './perimeter';
import { newGame } from './state';
import { BORE, boreProblem, boreProblemOf, boreStats, findBore, portalSquareness, PORTAL_MIN_COS, type BoreStats } from './terrain';
import { boreOf, campOf, groundOf, terrainOf } from './terrainState';

type H = (x: number, z: number) => number;
function plainSearch(h: H, rect: Rect, near: Pt, reach: number, accept: ((a: Pt, b: Pt) => boolean) | undefined, ends: readonly Pt[] | undefined, minCos: number) {
  let best: { a: Pt; b: Pt; stats: BoreStats; score: number } | null = null;
  const step = 2;
  for (let ax = Math.max(rect.x0 + 2, near[0] - reach); ax <= Math.min(rect.x1 - 2, near[0] + reach); ax += step) for (let az = Math.max(rect.z0 + 2, near[1] - reach); az <= Math.min(rect.z1 - 2, near[1] + reach); az += step) {
    const ha = h(ax, az);
    const bs: Pt[] = ends ? [...ends] : [];
    if (!ends) for (let bx = rect.x0 + 2; bx <= rect.x1 - 2; bx += step) for (let bz = rect.z0 + 2; bz <= rect.z1 - 2; bz += step) bs.push([bx, bz]);
    for (const [bx, bz] of bs) {
      const L = Math.hypot(bx - ax, bz - az);
      if (L < BORE.MIN_LEN || L > BORE.MAX_LEN) continue;
      if (Math.abs(h(bx, bz) - ha) / L > BORE.MAX_GRADE) continue;
      const stats = boreStats(h, [ax, az], [bx, bz]);
      if (boreProblemOf(stats)) continue;
      const ang = Math.min(portalSquareness(h, ax, az, bx - ax, bz - az), portalSquareness(h, bx, bz, ax - bx, az - bz));
      if (ang < minCos) continue;
      const score = Math.min(stats.peakCover, 2) * 1.2 - stats.lenU * 0.12 - (stats.openA + stats.openB) * 0.25 - Math.hypot(ax - near[0], az - near[1]) * 0.03 + (ang - 1) * 2;
      if ((!best || score > best.score) && (!accept || accept([ax, az], [bx, bz]))) best = { a: [ax, az], b: [bx, bz], stats, score };
    }
  }
  return best ? { a: best.a, b: best.b, stats: best.stats } : null;
}
const plain = (h: H, rect: Rect, near: Pt, reach = 22, accept?: (a: Pt, b: Pt) => boolean, ends?: readonly Pt[]) => plainSearch(h, rect, near, reach, accept, ends, PORTAL_MIN_COS) ?? plainSearch(h, rect, near, reach, accept, ends, 0);

describe('findBore', () => {
  it('finds the bore the plain search finds, on real lots, with and without the re-check and named ends', { timeout: LONG_TEST_MS * 2 }, () => {
    let found = 0, oblique = 0;
    for (const region of Object.keys(REGION_LOTS) as RegionId[]) (Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]).forEach((kind, i) => {
      if (i % 4 !== 1) return;
      const g = newGame(7, undefined, undefined, { site: makeLotSite({ kind, region, relief: 9, acres: 20, seed: 8 + i, cutbank: i % 8 === 1, elevM: 600 }) });
      const t = terrainOf(g)!, src = groundOf(g)!, home = g.site.home, c = campOf(g), ok = (a: Pt, b: Pt) => boreProblem(src, a, b) === null, tag = `${region}/${kind}`;
      const a = findBore(t.hAt, home, c, 22, ok), b = plain(t.hAt, home, c, 22, ok);
      expect(a, tag).toEqual(b);
      expect(boreOf(g), tag).toEqual(b);
      expect(findBore(t.hAt, home, c, 8), tag).toEqual(plain(t.hAt, home, c, 8));
      const ends = Array.from({ length: 40 }, (_, k): Pt => [c[0] + 14 * Math.cos(k / 40 * 6.283), c[1] + 14 * Math.sin(k / 40 * 6.283)]);
      expect(findBore(t.hAt, home, c, 12, ok, ends), tag).toEqual(plain(t.hAt, home, c, 12, ok, ends));
      if (b) { found++; const q = Math.min(portalSquareness(t.hAt, b.a[0], b.a[1], b.b[0] - b.a[0], b.b[1] - b.a[1]), portalSquareness(t.hAt, b.b[0], b.b[1], b.a[0] - b.b[0], b.a[1] - b.b[1])); if (q < PORTAL_MIN_COS) oblique++; }
    });
    expect(found).toBeGreaterThan(0);
    expect(findBore(() => 0, { x0: 0, z0: 0, x1: 60, z1: 60 }, [30, 30])).toBeNull();
    // a wedge whose only bores run along its face: the oblique fallback is the same line too
    const ridge: H = (x, z) => 3 * Math.exp(-(((x - 0.2 * z - 24) / 3.2) ** 2)) * Math.exp(-(((z - 30) / 14) ** 2)), r = { x0: 0, z0: 0, x1: 60, z1: 60 };
    for (const no of [undefined, (a: Pt, b: Pt) => Math.min(portalSquareness(ridge, a[0], a[1], b[0] - a[0], b[1] - a[1]), portalSquareness(ridge, b[0], b[1], a[0] - b[0], a[1] - b[1])) < PORTAL_MIN_COS]) {
      const p = plain(ridge, r, [20, 30], 22, no); expect(findBore(ridge, r, [20, 30], 22, no)).toEqual(p); if (p && no) oblique++;
    }
    expect(oblique, 'the fallback was used').toBeGreaterThan(0);
  });
});

function plainLimit(s: Float64Array, pin: Uint8Array, lim: number, dev = Infinity, ref: Float64Array = s): Float64Array {
  const n = s.length, y = Float64Array.from(s), d = lim * 1;
  const tube = () => { for (let i = 0; i < n; i++) y[i] = Math.max(ref[i] - dev, Math.min(ref[i] + dev, y[i])); };
  for (let it = 0; it < 4000; it++) {
    let worst = 0;
    for (let i = 0; i + 1 < n; i++) {
      const diff = y[i + 1] - y[i], over = Math.abs(diff) - d;
      if (over <= 0) continue;
      worst = Math.max(worst, over);
      const sg = Math.sign(diff);
      if (pin[i] && pin[i + 1]) continue;
      if (pin[i]) y[i + 1] -= sg * over; else if (pin[i + 1]) y[i] += sg * over; else { y[i] += sg * over / 2; y[i + 1] -= sg * over / 2; }
    }
    tube();
    if (worst < 1e-4) break;
  }
  return y;
}
describe('limitGrade', () => {
  it('gives the numbers of the plain sweeps, bit for bit', () => {
    for (let k = 0; k < 24; k++) {
      const rnd = mulberry32(k + 1), n = 120 + 20 * k, s = new Float64Array(n), pin = new Uint8Array(n);
      let y = 0; for (let i = 0; i < n; i++) { y += (rnd() - 0.5) * (k % 3 === 0 ? 1.2 : 0.3); s[i] = y; pin[i] = rnd() < 0.05 ? 1 : 0; }
      const dev = k % 2 ? 2 : Infinity;
      expect(limitGrade(s, pin, 0.1, dev, s)).toEqual(plainLimit(s, pin, 0.1, dev, s));
    }
  });
});
