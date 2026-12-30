import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { REGION_IDS } from './regions';
import { CLASSIC, HOME_RECT, siteFacts, type Site } from './site';
import { creekOff, creekU, frameAt } from './creekLine';
import { creekFrameToSide, entrance2Range, fromSide, onDrive, sidePlanFor, toSide } from './sideRoad';
import { parcelFor, roadPlanFor } from './roadState';
import { countyRoad } from '../game/region/countyRoad';
import { ROAD_STYLE } from './roadStyle';
import { PARCEL_SIZE } from '../game/parcel/parcelTerrain';

const lot = (region: Site['region'], road: 'cornerL' | 'cornerR', acres: 20 | 40 | 80 = 40, creek = false): Site =>
  ({ ...structuredClone(CLASSIC), region, acres, home: HOME_RECT[acres], creek, layout: { facing: 'E', road } });

describe('the quarter turn', () => {
  it('is a plain rotation, and the creek reads the same through it', () => {
    for (const sd of ['L', 'R'] as const) {
      const a = toSide(sd, 12, 40); expect(fromSide(sd, a[0], a[1])).toEqual([12, 40]);
      for (const frame of [null, frameAt(20, 30, 0.7), frameAt(33, 9, -1.1)]) {
        const c = { zAt: (u: number) => 25 + Math.sin(u / 7), frame }, t = { zAt: c.zAt, frame: creekFrameToSide(sd, frame) };
        for (const [x, z] of [[3, 4], [40, 22], [61, 55]]) { const [u, v] = toSide(sd, x, z); expect(creekU(t, u, v)).toBeCloseTo(creekU(c, x, z), 6); expect(creekOff(t, u, v)).toBeCloseTo(creekOff(c, x, z), 6); }
      }
    }
  });
});

describe('the second drive', () => {
  // every corner lot in every region: a drive a truck can take, or a plain reason
  for (const region of REGION_IDS) it(`${region}: from anywhere along the side line`, { timeout: LONG_TEST_MS }, () => {
    let built = 0;
    for (const road of ['cornerL', 'cornerR'] as const) for (const acres of [20, 40] as const) {
      const site = lot(region, road, acres), [lo, hi] = entrance2Range(site)!, first = roadPlanFor(site, 7), side = countyRoad(region, 7, site.layout).side!;
      for (const k of [0.1, 0.8]) {
        const sp = sidePlanFor(site, 7, lo + (hi - lo) * k)!, p = sp.plan, tag = `${road} ${acres} ${k}`;
        if (sp.problem) { expect(sp.problem.length, tag).toBeGreaterThan(8); continue; }
        built++;
        const a = p.pts[0], z = p.pts[p.pts.length - 1];
        expect(Math.abs(a.z - side.z(a.x)), tag).toBeLessThan(0.7);                       // it leaves the side road
        expect(Math.abs(p.gate.z - (road === 'cornerL' ? 0 : PARCEL_SIZE)), tag).toBeLessThan(1);   // through the side line
        const j = onDrive(first.pts, z.x, z.z);
        expect(j.d, tag).toBeLessThan(0.01); expect(Math.abs(j.y - z.y), tag).toBeLessThan(0.01);     // and ends on the first drive, at its level
        expect(p.usd, tag).toBeGreaterThan(2900); expect(p.days, tag).toBeGreaterThan(3);
        const par = parcelFor(site, 7);
        // (a truck's 12 percent and a hair, but for the step onto a ford's slab or a deck)
        const lim = (s: number): number => (p.structures.some(x => s > x.s0 - 1.1 && s < x.s1 + 1.1) ? ROAD_STYLE[region].gradeHard + 0.06 : 0.125);
        for (let i = 1; i < p.pts.length; i++) {
          const q = p.pts[i], r = p.pts[i - 1], ds = Math.hypot(q.x - r.x, q.z - r.z);
          if (ds > 0.2) expect(Math.abs(q.y - r.y) / ds, `${tag} at ${q.x.toFixed(1)},${q.z.toFixed(1)}`).toBeLessThan(lim(q.s));
          expect(par.pondOff(q.x, q.z), tag).toBeGreaterThan(0.3);
        }
      }
    }
    expect(built).toBeGreaterThan(0);
  });

  it('runs into the first drive in a curve, never a kink, in every region and on both corners', { timeout: LONG_TEST_MS }, () => {
    const bad: string[] = []; let n = 0;
    for (const region of REGION_IDS) for (const road of ['cornerL', 'cornerR'] as const) for (const drive of [undefined, 'easy'] as const) {
      if (drive && region !== 'plains') continue;
      const site: Site = { ...lot(region, road), layout: { facing: 'E', road, ...(drive ? { drive } : {}) } }, [lo, hi] = entrance2Range(site)!, first = roadPlanFor(site, 7);
      for (const k of [0.1, 0.5, 0.9]) {
        const sp = sidePlanFor(site, 7, lo + (hi - lo) * k)!, p = sp.plan.pts; if (sp.problem) continue;
        n++;
        // (the last 60 ft: how far the way turns over any 10 ft, and at the join itself, which is along the first drive or square to it)
        const at = (s: number) => { let i = 1; while (i < p.length - 1 && p[i].s < s) i++; const a = p[i - 1], b = p[i], u = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s || 1))); return [a.x + (b.x - a.x) * u, a.z + (b.z - a.z) * u]; };
        const dir = (s: number) => { const a = at(s - 0.25), b = at(s + 0.25); return Math.atan2(b[1] - a[1], b[0] - a[0]); }, S = sp.plan.lengthU;
        const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;
        for (let s = S - 3; s < S - 0.75; s += 0.25) if (turn(dir(s), dir(s + 0.5)) > 33) bad.push(`${region} ${road} ${drive ?? ''} ${k}: ${turn(dir(s), dir(s + 0.5)).toFixed(0)} degrees ${(S - s).toFixed(1)} short of the join`);
        const i = Math.max(1, first.pts.findIndex(q => q.s >= sp.joinS - 1e-6)), f = Math.atan2(first.pts[i].z - first.pts[i - 1].z, first.pts[i].x - first.pts[i - 1].x), j = turn(dir(S - 0.26), f);
        if (first.lengthU - sp.joinS > 0.05 && j > 20 && Math.abs(j - 90) > 25) bad.push(`${region} ${road} ${drive ?? ''} ${k}: meets at ${j.toFixed(0)} degrees`);
        expect(sp.mouthS).toBeLessThanOrEqual(sp.joinS);
      }
    }
    expect(n).toBeGreaterThan(20); expect(bad).toEqual([]);
  });

  it('goes round what stands on the place, and stays where it was built', () => {
    const site = lot('plains', 'cornerL'), x = 30, bare = sidePlanFor(site, 7, x)!, mid = bare.plan.pts[Math.floor(bare.plan.pts.length * 0.5)];
    const barn: [number, number, number, number] = [mid.x - 1.5, mid.z - 1.5, mid.x + 1.5, mid.z + 1.5], round = sidePlanFor(site, 7, x, [barn])!;
    if (!round.problem) for (const q of round.plan.pts) expect(q.x > barn[0] - 0.4 && q.x < barn[2] + 0.4 && q.z > barn[1] - 0.4 && q.z < barn[3] + 0.4).toBe(false);
    expect(sidePlanFor(site, 7, x, [barn])).toBe(round);
  });

  it('is only for a corner lot whose land reaches the side road, and the listing says so', () => {
    expect(entrance2Range({ ...CLASSIC })).toBeNull();
    expect(entrance2Range({ ...lot('plains', 'cornerL'), home: HOME_RECT[5] })).toBeNull();
    expect(siteFacts(lot('plains', 'cornerL')).some(f => f.label === 'Second road')).toBe(true);
    expect(siteFacts({ ...CLASSIC }).some(f => f.label === 'Second road')).toBe(false);
  });

  it('leaves the first road alone', () => {
    const site = lot('ozarks', 'cornerR'), before = roadPlanFor(site, 7);
    const with2: Site = { ...site, entrance2: { x: 30, avoid: [], due: null } };
    expect(roadPlanFor(with2, 7)).toBe(before);
  });
});
