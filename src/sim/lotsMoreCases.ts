/**
 * The starter-compound cases of lotsMore.test.ts, written as a function so the case list can be split over several test files (lotsMoreStarter0/1.test.ts): a
 * worker takes one file at a time, so one file holding all five kinds is the longest pole of its chunk. Same cases, same assertions, run once each.
 */
import { creekOff } from './creekLine';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import type { LotKind } from './lots';
import { type Acres } from './site';
import { makeLotSite } from './lotListing';
import { layStarterCompound, makeScene, pointMemo } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, SPUR_GRADE, homeProblem, readout, spurOf } from './siting';
import { terrainSense } from '../game/audit/terrainSense';
import type { RegionId } from './regions';

export const KINDS: LotKind[] = ['canyon_mouth', 'alpine_bowl', 'river_bend', 'lake_cove', 'forest_clearing'];
export const REGIONS: Record<string, RegionId[]> = { canyon_mouth: ['mountain_west', 'appalachia', 'pnw'], alpine_bowl: ['mountain_west', 'pnw'], river_bend: ['mountain_west', 'appalachia', 'pnw'], lake_cove: ['mountain_west', 'pnw', 'north_woods'], forest_clearing: ['appalachia', 'pnw', 'north_woods'] };

/** Register the starter-compound case of every kind whose index is `shard` modulo `of`. */
export function starterCases(shard: number, of: number): void {
  describe('the starter compound stands sheltered on each', { timeout: LONG_TEST_MS * 5 }, () => {
    for (const kind of KINDS.filter((_, i) => i % of === shard)) {
      it(`${kind}: a sound, flat site reached by the drive, and the laid compound passes terrain sense`, () => {
        let backed = 0, n = 0;
        for (const region of REGIONS[kind]) for (const [acres, seed] of [[40, 1], [40, 2], [40, 3], [40, 4], [40, 5]] as Array<[Acres, number]>) {
          const site = makeLotSite({ region, kind, seed, relief: 6 + (seed % 4), acres, elevM: 1800 }), tag = `${region} ${acres}ac ${kind} ${seed}`;
          const sc = makeScene(site, 7 + seed, tag);
          sc.g.money = 600_000;
          sc.query = pointMemo(sc.query);   // (the plan below and layStarterCompound ask the same points)
          const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth };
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
}
