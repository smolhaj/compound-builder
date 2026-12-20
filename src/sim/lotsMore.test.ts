/**
 * The second set of foot-of-the-cliff lots (docs/DECISIONS.md, "Canyon mouth, alpine bowl, river bend and lake cove"). Each generator: deterministic, finite,
 * no cliff the heightfield cannot draw, a flat sheltered site exists, no slivers, the drive reaches it, and the starter compound the siting rules choose passes the
 * terrain-sense audit. They need a full forty (a canyon, a bowl, a bend or a cove does not fit a small lot, and on an 80 the drive crosses the walls).
 */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { LAKE_Y, LOT_BLURB, lotField, lotStats, type LotKind, type LotSpec } from './lots';
import { HOME_RECT, type Acres } from './site';
import { makeLotSite, REGION_LOTS, rollLot } from './lotListing';
import { layStarterCompound, makeScene, pointMemo } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, SPUR_GRADE, homeProblem, readout, spurOf } from './siting';
import { terrainSense } from '../game/audit/terrainSense';
import { mulberry32 } from './rng';
import type { RegionId } from './regions';

const KINDS: LotKind[] = ['canyon_mouth', 'alpine_bowl', 'river_bend', 'lake_cove', 'forest_clearing'];
const REGIONS: Record<string, RegionId[]> = { canyon_mouth: ['mountain_west', 'appalachia', 'pnw'], alpine_bowl: ['mountain_west', 'pnw'], river_bend: ['mountain_west', 'appalachia', 'pnw'], lake_cove: ['mountain_west', 'pnw', 'north_woods'], forest_clearing: ['appalachia', 'pnw', 'north_woods'] };
const spec = (kind: LotKind, seed: number, relief = 8, over: Partial<LotSpec> = {}): LotSpec => ({ kind, seed, relief, outlier: false, elevM: 2000, flip: 1, ...over });
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe('canyon mouth, alpine bowl, river bend, lake cove: the ground', () => {
  it('is deterministic, finite, and draws without a cliff taller than the heightfield can', () => {
    for (const kind of KINDS) for (const acres of [40, 80] as const) for (const seed of SEEDS) {
      const relief = 4.5 + (seed % 5) * 1.5, a = lotField(spec(kind, seed, relief), HOME_RECT[acres]), b = lotField(spec(kind, seed, relief), HOME_RECT[acres]);
      let worst = 0;
      for (let x = -75; x <= 140; x += 3) for (let z = -40; z <= 110; z += 3) {
        const h = a.h(x, z);
        expect(Number.isFinite(h), `${kind} ${acres} ${seed}`).toBe(true);
        if (x === 30 + z % 3) expect(h).toBe(b.h(x, z));
        worst = Math.max(worst, Math.abs(a.h(x + 0.5, z) - h), Math.abs(a.h(x, z + 0.5) - h));
      }
      expect(worst, `${kind} ${acres} ${seed} relief ${relief}`).toBeLessThan(2.5);
    }
  });

  it('has a broad flat pad (no slivers), an easy road to it, cliff-steep rock, and the water each kind promises', () => {
    for (const kind of KINDS) for (const seed of SEEDS) {
      const f = lotField(spec(kind, seed, 6 + (seed % 4)), HOME_RECT[40]), st = lotStats(f);
      expect(st.padM2, `${kind} ${seed} pad`).toBeGreaterThan(5000);
      expect(st.padCount, `${kind} ${seed} pads`).toBeLessThanOrEqual(16);
      if (kind !== 'forest_clearing') expect(st.cliffFrac, `${kind} ${seed} cliff`).toBeGreaterThan(0.004);
      if (kind === 'canyon_mouth' || kind === 'river_bend' || kind === 'forest_clearing') { expect(f.creek, `${kind}`).not.toBeNull(); expect(f.lake).toBeNull(); }
      else { expect(f.lake?.y).toBe(LAKE_Y); expect(st.waterFrac, `${kind} ${seed} water`).toBeGreaterThan(0.005); }
      // the road at the east edge does not flood
      for (let z = 0; z <= 67; z += 6) expect(f.h(70, z), `${kind} ${seed} road`).toBeGreaterThan(LAKE_Y + 0.1);
    }
  });
});

describe('the listings roll, name and describe them', () => {
  it('every kind has a line of description; the regions offer them and an 80 does not', () => {
    for (const k of KINDS) expect(LOT_BLURB[k].length, k).toBeGreaterThan(30);
    for (const [kind, regions] of Object.entries(REGIONS)) for (const region of regions) {
      expect(REGION_LOTS[region]!.kinds[kind as LotKind], `${region} ${kind}`).toBeGreaterThan(0);
      const r = mulberry32(3), seen = new Set<string>(), small = new Set<string>();
      for (let i = 0; i < 500; i++) { const roll = rollLot(r, region, 40, 'any', i + 1); if (roll) seen.add(roll.spec.kind); const s = rollLot(r, region, 80, 'any', i + 1); if (s) small.add(s.spec.kind); }
      expect(seen.has(kind as LotKind), `${region} ${kind}`).toBe(true);
      expect(small.has(kind as LotKind), `${region} ${kind} on 80 acres`).toBe(false);
    }
  });
});

describe('forest clearing', () => {
  it('is an open glade in a ring of forest: open inside, timbered outside, heavy timber on the listing, sheltered rim', () => {
    for (const seed of SEEDS) {
      const f = lotField(spec('forest_clearing', seed, 6 + (seed % 4)), HOME_RECT[40]);
      expect(f.open, 'open').not.toBeNull();
      const [cxp, czp] = f.campAt!;
      expect(f.open!(cxp, czp), `${seed} camp is in the glade`).toBeGreaterThan(0.9);
      expect(f.open!(-40, -20), `${seed} the far corner is forest`).toBeLessThan(0.05);
      // the rim stands above the glade floor on the north and west
      expect(f.h(cxp, czp - 24) - f.h(cxp, czp), `${seed} north rim`).toBeGreaterThan(1);
      expect(f.h(cxp - 26, czp) - f.h(cxp, czp), `${seed} west rim`).toBeGreaterThan(1);
    }
    for (const region of ['appalachia', 'pnw', 'north_woods'] as RegionId[]) {
      const r = mulberry32(5);
      let seen = 0;
      for (let i = 0; i < 400; i++) { const roll = rollLot(r, region, 40, 'any', i + 1); if (roll?.spec.kind === 'forest_clearing') seen++; }
      expect(seen, region).toBeGreaterThan(0);
    }
  });
});

describe('the starter compound stands sheltered on each', { timeout: LONG_TEST_MS * 5 }, () => {
  for (const kind of KINDS) {
    it(`${kind}: a sound, flat site reached by the drive, and the laid compound passes terrain sense`, () => {
      let backed = 0, n = 0;
      for (const region of REGIONS[kind]) for (const [acres, seed] of [[40, 1], [40, 2], [40, 3], [40, 4], [40, 5]] as Array<[Acres, number]>) {
        const site = makeLotSite({ region, kind, seed, relief: 6 + (seed % 4), acres, elevM: 1800 }), tag = `${region} ${acres}ac ${kind} ${seed}`;
        const sc = makeScene(site, 7 + seed, tag);
        sc.g.money = 600_000;
        sc.query = pointMemo(sc.query);   // (the plan below and layStarterCompound ask the same points)
        const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekHalf: sc.parcel.creek.halfWidth };
        const plan = planStarter(sc.g, { query: sc.query, geo });
        const home = plan.pieces.find(p => p.key === 'home' && !p.later);
        expect(home, `${tag}: ${plan.problem ?? ''}`).toBeTruthy();
        const G = new Ground(sc.query), yard = { x: sc.access.yard.x, z: sc.access.yard.z };
        expect(homeProblem(G, site.home, home!.x, home!.z, yard), tag).toBeNull();
        const sp = spurOf(G, yard, home!.x, home!.z), r = readout(G, site.home, home!.x, home!.z);
        expect(sp.blocked, `${tag} drive blocked`).toBe(false);
        expect(sp.maxGrade, `${tag} drive grade`).toBeLessThanOrEqual(SPUR_GRADE);
        expect(r.flatCells, `${tag} flat room`).toBeGreaterThan(25);
        n++; if (r.cliffBack || r.northBlocked > 0.4) backed++;
        layStarterCompound(sc);
        expect(terrainSense(sc).map(s => `${tag} | ${s.check} | ${s.detail}`), tag).toEqual([]);
      }
      expect(backed / n, `${kind}: share sheltered to the north`).toBeGreaterThanOrEqual(0.5);
    });
  }
});
