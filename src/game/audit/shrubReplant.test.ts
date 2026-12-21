/** A fence line drawn through bank willows after they were planted clears them (cheap shrub replant, no woods replant); shrubs keep off trunks. */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { CLASSIC } from '../../sim/site';
import { planRun } from '../../sim/perimeter';
import { trunkRadius } from '../parcel/shrubClear';

describe('shrubs', () => {
  const a = buildAuditWorld({ ...CLASSIC, region: 'ozarks' }, 3, 'bare');
  const world = a.world;
  const willows = () => world.lowCover.filter(o => o.h === 0.5);
  it('there are bank willows to test with', () => { expect(willows().length).toBeGreaterThan(0); });
  it('keep clear of every tree trunk', () => {
    for (const o of world.lowCover.filter(c => c.h !== 0.12)) for (const t of world.treeSpecs) {   // (rocks may lean on a trunk)
      if (Math.abs(t.x - o.x) > 2 || Math.abs(t.z - o.z) > 2) continue;
      expect(Math.hypot(t.x - o.x, t.z - o.z), `lowCover at ${o.x.toFixed(1)},${o.z.toFixed(1)} against a trunk`).toBeGreaterThan(trunkRadius(t.scale));
    }
  });
  it('are replanted off a fence line that moves onto them (same run id)', () => {
    const w = willows()[0];
    const run = planRun(a.g, 'stone_wall', [[w.x - 6, w.z + 8], [w.x - 5, w.z + 8]], []);
    run.done = run.hours; run.supplied = true; run.finishedAt = 0;
    world.syncPerimeter(a.g.perimeter, 0);   // (the first sight of the id replants everything)
    run.pts = [[w.x - 3, w.z], [w.x + 3, w.z]];   // the line is drawn through the clump
    world.syncPerimeter(a.g.perimeter, 0);
    const bad = world.lowCover.filter(o => o.h === 0.5 && world.onPerimeterLine(o.x, o.z, 0.6));
    expect(bad.map(o => `${o.x.toFixed(1)},${o.z.toFixed(1)}`)).toEqual([]);
  });
});
