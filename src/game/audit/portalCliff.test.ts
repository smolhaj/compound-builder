/**
 * A rock tunnel's portal and the rock wall strip of the face it is driven into (owner, 2026-12: "the tunnel portal looks partly cut off"). The headwall is the face where
 * the tunnel enters: no strip of CliffWalls may run through its footprint, and the bore the game plans enters the face square, not along it.
 */
import { describe, expect, it } from 'vitest';
import { buildAuditWorld } from './harness';
import { makeLotSite } from '../../sim/lotListing';
import { planRun, type PerimeterRun } from '../../sim/perimeter';
import { boreTo } from '../../sim/terrainState';
import { PORTAL_MIN_COS, portalSquareness } from '../../sim/terrain';
import { HEADWALL, portalBoxes, inPortalBox } from '../terrain/portalCuts';

const lotSite = () => makeLotSite({ kind: 'hillside', seed: 3, acres: 40, relief: 9, region: 'pnw', cutbank: true, elevM: 600 });

function stripVerticesInHeadwalls(w: ReturnType<typeof buildAuditWorld>['world'], runs: readonly PerimeterRun[]): string[] {
  const boxes = portalBoxes(runs, HEADWALL), pos = w.cliffs.mesh?.geometry.getAttribute('position');
  const bad: string[] = [];
  if (!pos) return bad;
  for (let i = 0; i < pos.count; i++) for (const bx of boxes) if (inPortalBox(bx, pos.getX(i), pos.getZ(i))) { bad.push(`${pos.getX(i).toFixed(2)},${pos.getZ(i).toFixed(2)} in the headwall at ${bx.x.toFixed(1)},${bx.z.toFixed(1)}`); break; }
  return bad;
}

describe('rock tunnel portals and the cliff wall strip', () => {
  it('the planned bore enters the face square at both ends and no wall strip runs through either headwall', { timeout: 300_000 }, () => {
    const a = buildAuditWorld(lotSite(), 7, 'bare', 1, 'medium');
    const bore = boreTo(a.g, a.camp, 45);
    expect(bore, 'the lot has a bore').not.toBeNull();
    const h = (x: number, z: number) => a.world.parcel.natural(x, z).h;
    const [p, q] = [bore!.a, bore!.b];
    expect(portalSquareness(h, p[0], p[1], q[0] - p[0], q[1] - p[1]), 'square at the first end').toBeGreaterThanOrEqual(PORTAL_MIN_COS);
    expect(portalSquareness(h, q[0], q[1], p[0] - q[0], p[1] - q[1]), 'square at the second end').toBeGreaterThanOrEqual(PORTAL_MIN_COS);
    planRun(a.g, 'rock_tunnel', [p, q], []);
    for (const r of a.g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
    a.world.syncPerimeter(a.g.perimeter, a.g.clock.t);
    expect(stripVerticesInHeadwalls(a.world, a.g.perimeter)).toEqual([]);
  });

  it('even a bore laid along the face (an oblique portal) has the strip cut out of its headwall', { timeout: 300_000 }, () => {
    const a = buildAuditWorld(lotSite(), 7, 'bare', 1, 'medium');
    // the line the old search chose: it runs nearly along the foot of the face
    planRun(a.g, 'rock_tunnel', [[28, 18], [12, 54]], []);
    for (const r of a.g.perimeter) { r.done = r.hours; r.supplied = true; r.finishedAt = 0; }
    const before = a.world.cliffs.mesh?.geometry.getAttribute('position')?.count ?? 0;
    a.world.syncPerimeter(a.g.perimeter, a.g.clock.t);
    const after = a.world.cliffs.mesh?.geometry.getAttribute('position')?.count ?? 0;
    expect(after, 'the strip lost the segments over the portals').toBeLessThan(before);
    expect(stripVerticesInHeadwalls(a.world, a.g.perimeter)).toEqual([]);
  });
});
