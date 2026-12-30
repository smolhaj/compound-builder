/**
 * The starter planner's quick search (spots scored first and judged from the best down, `sound` verdicts shared, searches remembered under `SiteQuery.rev`):
 * the same plan as judging every spot with every rule, and nothing remembered survives a change of anything the plan reads.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../testTime';
import { REGION_LOTS } from './lotListing';
import type { LotKind } from './lots';
import type { RegionId } from './regions';
import { forgetStarterPlans, planStarter, spotStats } from './starterCompound';
import { geoOf, sceneOf } from './starterPlanKit';
import type { SiteQuery } from '../game/buildkit/kit';

beforeEach(() => forgetStarterPlans());

describe('the quick search against judging every spot', () => {
  const lots: Array<[RegionId, LotKind | null, number]> = [];
  for (const region of Object.keys(REGION_LOTS) as RegionId[]) (Object.keys(REGION_LOTS[region]?.kinds ?? {}) as LotKind[]).forEach((k, i) => { if (i % 5 === 0) lots.push([region, k, 1 + i % 2]); });
  for (const region of ['ozarks', 'plains', 'desert'] as RegionId[]) lots.push([region, null, 2]);
  for (const [region, kind, seed] of lots) {
    it(`${region} ${kind ?? 'classic'} ${seed}`, { timeout: LONG_TEST_MS }, () => {
      const sc = sceneOf(region, kind, seed), geo = geoOf(sc);
      const full = planStarter(sc.g, { query: sc.query, geo, exhaustive: true });
      forgetStarterPlans();
      const quick = planStarter(sc.g, { query: sc.query, geo });
      expect(quick).toEqual(full);
      // the second call (the chosen site is remembered) says what the first said
      expect(planStarter(sc.g, { query: sc.query, geo })).toEqual(quick);
      // and the same with the searches remembered: cold, then answered from memory
      const query: SiteQuery = { ...sc.query, rev: () => sc.label };
      forgetStarterPlans();
      expect(planStarter(sc.g, { query, geo })).toEqual(full);
      const run = spotStats.run;
      expect(planStarter(sc.g, { query, geo })).toEqual(full);
      expect(spotStats.run, 'nothing is searched twice').toBe(run);
    });
  }
});
