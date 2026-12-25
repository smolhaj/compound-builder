import { describe, expect, it } from 'vitest';
import { CLASSIC } from '../../sim/site';
import type { SiteLayout } from '../../sim/layout';
import type { RegionId } from '../../sim/regions';
import { PARCEL_SIZE, ParcelTerrain } from '../parcel/parcelTerrain';
import { countyRoad } from './countyRoad';
import { QUARTER, nearFarmland, surveyGrid, type FarmCtx } from './nearFarmland';

const ctx = (region: RegionId, layout: SiteLayout, seed = 11, owned: FarmCtx['owned'] = []): FarmCtx => ({
  parcel: new ParcelTerrain(seed, { creek: false, region, layout, home: CLASSIC.home }), county: countyRoad(region, seed, layout), home: CLASSIC.home, owned, farms: [{ x: 120, z: 20 }], noise: () => 0.5,
});

describe('the farmland round the place', () => {
  it('comes up to the line and across the road, and stays off the place, the roads, the farmyards and bought land', () => {
    const c = ctx('plains', { road: 'cornerR' });
    expect(nearFarmland(c, 90, 30, 0)).toBe(1); expect(nearFarmland(c, -10, 30, 0)).toBe(1);
    expect(nearFarmland(c, 30, 30, 0)).toBe(0); expect(nearFarmland(c, c.county.x(30), 30, 0)).toBe(0);
    expect(nearFarmland(c, 30, c.county.side!.z(30), 0)).toBe(0);
    expect(nearFarmland(c, 30, 68.8, 0), 'the strip along the second road').toBe(0);
    expect(nearFarmland(c, 120, 20, 0)).toBe(0); expect(nearFarmland(c, 90, 30, 0.8)).toBe(0);
    expect(nearFarmland({ ...c, owned: [{ x0: 0, z0: -67, x1: 67, z1: 0 }] }, 30, -30, 0)).toBe(0); expect(nearFarmland(c, 30, -30, 0)).toBe(1);
    expect(nearFarmland(c, 90 + 600, 30, 0)).toBe(0);
  });
  it('no crops in the desert or the North Woods', () => {
    for (const r of ['desert', 'north_woods'] as RegionId[]) expect(nearFarmland(ctx(r, {}), 90, 30, 0)).toBe(0);
  });
  it('the section line lies on the road; the home quarter is never the pivot one', () => {
    for (const seed of [1, 11, 40, 999]) {
      const county = countyRoad('plains', seed, { road: 'cornerL' }), g = surveyGrid({ county, home: CLASSIC.home }, seed);
      const line = (v: number, o: number) => { const f = (((v - o) / QUARTER) % 1 + 1) % 1; return Math.min(f, 1 - f) * QUARTER; };
      expect(line(county.x(PARCEL_SIZE / 2), g.origin[0])).toBeLessThan(0.01); expect(line(county.side!.z(30), g.origin[1])).toBeLessThan(0.01);
      const cell = (x: number, z: number) => [Math.floor((x - g.origin[0]) / QUARTER), Math.floor((z - g.origin[1]) / QUARTER)];
      expect(cell(33, 33)).toEqual(g.home); expect(cell(90, 33)).toEqual(g.pivot);
    }
  });
});
