/** What the woods and the shrubs keep between replants (`_treeGround`, `_shrubSites`) never shows: after every kind of change the world stands as if it had planned the land from nothing. */
import { describe, expect, it } from 'vitest';
import { LONG_TEST_MS } from '../../testTime';
import { makeLotSite } from '../../sim/lotListing';
import { planRun } from '../../sim/perimeter';
import { CLASSIC, type Site } from '../../sim/site';
import type { HomesteadWorld } from '../HomesteadWorld';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import { buildAuditWorld } from './harness';

interface Inner { _plant(q: string): void; _quality: string; _shrubSites: unknown; _treeGround: { land: string }; _treeById: Map<number, unknown> }
const look = (w: HomesteadWorld): string => JSON.stringify([w.treeSpecs, [...(w as unknown as Inner)._treeById.entries()], w.lowCover]);

const places: Array<[string, Site, number, 'low' | 'medium']> = [
  ['ozarks classic', { ...CLASSIC, region: 'ozarks' }, 3, 'medium'],
  ['pnw hillside', makeLotSite({ region: 'pnw', kind: 'hillside', relief: 9, seed: 13, creek: true }), 5, 'low'],
];

describe('a replant from memory', () => {
  for (const [label, site, seed, q] of places) it(label, { timeout: LONG_TEST_MS }, () => {
    const a = buildAuditWorld(site, seed, 'bare', 1, q), w = a.world, i = w as unknown as Inner;
    let last = look(w), moved = 0;
    const check = (what: string, moves = true) => {
      i._plant(i._quality);
      const kept = look(w);
      i._shrubSites = null; i._treeGround = { ...i._treeGround, land: '-' };
      i._plant(i._quality);
      expect(look(w) === kept, what).toBe(true);   // (not toBe on the text: a failure would print megabytes)
      if (moves) { expect(kept === last, `${what} changes the woods`).toBe(false); moved++; }
      last = kept;
    };
    check('as built', false);
    const t = w.treeSpecs[Math.floor(w.treeSpecs.length / 2)];
    w.addStructure({ id: 'cache_barn', kind: 'barn', x: Math.round(t.x), z: Math.round(t.z), rot: 0 }); check('a barn on a tree');
    w.syncStructures([]); check('the barn gone', false);
    const u = w.treeSpecs.find(q => q.x > 4 && q.x < PARCEL_SIZE - 4 && q.z > 4 && q.z < PARCEL_SIZE - 4 && Math.hypot(q.x - t.x, q.z - t.z) > 12)!;
    const run = planRun(a.g, 'stone_wall', [[u.x - 5, u.z], [u.x + 5, u.z]], []);
    run.done = run.hours; run.supplied = true; run.finishedAt = 0;
    w.syncPerimeter(a.g.perimeter, 0); check('a wall through the woods');
    w.setOwnedLand([{ x0: PARCEL_SIZE, z0: 0, x1: PARCEL_SIZE * 2, z1: PARCEL_SIZE }]); check('the next forty bought');
    w.setOwnedLand([]); check('and sold');
    w.setQuality(q === 'low' ? 'high' : 'low'); check('another tier');
    w.setQuality(q); check('and back');
    expect(moved).toBe(6);
  });
});
