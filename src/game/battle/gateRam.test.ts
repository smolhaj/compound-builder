import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { newGame, type GameState } from '../../sim/state';
import { planBattle } from '../../sim/battle';
import type { BattleEvent } from '../../sim/battleTypes';
import { planRun, type Pt } from '../../sim/perimeter';
import { autoRoadGates } from '../../sim/roadGate';
import { parcelFor, roadPlanOf } from '../../sim/roadState';
import { pickCamp } from '../parcel/campSpot';
import type { Facing } from '../../sim/compass';
import type { RoadLay } from '../../sim/layout';
import { LONG_TEST_MS } from '../../testTime';

vi.mock('../buildkit/materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));
vi.resetModules();   // (as game/fx/gateRig.test.ts: this file's own copies, with plain materials)
afterAll(() => { vi.resetModules(); });
const { buildRun } = await import('../perimeter/perimeterGeometry');
const { GateRig, LeafSink } = await import('../fx/gateRig');
const { InvasionFx, NOSE, TRUCK_HALF } = await import('./InvasionFx');

function lot(facing: Facing, road: RoadLay | undefined, seed: number): { g: GameState; drive: Pt[] } {
  const g = newGame(seed, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down', difficulty: 'hardcore' });
  g.site.layout = { facing, ...(road ? { road } : {}) }; g.site.region = (['upper_midwest', 'plains', 'hill_country'] as const)[seed % 3];
  const c = pickCamp(parcelFor(g.site, g.seed), g.site.home), h = 10, drive = roadPlanOf(g).pts.map(p => [p.x, p.z] as Pt);
  g.structures.push({ id: 'house', kind: 'farmhouse', x: c.x, z: c.z, rot: 0, stage: 99, done: 0, supplied: true, finishedAt: 0 });
  const pts: Pt[] = [[c.x - h, c.z - h], [c.x + h, c.z - h], [c.x + h, c.z + h], [c.x - h, c.z + h], [c.x - h, c.z - h]];
  const r = planRun(g, 'concrete_wall', pts, autoRoadGates('concrete_wall', pts, [], drive).gates);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
  g.clock.t = Math.floor(g.disaster.hitAt + 60) + 0.5;
  return { g, drive };
}

describe('a truck through the gate', () => {
  it('drives up the drive, goes in square through the opening, and the leaves are thrown in ahead of it', { timeout: LONG_TEST_MS }, () => {
    let seen = 0;
    const bad: string[] = [];
    for (const [i, [facing, road]] of ([['E', undefined], ['S', 'across'], ['W', 'deadR'], ['N', 'bendL'], ['S', 'cornerR'], ['W', undefined]] as Array<[Facing, RoadLay | undefined]>).entries()) {
      const { g, drive } = lot(facing, road, 7 + i), run = g.perimeter[0], name = `${facing} ${road ?? 'straight'}`;
      let ram: Extract<BattleEvent, { kind: 'ram' }> | undefined;
      for (let k = 0; k < 40 && !ram; k++) ram = planBattle(g, 10, 60 + k, { kind: 'gang', temper: 'savage', organized: true, terrain: false, means: { truck: true, satchels: 0 } }).events.find((e): e is Extract<BattleEvent, { kind: 'ram' }> => e.kind === 'ram' && e.ok !== false);
      if (!ram) continue;
      seen++;
      if (!ram.gate) { bad.push(`${name}: a concrete wall is not weaker than its gate, yet it went for the wall`); continue; }
      const sink = new LeafSink(), rig = new GateRig(), scene = new THREE.Scene(), fxGroup = new THREE.Group();
      const wall = buildRun(run, () => 0, g.clock.t, undefined, { rig: sink, drive });
      scene.add(wall, fxGroup); rig.attach(wall); rig.set(1);
      const near = rig.frames().filter(f => f.userData.leaf.kind === 'swing' && Math.hypot(f.position.x - ram!.x, f.position.z - ram!.z) < ram!.gate! / 2 + 0.2);
      expect(near.length, name).toBeGreaterThan(0);
      const fx = new InvasionFx(fxGroup, { ground: () => 0, puff: () => {}, flash: () => {}, boom: () => {}, shake: () => {}, gap: () => {}, knock: q => rig.knock(q) });
      fx.onEvent(ram);
      const truck = fxGroup.children[0], shut = near.map(f => f.rotation.y);
      // the run in: on the drive or the road until it lines up, and no bar of a shut leaf inside its nose
      const step = 1 / 30;
      // the wall's own direction at the gate, and which way is in
      const h = g.structures[0], vert = Math.abs(ram.x - h.x) > Math.abs(ram.z - h.z), ux = vert ? 0 : 1, uz = vert ? 1 : 0, ix = vert ? Math.sign(h.x - ram.x) : 0, iz = vert ? 0 : Math.sign(h.z - ram.z);
      for (let t = 0; t < ram.secs + 1; t += step) {
        fx.update(step);
        const past = (truck.position.x - ram.x) * ix + (truck.position.z - ram.z) * iz + NOSE;
        if (past > 0.13 && near.some((f, j) => Math.abs(Math.atan2(Math.sin(f.rotation.y - shut[j]), Math.cos(f.rotation.y - shut[j]))) < 0.9)) { bad.push(`${name}: the nose is ${past.toFixed(2)} in and a leaf is still shut`); break; }
      }
      const side = Math.abs((truck.position.x - ram.x) * ux + (truck.position.z - ram.z) * uz), into = Math.sin(truck.rotation.y) * ix + Math.cos(truck.rotation.y) * iz;
      if (side + TRUCK_HALF > ram.gate / 2 + 0.02) bad.push(`${name}: the truck stands ${side.toFixed(2)} off the middle of a ${ram.gate} opening`);
      if (into < Math.cos(0.3)) bad.push(`${name}: the truck points ${(Math.acos(into) * 180 / Math.PI).toFixed(0)} degrees off the way in`);
      near.forEach((f, j) => { const turn = Math.abs(Math.atan2(Math.sin(f.rotation.y - shut[j]), Math.cos(f.rotation.y - shut[j]))); if (turn < 1.1) bad.push(`${name}: a leaf has only swung ${(turn * 180 / Math.PI).toFixed(0)} degrees`); });
      // a rebuild of the wall (the gap is cut) does not shut them again
      rig.set(1); for (const [j, f] of near.entries()) expect(Math.abs(Math.sin((f.rotation.y - shut[j]) / 2)), name).toBeGreaterThan(0.4);
      fx.end();
    }
    expect(bad).toEqual([]);
    expect(seen).toBeGreaterThanOrEqual(4);
  });
});
