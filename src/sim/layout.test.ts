import { creekDist, creekOff, creekY, creekU, creekV, creekXZ, creekAt, creekNear, frameAt } from './creekLine';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { bearingOf, bearingWord, FACINGS, fromCompass, northUpYaw, homeYaw, southOf, toCompass, turnWords } from './compass';
import { facingsFor, layText, lotLay, parseLayout, rollLayout, type SiteLayout } from './layout';
import { CLASSIC, HOME_RECT, listings, type Acres, type Site } from './site';
import { REGION_IDS, type RegionId } from './regions';
import { attachCountyBed, clearRoadCaches, roadPlanFor } from './roadState';
import { planParcelTrees } from '../game/parcel/parcelTrees';
import { ParcelTerrain, PARCEL_SIZE, pondOffset } from '../game/parcel/parcelTerrain';
import { pickCamp } from '../game/parcel/campSpot';
import { countyRoad, onCountyRoad, pastRoadEnd, roadAt, roadLine, ROAD_W } from '../game/region/countyRoad';
import { LOT_KINDS, lotField, type LotSpec } from './lots';
import { siteLot, terrainFacts } from './lotListing';
import { shadeAt } from './shade';
import { localSun } from './terrain';
import { exportJson, importJson, migrate } from './save/migrations';
import { newGame } from './state';
import { mulberry32 } from './rng';

const place = (region: RegionId, layout: SiteLayout | null, o: Partial<Site> = {}): Site => ({ ...CLASSIC, region, layout, ...o });
const terrain = (s: Site, seed: number) => new ParcelTerrain(seed, { creek: s.creek, timber: s.timber, region: s.region, lot: s.lot ?? null, home: s.home, layout: s.layout });

describe('the compass of a place', () => {
  it('keeps the words of a place that faces east, and turns the others', () => {
    expect(turnWords('the north forty', CLASSIC)).toBe('the north forty');
    const n = { layout: { facing: 'N' as const } }, s = { layout: { facing: 'S' as const } };
    // facing north: the frame's east side (the road) is north, its north side is west
    expect(turnWords('the road to the east', n)).toBe('the road to the north');
    expect(turnWords('the north forty', n)).toBe('the west forty');
    expect(turnWords('North edge, south-east corner', s)).toBe('East edge, south-west corner');
    expect(turnWords('the northwest forty', { layout: { facing: 'W' as const } })).toBe('the southeast forty');
    expect(turnWords('Northern lights, easterly, at least', n)).toBe('Northern lights, easterly, at least');
  });
  it('turns vectors there and back, and points the sun and the camera', () => {
    for (let q = 0; q < 4; q++) { const [x, z] = fromCompass(q, 3, -2), [e, s] = toCompass(q, x, z); expect([e, s]).toEqual([3, -2]); }
    expect(southOf(CLASSIC)).toBeUndefined();
    expect(southOf({ layout: { facing: 'S' } })).toEqual([1, 0]);   // the road side is south: the noon sun stands over the road
    expect(homeYaw(CLASSIC)).toBeCloseTo(Math.PI / 4, 12);
    expect(new Set(FACINGS.map(f => homeYaw({ layout: { facing: f } }).toFixed(3))).size).toBe(4);
  });
  it('the HUD compass reads the camera and turns it north up', () => {
    for (const f of FACINGS) { const s = { layout: { facing: f } }, y = northUpYaw(s); expect(Math.min(bearingOf(s, -Math.sin(y), -Math.cos(y)), 360 - bearingOf(s, -Math.sin(y), -Math.cos(y)))).toBeLessThan(1e-6); }
    expect(bearingOf(CLASSIC, 1, 0)).toBeCloseTo(90, 9); expect(bearingWord(bearingOf({ layout: { facing: 'S' } }, 1, 0))).toBe('south'); expect(bearingWord(317)).toBe('northwest'); expect(bearingWord(359)).toBe('north');
  });
  it('winter shade falls away from the turned sun', () => {
    const ground = () => 0, box = { x0: 0, x1: 2, z0: 0, z1: 2, top: 1, opacity: 1, kind: 'building' as const };
    const at = (x: number, z: number, south?: readonly [number, number]) => shadeAt({ ground, boxes: [box], elevation: 25, south }, x, z);
    expect(at(1, -0.8)).toBe(1); expect(at(-0.8, 1)).toBe(0);
    const w = southOf({ layout: { facing: 'S' } });   // south is +x: the shadow lies on the -x side
    expect(at(-0.8, 1, w)).toBe(1); expect(at(1, -0.8, w)).toBe(0);
    expect(localSun({ h: x => -0.2 * x, south: w }, 0, 0)).toBeGreaterThan(1);
    expect(localSun({ h: x => -0.2 * x }, 0, 0)).toBe(1);
  });
});

describe('a creek in a turned frame', () => {
  it('reads the old way without a frame', () => {
    const c = { zAt: (x: number) => 30 + Math.sin(x), waterY: (x: number) => -x };
    expect(creekOff(c, 5, 40)).toBe(40 - c.zAt(5)); expect(creekY(c, 5, 40)).toBe(-5); expect(creekNear(c, 5, 40)).toEqual([5, c.zAt(5)]);
  });
  it('round trips', () => {
    const c = { zAt: (u: number) => 33 + Math.sin(u / 5), waterY: (u: number) => -u, frame: frameAt(33, 30, 0.7) };
    const [x, z] = creekXZ(c, creekU(c, 12, 50), creekV(c, 12, 50));
    expect(x).toBeCloseTo(12, 9); expect(z).toBeCloseTo(50, 9);
    expect(creekDist(c, ...creekAt(c, 17))).toBeLessThan(1e-9);
  });
});

describe('layouts on the ground', () => {
  it('no layout is the old ground, to the bit', () => {
    for (const region of ['mountain_west', 'plains', 'appalachia'] as RegionId[]) {
      const a = terrain(place(region, null), 7), b = new ParcelTerrain(7, { creek: true, timber: 1, region, lot: null, home: CLASSIC.home });
      for (let x = -20; x < 90; x += 9) for (let z = -20; z < 90; z += 9) expect(a.natural(x, z)).toEqual(b.natural(x, z));
      // and a facing alone moves nothing in the frame
      const c = terrain(place(region, { facing: 'N' }), 7);
      for (let x = -20; x < 90; x += 9) expect(c.natural(x, 31)).toEqual(b.natural(x, 31));
      expect(roadPlanFor(place(region, { facing: 'W' }), 7).pts).toEqual(roadPlanFor(place(region, null), 7).pts);
    }
  });
  it('the creek lies where the layout says, holds water and never runs uphill; the house stands dry beside it', { timeout: LONG_TEST_MS }, () => {
    for (const region of REGION_IDS) for (const creek of ['diagL', 'diagR', 'front', 'back'] as const) for (const seed of [3, 11]) {
      if (creek === 'back' && (region === 'appalachia' || region === 'ozarks')) continue;
      const s = place(region, { creek }), t = terrain(s, seed), tag = `${region} ${creek} ${seed}`;
      let prev = Infinity;
      const xs: number[] = [];
      for (let u = 0; u <= PARCEL_SIZE; u += 1) {
        const y = t.creek.waterY(u), [x, z] = creekAt(t.creek, u);
        expect(y, `${tag} runs uphill at ${u}`).toBeLessThanOrEqual(prev + 1e-9); prev = y;
        if (x > 2 && x < 65 && z > 2 && z < 65) { xs.push(x); expect(t.natural(x, z).h, `${tag} dry at ${u}`).toBeLessThan(y); }
      }
      expect(xs.length, tag).toBeGreaterThan(20);
      if (creek === 'front') { expect(Math.min(...xs), tag).toBeGreaterThan(42); expect(Math.max(...xs), tag).toBeLessThan(65); }
      if (creek === 'back') expect(Math.max(...xs), tag).toBeLessThan(28);
      const c = pickCamp(t, s.home), d = creekDist(t.creek, c.x, c.z);
      expect(d, tag).toBeGreaterThanOrEqual(5); expect(d, tag).toBeLessThan(40);
      // the land beyond the banks is dry ground, even where it lies lower than a creek that runs along a bench
      for (let x = 3; x < 65; x += 4) for (let z = 3; z < 65; z += 4) if (creekDist(t.creek, x, z) > 7) expect(t.isCreek(x, z), `${tag} dry land at ${x},${z} reads as water`).toBe(false);
      if (creek === 'front') expect(c.x, `${tag}: the creek is between the house and the road`).toBeLessThan(Math.max(...xs));
    }
  });
  it('the drive reaches the yard and never runs in the creek', { timeout: LONG_TEST_MS }, () => {
    clearRoadCaches();
    for (const region of ['plains', 'mountain_west', 'appalachia', 'desert', 'rust_belt'] as RegionId[]) for (const lay of [{ creek: 'front' }, { creek: 'diagL' }, { road: 'cornerL', camp: 'back' }, { road: 'bendR', camp: 'left' }] as SiteLayout[]) {
      if (region === 'rust_belt' && lay.creek === 'front') continue;   // (a ravine: never rolled)
      const s = place(region, lay, { creek: !!lay.creek }), p = roadPlanFor(s, 5), t = terrain(s, 5), tag = `${region} ${JSON.stringify(lay)}`;
      expect(p.engineer, tag).toBeFalsy();
      const end = p.pts[p.pts.length - 1];
      expect(Math.hypot(end.x - p.yard[0], end.z - p.yard[1]), tag).toBeLessThan(1);
      let wet = 0; for (const q of p.pts) if (lay.creek && creekDist(t.creek, q.x, q.z) < t.creek.halfWidth) wet++;
      expect(wet * 0.5, `${tag}: units of drive over the channel`).toBeLessThan(6);
      if (lay.creek === 'front') expect(p.structures.length, `${tag} crosses the creek`).toBeGreaterThan(0);
    }
  });
  it('a bend leaves the frontage alone; a corner lot has a graded second road that stays off the land', () => {
    for (const region of REGION_IDS) {
      const base = countyRoad(region, 9), bend = countyRoad(region, 9, { road: 'bendL' }), corner = countyRoad(region, 9, { road: 'cornerR' });
      for (let z = -6; z <= 73; z++) { expect(bend.x(z)).toBe(base.x(z)); expect(corner.x(z)).toBe(base.x(z)); }
      expect(bend.x(-120)).toBeGreaterThan(base.x(-120) + 60);
      const sd = corner.side!;
      for (let x = 0; x <= 67; x++) expect(sd.z(x) - ROAD_W / 2).toBeGreaterThan(PARCEL_SIZE + 1);
      expect(onCountyRoad(corner, 20, sd.z(20))).toBe(true); expect(onCountyRoad(base, 20, sd.z(20))).toBe(false);
    }
    const t = terrain(place('new_england', { road: 'cornerR' }, { creek: false }), 9), sd = countyRoad('new_england', 9, { road: 'cornerR' }).side!;
    attachCountyBed(t);
    for (let x = 0; x < 60; x += 1) expect(Math.abs(t.height(x + 1, sd.z(x + 1)) - t.height(x, sd.z(x)))).toBeLessThan(0.2);
  });
  it('a road that ends has no road past its end; the traffic goes round the corner at a T', () => {
    for (const region of REGION_IDS) for (const road of ['deadL', 'deadR', 'teeL', 'teeR'] as const) {
      const base = countyRoad(region, 9), c = countyRoad(region, 9, { road }), e = c.end!;
      for (let z = -6; z <= 73; z++) { expect(c.x(z)).toBe(base.x(z)); expect(pastRoadEnd(c, z)).toBe(false); }
      expect(e.dir).toBe(road.endsWith('L') ? -1 : 1); expect(e.dir * (e.z - 33.5)).toBeGreaterThan(33.5 + (e.kind === 'tee' ? 60 : 13));
      expect(pastRoadEnd(c, e.z + e.dir * 3)).toBe(true); expect(onCountyRoad(c, c.x(e.z + e.dir * 9), e.z + e.dir * 9)).toBe(false);
      for (const p of roadLine(c, 1)) expect(e.dir * (p[1] - e.z)).toBeLessThanOrEqual(1e-9);
      if (e.kind === 'dead') { expect(onCountyRoad(c, c.x(e.z) + 1.3, e.z)).toBe(true); continue; }
      let [px, pz] = roadAt(c, e.z - e.dir * 6);
      for (let k = -5.5; k < 60; k += 0.5) { const [x, z] = roadAt(c, e.z + e.dir * k); expect(Math.hypot(x - px, z - pz), `${region} ${road} ${k}`).toBeLessThan(0.75); expect(onCountyRoad(c, x, z, 0.6)).toBe(true); [px, pz] = [x, z]; }
      expect(px).toBeGreaterThan(c.x(e.z) + 40);
    }
    const a = countyRoad('ozarks', 9, { road: 'across' }).side!;
    expect(a.x0).toBeGreaterThan(PARCEL_SIZE); expect(a.x1).toBeGreaterThan(200); expect(a.z(a.x0)).toBeGreaterThan(10); expect(a.z(a.x0)).toBeLessThan(57);
  });
  it('a farm pond holds level water on dry land clear of the house, and nothing else changes', { timeout: LONG_TEST_MS }, () => {
    let dug = 0;
    for (const region of ['plains', 'ozarks', 'hill_country', 'upper_midwest', 'new_england', 'rust_belt'] as RegionId[]) for (const seed of [2, 7, 12]) {
      const s = place(region, { pond: 'yes' }, { creek: false }), t = terrain(s, seed), b = terrain(place(region, {}, { creek: false }), seed), p = t.pond;
      if (!p) continue;
      dug++;
      expect(t.isCreek(p.x, p.z)).toBe(true); expect(t.waterLevel(p.x, p.z) - t.natural(p.x, p.z).h).toBeGreaterThan(0.4);
      const c = pickCamp(t, s.home); expect(t.pondOff(c.x, c.z), `${region} ${seed}`).toBeGreaterThan(5);
      for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; for (const [d, wet] of [[-0.4, true], [0.4, false]] as const) { const q = p.r - pondOffset(p, p.x + Math.cos(a) * p.r, p.z + Math.sin(a) * p.r) + d, x = p.x + Math.cos(a) * q, z = p.z + Math.sin(a) * q; expect(t.natural(x, z).h < p.y, `${region} ${seed} ${i}`).toBe(wet); expect(t.openWater(x, z)).toBe(wet); } }
      for (let x = 1; x < 67; x += 5) for (let z = 1; z < 67; z += 5) if (t.pondOff(x, z) > 6) expect(t.natural(x, z)).toEqual(b.natural(x, z));
      for (const q of roadPlanFor(s, seed).pts) expect(t.pondOff(q.x, q.z)).toBeGreaterThan(0.4);
    }
    expect(dug).toBeGreaterThan(12);
  });
  it('an old orchard stands in rows clear of the house', () => {
    const s = place('new_england', { woods: 'orchard' }, { creek: false }), t = terrain(s, 5), o = t.orchard!, ts = planParcelTrees(t, { margin: 26 }).filter(q => q.x > o.x0 && q.x < o.x1 && q.z > o.z0 && q.z < o.z1);
    expect(ts.length).toBeGreaterThan(100);
    for (const q of ts) { const f = (((q.x + 26) / 1.7) % 1 + 1) % 1; expect(Math.abs(f - 0.5)).toBeLessThan(0.05); }
    const c = pickCamp(t, s.home); expect(Math.max(o.x0 - c.x, c.x - o.x1, o.z0 - c.z, c.z - o.z1)).toBeGreaterThan(3);
  });
  it('woods stand on the side the layout gives', () => {
    const cover = (woods: SiteLayout['woods'], x0: number, x1: number, z0: number, z1: number) => { const t = terrain(place('north_woods', { woods }, { creek: false }), 6); let a = 0, n = 0; for (let x = x0; x < x1; x += 3) for (let z = z0; z < z1; z += 3) { a += t.natural(x, z).forest; n++; } return a / n; };
    expect(cover('front', 58, 66, 4, 62)).toBeGreaterThan(cover('front', 4, 30, 4, 62) + 0.3);
    expect(cover('back', 1, 12, 4, 62)).toBeGreaterThan(cover('back', 40, 64, 4, 62) + 0.3);
    expect(cover('left', 4, 62, 1, 10)).toBeGreaterThan(cover('left', 4, 62, 40, 64) + 0.3);
    expect(cover('meadow', 4, 62, 4, 62)).toBeLessThan(0.3);
  });
});

describe('a mountain lot laid another way', () => {
  const R = HOME_RECT[40];
  const spec = (kind: LotSpec['kind'], o: Partial<LotSpec> = {}): LotSpec => ({ kind, seed: 9, relief: 8, outlier: false, elevM: 1800, flip: 1, ...o });
  it('a mirrored or turned field is the same ground, moved', () => {
    for (const kind of LOT_KINDS) {
      const a = lotField(spec(kind), R), m = lotField(spec(kind, { mirror: true }), R), t = lotField(spec(kind, { turn: true }), R);
      expect(m.h(20, 10)).toBeCloseTo(a.h(20, 57), 9);
      if (kind !== 'forest_clearing') expect(t.h(R.x0 + 5, 30)).toBeCloseTo(a.h(67 - 30, 5), 9);   // the north side is at the back
      if (a.creek) { expect(creekDist(t.creek!, ...creekAt(t.creek!, 20))).toBeLessThan(1e-9); expect(m.creek!.zAt(20)).toBeCloseTo(67 - a.creek.zAt(20), 9); }
    }
  });
  it('a rock wall stays off the sunny side', () => {
    for (const kind of ['plateau', 'river_bend'] as const) for (const facing of facingsFor('mountain_west', spec(kind))) {
      const s = { ...CLASSIC, lot: { ...spec(kind), ...lotLay(spec(kind), facing) }, layout: { facing } }, f = siteLot(s)!.field, S = southOf(s) ?? [0, 1];
      const mid = 33.5, north = f.h(mid - S[0] * 30, mid - S[1] * 30), south = f.h(mid + S[0] * 30, mid + S[1] * 30);
      expect(north, `${kind} ${facing}`).toBeGreaterThan(south);
      expect(terrainFacts(s).length).toBeGreaterThan(5);
    }
  });
});

describe('listings', () => {
  it('spread the road over the sides and vary the water, the woods and the house', () => {
    const face: Record<string, number> = {}, seen = new Set<string>();
    let n = 0;
    for (const region of REGION_IDS) for (let seed = 1; seed <= 25; seed++) {
      const ls = listings(seed, region);
      expect(new Set(ls.map(l => l.layout?.facing)).size, `${region} ${seed}`).toBeGreaterThanOrEqual(3);
      for (const l of ls) { n++; face[l.layout!.facing!] = (face[l.layout!.facing!] ?? 0) + 1; for (const [k, v] of Object.entries(l.layout!)) seen.add(`${k}:${v}`); expect(facingsFor(region, l.lot, l.acres)).toContain(l.layout!.facing); if (l.layout!.road?.startsWith('corner')) expect(l.layout!.creek).toBeUndefined(); }
    }
    for (const f of FACINGS) expect(face[f] / n, f).toBeGreaterThan(0.12);
    expect(Math.max(...Object.values(face)) / n).toBeLessThan(0.4);
    for (const k of ['creek:diagL', 'creek:diagR', 'creek:front', 'creek:back', 'road:bendL', 'road:bendR', 'road:cornerL', 'road:cornerR', 'road:across', 'road:teeL', 'road:teeR', 'road:deadL', 'road:deadR', 'pond:yes', 'woods:orchard', 'woods:front', 'woods:belt', 'woods:meadow', 'camp:front', 'camp:back', 'camp:left']) expect(seen, k).toContain(k);
  });
  it('says so in words, and parses a QA start', () => {
    expect(layText(null, true, false)).toBe('County road on the east; the creek across the place to the road');
    expect(layText({ facing: 'S', road: 'cornerL', woods: 'back' }, false, false)).toBe('County roads on the south and east: a corner lot; woods along the north');
    expect(parseLayout('facing:N,creek:front,bogus:1,road:nope')).toEqual({ facing: 'N', creek: 'front' });
    expect(parseLayout('bench')).toBeNull();
    expect(rollLayout(mulberry32(1), 'plains', 5 as Acres, null, true).camp).toBeUndefined();
  });
  it('a corner lot is not sold the land across its second road', () => {
    const g = (road?: SiteLayout['road']) => newGame(4, undefined, undefined, { site: place('plains', { facing: 'N', ...(road ? { road } : {}) }, { creek: false }) }).land.parcels;
    expect(g('cornerL').some(p => p.rect.z1 <= 0)).toBe(false); expect(g('cornerR').some(p => p.rect.z0 >= PARCEL_SIZE)).toBe(false);
    expect(g('cornerL').length).toBeGreaterThan(3); expect(g().length).toBeGreaterThan(g('cornerL').length);
    expect(g().find(p => p.rect.x0 === 0 && p.rect.z0 === -PARCEL_SIZE)!.name).toBe('the west forty');
  });
  it('survives a save; an older save has no layout', () => {
    const site = listings(4, 'plains')[2], g = newGame(4, undefined, undefined, { site });
    expect(importJson(exportJson(g)).site.layout).toEqual(site.layout);
    const old = JSON.parse(JSON.stringify({ ...newGame(4), version: 160 }));
    expect(migrate(old).site.layout).toBeUndefined();
  });
});
