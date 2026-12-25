/**
 * The starter-compound cases of lotsScarp.test.ts, written as a function so the three cases can be split over test files (lotsScarpStarter0/1/2.test.ts): a worker
 * takes one file at a time, so one file holding all three is the longest pole of its chunk. Same cases, same assertions, run once each.
 */
import { creekOff } from './creekLine';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import type { LotKind } from './lots';
import type { Acres } from './site';
import { makeLotSite } from './lotListing';
import { layStarterCompound, makeScene, pointMemo } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, SPUR_GRADE, homeProblem, readout, spurOf } from './siting';
import { terrainSense } from '../game/audit/terrainSense';
import type { RegionId } from './regions';

export const CASES: Array<[LotKind, boolean]> = [['plateau', false], ['ridge', true], ['bench', true]];
export const siteOf = (kind: LotKind, cut: boolean, seed: number, acres: Acres = 40, region: RegionId = 'mountain_west') => makeLotSite({ region, kind, seed, relief: 6 + (seed % 4), acres, elevM: 1800, cutbank: cut });

/** Register the starter-compound case whose index is `shard` modulo `of`. */
export function starterCases(shard: number, of: number): void {
  describe('the starter compound stands at the foot of the wall', { timeout: LONG_TEST_MS * 4 }, () => {
    for (const [kind, cut] of CASES.filter((_, i) => i % of === shard)) {
      it(`${kind}${cut ? ' with a north scarp' : ''}: a sound, sheltered, flat site, reached by the drive, and the laid compound passes terrain sense`, () => {
        let backed = 0, n = 0;
        for (const [acres, region] of [[40, 'mountain_west'], [20, 'appalachia'], [40, 'pnw'], [80, 'mountain_west']] as Array<[Acres, RegionId]>) for (const seed of [1, 2, 3, 4]) {
          const site = siteOf(kind, cut, seed, acres, region), tag = `${region} ${acres}ac ${kind} ${seed}`;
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
          n++; if (r.cliffBack) backed++;
          layStarterCompound(sc);
          expect(terrainSense(sc).map(s => `${tag} | ${s.check} | ${s.detail}`), tag).toEqual([]);
        }
        // the wall behind the house is the point of these lots: most of them put the compound at its foot
        expect(backed / n, `${kind}: share with rock behind`).toBeGreaterThanOrEqual(kind === 'plateau' ? 0.75 : 0.5);
      });
    }
  });
}
