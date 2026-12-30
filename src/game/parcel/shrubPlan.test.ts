/** The shrubs and rocks planned in two halves (the land once, what stands in the way each time) against the one-pass grid they replaced, over regions, lots, seeds and obstacles. */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import { mulberry32 } from '../../sim/rng';
import { creekDist, creekYNear } from '../../sim/creekLine';
import { makeLotSite, REGION_LOTS } from '../../sim/lotListing';
import type { LotKind } from '../../sim/lots';
import type { RegionId } from '../../sim/regions';
import { vnoise } from '../../engine/world/ground/groundCoverPlan';
import type { ShrubSpec } from '../../engine/world/trees/ShrubField';
import type { RockSpec } from '../../engine/world/terrain/RockField';
import { buildDesertScrub, buildSagePatch } from '../../engine/world/trees/treeGeometry';
import { PARCEL_SIZE, ParcelTerrain } from './parcelTerrain';
import { placeShrubs, planShrubSites, shrubLinePad, SAGE_CROWN, type ShrubLive, type ShrubRect } from './shrubPlan';
import { sageDensity, sageSatellites, sageScale } from './shrubScatter';

const smoothstepJs = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The grid as `HomesteadWorld._plantShrubs` walked it before speed146 (kept word for word, with the world's questions in `v`; the pad off a fence line grew with the plant in tidy191). */
function onePass(parcel: ParcelTerrain, rects: readonly ShrubRect[], inHome: (x: number, z: number) => boolean, keep: number, v: ShrubLive) {
  const sage: ShrubSpec[] = [], willow: ShrubSpec[] = [], rocks: RockSpec[] = [];
  const creek = parcel.creek, rw = parcel.world;
  const { blocked, trunkClear, underCrown } = v;
  rects.forEach((r, k) => {
    const rnd = mulberry32(parcel.seed * 7703 + k * 97 + 5);
    const C = 0.75;
    for (let z = r.z0; z < r.z1; z += C) for (let x = r.x0; x < r.x1; x += C) {
      const px = x + rnd() * C, pz = z + rnd() * C, roll = rnd(), sR = rnd(), rot = rnd() * 6.283, tone = rnd();
      if (k > 0 && inHome(px, pz)) continue;
      if (roll > keep) continue;
      const s = parcel.natural(px, pz), dz = creekDist(creek, px, pz), hw = creek.halfWidth;
      if (s.h < creekYNear(creek, px, pz) + 0.05 || (parcel.lot?.lake && parcel.isCreek(px, pz)) || (parcel.pond && parcel.pondOff(px, pz) < 0.8)) continue;
      if (dz > hw + 0.25 && dz < hw + 2.6) {
        const ws = 0.8 + sR * 0.6;
        const thicket = smoothstepJs(0.46, 0.6, vnoise(px * 0.085, pz * 0.085, 61));
        if (roll / keep < (0.55 * (1 - (dz - hw) / 2.6) + 0.12) * rw.willow * thicket && dz > hw + 0.55 * ws && !blocked(px, pz) && trunkClear(px, pz, ws) && !underCrown(px, pz) && !v.onPerimeterLine(px, pz, 0.6 + 0.3 * ws)) willow.push({ x: px, y: v.groundAt(px, pz) - 0.02, z: pz, s: ws, rot, tone });
        continue;
      }
      if (rw.rocks.count > 0 && !v.inKillZone(px, pz) && (tone * 997) % 1 < rw.rocks.count / 4000 * (0.35 + 1.5 * smoothstepJs(0.35, 0.65, vnoise(px * 0.05, pz * 0.05, 47))) * (1 + 3 * Math.min(1, (parcel.lot ? parcel.lotSlope(px, pz) : parcel.region.slope(px, pz)) * 4 + s.forest * 0.5) + (parcel.lot ? 14 * parcel.lot.rock(px, pz) : 0)) && dz > hw + 1.5 && !blocked(px, pz)) {
        const [r0, r1] = rw.rocks.size;
        rocks.push({ x: px, y: v.groundAt(px, pz), z: pz, s: r0 + (r1 - r0) * sR * sR, flat: (tone * 31.7) % 1 < rw.rocks.flat ? 1 : 0, rot, tone: (tone * 13.3) % 1 });
      }
      if (rw.understory && s.forest > 0.45 && dz > hw + 1.2 && roll / keep < 0.045 * rw.understory * Math.min(1, s.forest + 0.2) && !blocked(px, pz)) {
        if (!trunkClear(px, pz, 0.9 + sR * 0.9) || underCrown(px, pz) || v.onPerimeterLine(px, pz, shrubLinePad(0.9 + sR * 0.9))) continue;
        sage.push({ x: px, y: v.groundAt(px, pz) - 0.01, z: pz, s: 0.9 + sR * 0.9, rot, tone });
        continue;
      }
      if (s.forest > 0.25 || dz < hw + 5) continue;
      const stand = smoothstepJs(0.36, 0.64, vnoise(px * 0.06, pz * 0.06, 41) * 0.65 + vnoise(px * 0.23, pz * 0.23, 43) * 0.35);
      const forestFade = 1 - s.forest / 0.25;
      if (roll / keep >= 0.3 * rw.sage * 2.9 * forestFade) continue;
      const slope = parcel.lot ? parcel.lotSlope(px, pz) : parcel.region.slope(px, pz);
      const swale = smoothstepJs(-0.005, 0.05, (parcel.natural(px + 1.4, pz).h + parcel.natural(px - 1.4, pz).h + parcel.natural(px, pz + 1.4).h + parcel.natural(px, pz - 1.4).h) / 4 - s.h);
      const site = { stand, slope, moist: Math.min(1, 0.65 * (1 - smoothstepJs(0, 18, dz - hw)) + 0.5 * swale) };
      if (roll / keep >= 0.3 * rw.sage * sageDensity(site) * forestFade) continue;
      const ss = sageScale(sR, site);
      if (blocked(px, pz) || !trunkClear(px, pz, ss) || underCrown(px, pz) || v.onPerimeterLine(px, pz, shrubLinePad(ss)) || v.sown(px, pz)) continue;
      sage.push({ x: px, y: v.groundAt(px, pz) - 0.01, z: pz, s: ss, rot, tone });
      const sr = mulberry32(Math.floor(tone * 4294967) ^ 0x51ed);
      for (const t of sageSatellites(ss, sr)) {
        const qx = px + t.dx, qz = pz + t.dz, qh = parcel.natural(qx, qz);
        if (qh.forest > 0.25 || qh.h < creekYNear(creek, qx, qz) + 0.05 || creekDist(creek, qx, qz) < hw + 3 || blocked(qx, qz) || !trunkClear(qx, qz, t.s) || underCrown(qx, qz) || v.onPerimeterLine(qx, qz, shrubLinePad(t.s)) || v.sown(qx, qz)) continue;
        sage.push({ x: qx, y: v.groundAt(qx, qz) - 0.01, z: qz, s: t.s, rot: sr() * 6.283, tone: sr() });
      }
    }
  });
  return { sage, willow, rocks };
}

const M = 26, HOME: ShrubRect = { x0: -M, z0: -M, x1: PARCEL_SIZE + M, z1: PARCEL_SIZE + M }, NEXT: ShrubRect = { x0: PARCEL_SIZE, z0: 10, x1: PARCEL_SIZE + 60, z1: 45 };
const inHome = (x: number, z: number) => x > HOME.x0 && x < HOME.x1 && z > HOME.z0 && z < HOME.z1;

/** Something in the way, everywhere a little: discs for buildings, crowns, sown ground and a kill zone, a fence line, seeded. */
function liveOf(seed: number, n: number): ShrubLive {
  const rnd = mulberry32(seed), discs = (k: number, r: number) => Array.from({ length: k }, () => [rnd() * (PARCEL_SIZE + 40), rnd() * PARCEL_SIZE, r * (0.4 + rnd())]);
  const hit = (l: number[][], x: number, z: number, pad = 0) => l.some(d => Math.hypot(x - d[0], z - d[1]) < d[2] + pad);
  const b = discs(n * 2, 3), c = discs(n * 6, 1), t = discs(n * 6, 0.3), s = discs(n, 5), k = discs(Math.ceil(n / 3), 6), fence = 20 + rnd() * 20;
  return { blocked: (x, z) => hit(b, x, z), underCrown: (x, z) => hit(c, x, z), trunkClear: (x, z, q) => !hit(t, x, z, 0.6 * q), sown: (x, z) => hit(s, x, z), inKillZone: (x, z) => hit(k, x, z), onPerimeterLine: (x, z, pad) => Math.abs(x - fence - 0.1 * z) < pad, groundAt: (x, z) => Math.sin(x) + Math.cos(z) };
}

const places: Array<[string, ParcelTerrain]> = [];
for (const region of ['mountain_west', 'appalachia', 'desert', 'north_woods', 'plains', 'pnw', 'upper_midwest', 'new_england', 'ozarks', 'hill_country', 'rust_belt'] as RegionId[]) {
  const t = new ParcelTerrain(11, { region });
  places.push([`${region} classic`, t]);
  for (const kind of (Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]).slice(0, 3)) { const s = makeLotSite({ region, kind, seed: 6, relief: 8, acres: 40, elevM: 1800, creek: true }); places.push([`${region} ${kind}`, new ParcelTerrain(12, { creek: s.creek, timber: s.timber, region, lot: s.lot ?? null, home: s.home, layout: s.layout })]); }
}

describe('shrub sites planned once, shrubs placed each time', () => {
  it('gives exactly the shrubs and rocks of the one-pass grid, on every tier and with anything in the way', { timeout: LONG_TEST_MS }, () => {
    let sage = 0, willow = 0, rocks = 0;
    places.forEach(([label, t], i) => {
      const keep = [0.35, 0.7, 1][i % 3], rects = i % 2 ? [HOME, NEXT] : [HOME];
      const sites = planShrubSites(t, t.world, rects, inHome, keep);
      for (const n of [0, 12]) {   // (one plan, two states of the place: the plan holds nothing of the first)
        const live = liveOf(i * 31 + n, n), a = placeShrubs(sites, live), b = onePass(t, rects, inHome, keep, live);
        expect(a, `${label}, ${n} things in the way`).toEqual(b);
        sage += a.sage.length; willow += a.willow.length; rocks += a.rocks.length;
      }
      expect(sites.scrub.byteLength + sites.willow.byteLength + sites.rocks.byteLength, `${label}: the plan stays small`).toBeLessThan(700_000);
    });
    expect(places.length).toBeGreaterThan(8);
    for (const n of [sage, willow, rocks]) expect(n).toBeGreaterThan(100);
  });
  it('no crown reaches a wall: the drawn plants are no wider than the pad says, and none stands nearer a line than its crown', () => {
    for (const geo of [1, 2, 3].flatMap(k => [buildSagePatch(k), buildDesertScrub(k)])) {
      const p = geo.getAttribute('position'); let r = 0;
      for (let i = 0; i < p.count; i++) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
      expect(r).toBeLessThanOrEqual(SAGE_CROWN + 0.02);
      geo.dispose();
    }
    const [, t] = places[0], sites = planShrubSites(t, t.world, [HOME], inHome, 1);
    const line = 30, live: ShrubLive = { ...liveOf(1, 0), onPerimeterLine: (x, _z, pad) => Math.abs(x - line) < pad };
    const { sage } = placeShrubs(sites, live);
    expect(sage.length).toBeGreaterThan(100);
    for (const q of sage) expect(Math.abs(q.x - line)).toBeGreaterThanOrEqual(0.2 + SAGE_CROWN * q.s);
  });
});
