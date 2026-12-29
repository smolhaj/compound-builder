/** A corner lot's second gate on real ground (docs/DECISIONS.md, "Gate 154"): opened in a built-up place, walked as drawn, and closed up again. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { RegionId } from '../../sim/regions';
import { CLASSIC, HOME_RECT, type Site } from '../../sim/site';
import { LONG_TEST_MS } from '../../testTime';
import { orderSecondGate, secondGateOptions, suggestedSide, closeSecondGate } from '../../sim/secondGate';
import { cutRoadGates, ungatedCrossings } from '../../sim/roadGate';
import { sideRoute } from '../../sim/sideRoad';
import { drivablePrefix } from '../paths/groundMovers';
import { distToLine } from '../region/access';
import { buildAuditWorld, type AuditWorld } from './harness';
import { roadMoverHits } from './roadMovers';

const CASES: Array<[RegionId, 'cornerL' | 'cornerR', 'bare' | 'built', number, 'easy'?]> = [
  ['plains', 'cornerR', 'bare', 7, 'easy'], ['plains', 'cornerL', 'built', 5, 'easy'],
  ['plains', 'cornerL', 'built', 7], ['ozarks', 'cornerR', 'built', 5], ['new_england', 'cornerL', 'bare', 5], ['hill_country', 'cornerR', 'bare', 5], ['mountain_west', 'cornerL', 'bare', 3],
];
/** Half the width of the first drive's gravel at its very end (0.275 is the full drive: a square cut). */
function tipHalfWidth({ world, scene }: AuditWorld): number {
  const pts = world.plan.pts, e = pts[pts.length - 1], v = new THREE.Vector3();
  let w = 0;
  scene.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o.name !== 'drive_ribbon') return;
    const pos = (o.geometry as THREE.BufferGeometry).getAttribute('position');
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); const d = Math.hypot(v.x - e.x, v.z - e.z); if (d < 0.3) { const q = pts[pts.length - 2], l = Math.hypot(e.x - q.x, e.z - q.z), along = ((v.x - e.x) * (e.x - q.x) + (v.z - e.z) * (e.z - q.z)) / l; if (Math.abs(along) < 0.02) w = Math.max(w, d); } }
  });
  return w;
}
describe('the second drive on the ground', () => {
  for (const [region, road, mode, seed, drive] of CASES) it(`${region} ${road} (${mode}${drive ? ', long bends' : ''})`, { timeout: LONG_TEST_MS }, () => {
    const site: Site = { ...CLASSIC, region, acres: 40, home: HOME_RECT[40], creek: false, layout: { facing: 'E', road, ...(drive ? { drive } : {}) } };
    const built = buildAuditWorld(site, seed, mode), { world, g } = built, before = world.groundAt(30, road === 'cornerL' ? 3 : 64), trees = world.treeSpecs.length;
    const tip = tipHalfWidth(built);
    g.money = 1e6;
    const o = secondGateOptions(g), i = suggestedSide(o);
    expect(i, JSON.stringify(o.map(q => q.problem))).toBeGreaterThanOrEqual(0);
    expect(orderSecondGate(g, o[i].x)).toBeNull();
    world.setSecondGate(g.site); expect(world.secondDrive).toBeNull();     // ordered: only the ground is spoken for
    const mid = o[i].plan.plan.pts[6]; expect(world.onAccess(mid.x, mid.z)).toBe(true);
    g.site.entrance2!.due = null; cutRoadGates(g, world.access.drive);
    world.setSecondGate(g.site); world.syncPerimeter(g.perimeter, g.clock.t);
    const plan = o[i].plan.plan;
    expect(world.secondDrive!.pts.length).toBe(plan.pts.length);
    expect(ungatedCrossings(g, world.access.drive)).toEqual([]);
    // the first drive keeps its rounded end, however near it the second one joins (it was cut off square)
    if (mode === 'bare') { expect(tipHalfWidth(built)).toBeCloseTo(tip, 3); expect(tip).toBeLessThan(0.2); }
    // the ground lies at the drive's level all the way, nothing solid stands on it, and every wall lets it through
    const bad: string[] = [];
    for (const p of plan.pts) {
      const deck = plan.structures.some(x => (x.kind === 'bridge' || x.kind === 'bridge1' || x.kind === 'tunnel' || x.kind === 'ford' || x.kind === 'low_water') && p.s > x.s0 - 1 && p.s < x.s1 + 1);
      if (!deck && Math.abs(world.groundAt(p.x, p.z) - p.y) > 0.12) bad.push(`the ground is ${(world.groundAt(p.x, p.z) - p.y).toFixed(2)} off the road at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      if (world.onBuilding(p.x, p.z, 0.28, false)) bad.push(`a building at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      if (world.treeSpecs.some(t => Math.hypot(t.x - p.x, t.z - p.z) < 0.4)) bad.push(`a tree at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
      if (world.walls.blocks(p.x, p.z)) bad.push(`a retaining wall at ${p.x.toFixed(1)},${p.z.toFixed(1)}`);
    }
    expect(bad).toEqual([]);
    // a loaded truck can take it, all the way to the yard, wherever it is no steeper than a truck's limit
    if (mode === 'bare' && drivablePrefix(world.access.drive, world.groundAt, false).ok) { const way = drivablePrefix(sideRoute(o[i].plan, world.plan), world.groundAt, false), end = way.route[way.route.length - 1]; expect(way.ok, `stops at ${end[0].toFixed(1)},${end[1].toFixed(1)} (${plan.maxGradePct} %, ${distToLine(world.access.drive, end[0], end[1]).toFixed(2)} off the first drive, ${JSON.stringify(plan.pts.slice(-14).map(q => [q.x, q.z, q.y, world.groundAt(q.x, q.z)].map(v => +v.toFixed(2))))})`).toBe(true); }
    // (a gate garage or a motor court stands on the first drive by design, and is driven through)
    expect(roadMoverHits(world).filter(h => h.what.startsWith('truck') && !(h.what.includes('building') && distToLine(world.access.drive, h.x, h.z) < 1))).toEqual([]);
    for (let k = 0; k < 20; k++) world.updateRoadLife(0.1, g, 1);
    // and closed up again the ground, the woods and the walls are as they were
    expect(closeSecondGate(g)).toBeNull();
    world.setSecondGate(g.site);
    expect(world.secondDrive).toBeNull(); expect(world.groundAt(30, road === 'cornerL' ? 3 : 64)).toBeCloseTo(before, 6); expect(world.treeSpecs.length).toBe(trees);
    world.dispose();
  });
});
