/**
 * Placement sweep, world half (claude/place100): the real HomesteadWorld on a grown place (late-game compound, the classic forty and steep lots) checked for the
 * things only the planted world holds: trees inside crop blocks, in open water, on the drive or the county road, and people, animals and the camp's props in water.
 * The scene half (placementSweepCases.ts) covers roads, bridges, pads, porches, cliffs and walls on many more places without building meshes.
 */
import { creekDist } from '../../sim/creekLine';
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import { buildAuditWorld } from './harness';
import { CLASSIC, listings, ANY_WISH } from '../../sim/site';
import { makeLotSite } from '../../sim/lotListing';
import { KIT, footprint } from '../buildkit/kit';
import { strayThings } from './worldAudit';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import { ROAD_W } from '../region/countyRoad';
import type { Site } from '../../sim/site';

const CROP = /^(garden|field|orchard|terrace_|pasture)/;
const places: Array<[string, Site, number]> = [
  ['ozarks classic', { ...CLASSIC, region: 'ozarks' }, 7],
  ['plains creek', listings(3, 'plains', ANY_WISH, 3, 5_000_000)[2], 3],
  ['pnw hillside lot', makeLotSite({ region: 'pnw', kind: 'hillside', relief: 9, seed: 13, creek: true }), 5],
  ['mountain_west bench lot', makeLotSite({ region: 'mountain_west', kind: 'bench', relief: 8, seed: 8 }), 6],
];

describe('world sweep: a grown place, planted', () => {
  for (const [label, site, seed] of places) {
    it(label, { timeout: LONG_TEST_MS }, () => {
      const a = buildAuditWorld(site, seed, 'built', 1, 'medium', true, [['field', 20, 6], ['orchard', -20, 10], ['garden', 8, -14], ['pond', 16, 20]]);
      const { world, g } = a;
      const crops = g.structures.filter(s => !s.unplaced && KIT[s.kind] && CROP.test(s.kind)).map(s => ({ s, r: footprint(KIT[s.kind], s.x, s.z, s.rot, false) }));
      const bad: string[] = [];
      let nCrop = 0, nWet = 0, nRoad = 0;
      for (const t of world.treeSpecs) {
        if (crops.some(c => t.x > c.r.x0 && t.x < c.r.x1 && t.z > c.r.z0 && t.z < c.r.z1)) nCrop++;
        if (world.parcel.isCreek(t.x, t.z) && (!!world.parcel.lakeY || creekDist(world.parcel.creek, t.x, t.z) < world.parcel.creek.halfWidth)) nWet++;
        if (t.x > -2 && t.x < PARCEL_SIZE + 2 && (world.onAccess(t.x, t.z, 0) || Math.abs(t.x - world.county.x(t.z)) < ROAD_W / 2)) nRoad++;
      }
      if (nCrop) bad.push(`${nCrop} trees inside a crop block`);
      if (nWet) bad.push(`${nWet} trees in open water`);
      if (nRoad) bad.push(`${nRoad} trees on the drive or the county road`);
      for (const s of strayThings(world, PARCEL_SIZE)) bad.push(`${s.what} ${s.id}`);
      expect(bad).toEqual([]);
    });
  }
});
