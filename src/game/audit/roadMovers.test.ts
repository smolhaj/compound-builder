/** The ways of the traffic and the delivery truck on real ground: no building, farmyard, tree or water in them (docs/layout/roads147.md). The renderer's own behavior is in game/audit/roadLife.test.ts. */
import { describe, expect, it } from 'vitest';
import type { SiteLayout } from '../../sim/layout';
import { makeLotSite } from '../../sim/lotListing';
import type { RegionId } from '../../sim/regions';
import { CLASSIC, type Site } from '../../sim/site';
import { LONG_TEST_MS } from '../../testTime';
import { buildAuditWorld } from './harness';
import { roadMoverHits, teeWheelGap } from './roadMovers';

const flat = (region: RegionId, layout: SiteLayout | undefined, creek = false): Site => ({ ...CLASSIC, region, creek, layout });
const PLACES: Array<[string, Site, number]> = [
  ['the old map', flat('ozarks', undefined), 7],
  ['the old map, creek', flat('appalachia', undefined, true), 3],
  ['bendL', flat('ozarks', { facing: 'N', road: 'bendL' }), 7],
  ['bendR over a slantwise creek', flat('pnw', { facing: 'W', road: 'bendR', creek: 'diagL' }, true), 8],
  ['cornerL', flat('hill_country', { facing: 'S', road: 'cornerL' }), 5],
  ['cornerR', flat('plains', { facing: 'N', road: 'cornerR' }), 11],
  ['across', flat('new_england', { facing: 'S', road: 'across' }), 5],
  ['teeL', flat('plains', { facing: 'N', road: 'teeL' }), 23],
  ['teeR', flat('ozarks', { facing: 'W', road: 'teeR' }), 9],
  ['deadL', flat('north_woods', { facing: 'E', road: 'deadL' }), 4],
  ['deadR', flat('ozarks', { facing: 'N', road: 'deadR' }), 7],
  ['deadL, creek along the front', flat('appalachia', { facing: 'W', road: 'deadL', creek: 'front' }, true), 3],
  ['a mountain plateau, road south', makeLotSite({ kind: 'plateau', seed: 14, layout: { facing: 'S' } }), 2],
  ['a mountain bend, road west', makeLotSite({ kind: 'river_bend', seed: 4, layout: { facing: 'W' } }), 3],
];
/** Defects of the ground itself, each with its line in docs/BACKLOG.md (Roads 147). */
const KNOWN: Record<string, string> = { 'a mountain bend, road west': 'a step in the road at (70.' };   // the lip where the bridge beside the gate meets a 40 percent profile
describe('what drives the county road', () => {
  for (const [name, site, seed] of PLACES) it(`${name}: a clear way for the traffic and the truck`, { timeout: LONG_TEST_MS }, () => {
    const w = buildAuditWorld(site, seed, 'bare').world, by = new Map<string, string>();
    for (const h of roadMoverHits(w)) if (!by.has(h.what)) by.set(h.what, `${h.what} at (${h.x.toFixed(1)}, ${h.z.toFixed(1)}) ${h.detail}`);
    const [wayIn] = w.truck.ways(), stop = wayIn[wayIn.length - 1], [gx, gz] = w.access.drive[0];
    expect(Math.min(Math.hypot(stop[0] - gx, stop[1] - gz), stop[0] < gx ? 0 : Infinity), 'the truck gets to the mouth of the drive at the least').toBeLessThan(2);
    expect([...by.values()].filter(v => !KNOWN[name] || !v.startsWith(KNOWN[name]))).toEqual([]);
  });
  it('a rig and a car keep their wheels on the road round the corner of a T', { timeout: LONG_TEST_MS }, () => {
    for (const [name, site, seed] of PLACES.filter(p => p[0].startsWith('tee'))) {
      const w = buildAuditWorld(site, seed, 'bare').world;
      expect(teeWheelGap(w, 3), `${name}: 60 ft rig`).toBeLessThan(0.05); expect(teeWheelGap(w, 0.8), `${name}: car`).toBeLessThan(0.05);
    }
  });
});
