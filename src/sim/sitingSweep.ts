/**
 * The starter proposal on every lot kind (siting.test.ts), written as a function of the region so each region is its own test file (sitingMountainWest.test.ts and
 * the other three): a worker takes one file at a time, and this sweep (about 80 lots, three plans each) was one test and the longest pole of its chunk.
 * Same lots, same assertions, run once each.
 */
import { creekOff } from './creekLine';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { makeLotSite, REGION_LOTS } from './lotListing';
import { makeScene, pointMemo } from './sceneAudit';
import { planStarter } from './starterCompound';
import { Ground, homeProblem, readout, siteScore, spurOf, sunProblem } from './siting';
import type { LotKind } from './lots';
import type { RegionId } from './regions';

/** `lotSeeds` picks which of the two lots per kind this file runs (1 and 2; the half-files `siting<Region>2.test.ts` take 2). */
export function sitingSweep(region: RegionId, lotSeeds: readonly number[] = [1, 2]): void {
  const KIND_SEEDS: Array<[RegionId, LotKind]> = [];
  for (const k of Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]) KIND_SEEDS.push([region, k]);

  describe('the starter proposal on every lot kind', () => {
    it('valid, deterministic, never worse than the old site, never on unsound ground', { timeout: LONG_TEST_MS * 8 }, () => {
      let n = 0;
      for (const [region, kind] of KIND_SEEDS) for (const ls of lotSeeds) {
        const site = makeLotSite({ region, kind, seed: ls * 5 + 1, relief: region === 'north_woods' ? 3 : 8, acres: 40, elevM: 1800 });
        const sc = makeScene(site, 7 + ls, `${region}/${kind}/${ls}`);
        sc.g.money = 600_000;
        sc.query = pointMemo(sc.query);   // (three plans and the checks below ask the same points)
        const geo = { drive: sc.access.drive, center: [sc.camp.x, sc.camp.z] as [number, number], roadGate: [sc.access.gate.x, sc.access.gate.z] as [number, number], creekZ: (x: number) => sc.parcel.creek.zAt(x), creekOff: (x: number, z: number) => creekOff(sc.parcel.creek, x, z), creekHalf: sc.parcel.creek.halfWidth };
        const G = new Ground(sc.query), yard = { x: sc.access.yard.x, z: sc.access.yard.z };
        const old = planStarter(sc.g, { query: sc.query, geo, legacy: true }), now = planStarter(sc.g, { query: sc.query, geo }), again = planStarter(sc.g, { query: sc.query, geo });
        const tag = sc.label;
        expect(JSON.stringify(again.pieces), tag).toBe(JSON.stringify(now.pieces));
        const hn = now.pieces.find(p => p.key === 'home' && !p.later), ho = old.pieces.find(p => p.key === 'home' && !p.later);
        if (hn) {
          expect(homeProblem(G, site.home, hn.x, hn.z, yard), tag).toBeNull();
          if (ho && !homeProblem(G, site.home, ho.x, ho.z, yard)) {
            const s = (p: { x: number; z: number }) => { const sp = spurOf(G, yard, p.x, p.z); return siteScore(readout(G, site.home, p.x, p.z), sp.lenU, sp.maxGrade); };
            expect(s(hn), tag).toBeGreaterThanOrEqual(s(ho) - 1e-9);
          }
          // solar and garden stand in sun
          for (const p of now.pieces.filter(x => !x.later && (x.key === 'solar' || x.key === 'garden'))) expect(sunProblem(G, 42, p.x, p.z), `${tag} ${p.key}`).toBeNull();
        } else expect(now.problem ?? now.pieces.some(p => p.later), tag).toBeTruthy();
        n++;
      }
      expect(n).toBe(KIND_SEEDS.length * lotSeeds.length);
    });
  });
}
