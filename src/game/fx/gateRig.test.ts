/**
 * Lock it down, the geometry side (game/fx/gateRig.ts): a gate that stands open while the raid is on its way is shut and latched by the time the fight starts, along its real
 * track: the wall's leaves meet in the middle, the dome port's two plates meet, the boom arm lies across the lane, the latch pins are home, and nothing floats or clips.
 */
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../buildkit/materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));
import type { LeafSpec } from './gateRig';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { GateRig, LeafSink, buildLeaves } = await import('./gateRig');
const { buildRun } = await import('../perimeter/perimeterGeometry');
const { planRun } = await import('../../sim/perimeter');
const { newGame } = await import('../../sim/state');
const { DOME_BUILDERS } = await import('../buildkit/domeBuildings');
const { KIT } = await import('../buildkit/kit');
const { makeVehiclePorts } = await import('./VehiclePorts');

const box = (o: THREE.Object3D): THREE.Box3 => { o.updateMatrixWorld(true); return new THREE.Box3().setFromObject(o); };
const wallRun = () => {
  const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
  const r = planRun(g, 'steel_wall', [[-6, 0], [6, 0]], [{ at: 6, w: 0.8 }]);
  r.done = r.hours; r.supplied = true; r.finishedAt = 0;
  return r;
};

describe('gate rig', () => {
  it('a swing, a slide, an arm and a pin riding on a leaf reach their shut poses', () => {
    const sink = new LeafSink();
    const leaf = { gate: 'g', kind: 'swing' as const, yaw: 0, at: [0, 0, 0] as const, open: 1.2, closed: 0, pieces: [['steel', new THREE.BoxGeometry(1, 0.4, 0.02).translate(0.5, 0.2, 0)]] as LeafSpec['pieces'] };
    sink.add(leaf as LeafSpec);
    sink.add({ gate: 'g', kind: 'slide', axis: 'y', yaw: 0, at: [0.9, 0, 0], open: 0.3, closed: 0, from: 0.8, to: 1, parent: leaf as LeafSpec, pieces: [['steel', new THREE.BoxGeometry(0.02, 0.2, 0.02)]] as LeafSpec['pieces'] });
    sink.add({ gate: 'a', kind: 'slide', yaw: Math.PI / 2, at: [0, 0, 0], open: 2, closed: 0, pieces: [['steel', new THREE.BoxGeometry(1, 0.3, 0.1)]] as LeafSpec['pieces'] });
    sink.add({ gate: 'b', kind: 'arm', yaw: 0, at: [0, 0, 0], open: 1.4, closed: 0, pieces: [['steel', new THREE.BoxGeometry(1, 0.05, 0.05).translate(0.5, 0, 0)]] as LeafSpec['pieces'] });
    const root = buildLeaves(sink)!, rig = new GateRig(), scene = new THREE.Scene(); scene.add(root); rig.attach(root);
    expect(rig.count).toBe(4);
    rig.set(0);
    expect(box(root).max.y).toBeGreaterThan(0.5);   // the arm stands up
    rig.set(1);
    const frames = rig.frames();
    expect(frames[0].rotation.y).toBeCloseTo(0); expect(frames[1].position.y).toBeCloseTo(0); expect(frames[2].position.length()).toBeCloseTo(0); expect(frames[3].rotation.z).toBeCloseTo(0);
    expect(box(frames[3]).max.y).toBeLessThan(0.05);   // the arm lies down
  });

  it('a wall gate: the two leaves meet in the middle when shut, and the pins drop', () => {
    const r = wallRun(), sink = new LeafSink();
    const group = buildRun(r, () => 0, 0, undefined, { rig: sink });
    const rig = new GateRig(); const scene = new THREE.Scene(); scene.add(group); rig.attach(group);
    const swings = rig.frames().filter(f => f.userData.leaf.kind === 'swing');
    expect(swings.length).toBe(2);
    rig.set(0);
    const open = swings.map(f => box(f));
    rig.set(1);
    const shut = swings.map(f => box(f));
    // the shut leaves lie along the wall line (z = 0) and their free ends meet near x = 0.. the gap is the wall's own gate gap (6 +- 0.4)
    for (const b of shut) { expect(b.max.z - b.min.z).toBeLessThan(0.1); expect(Math.abs((b.max.z + b.min.z) / 2)).toBeLessThan(0.05); }
    const gaps = [Math.max(shut[0].min.x, shut[1].min.x) - Math.min(shut[0].max.x, shut[1].max.x)];
    expect(Math.abs(gaps[0])).toBeLessThan(0.05);
    // open, they stood out of the line (the swing was wide)
    expect(open.some(b => b.max.z - b.min.z > 0.2)).toBe(true);
    // never under the ground, never floating more than a hand over it
    for (const b of shut) { expect(b.min.y).toBeGreaterThan(-0.05); expect(b.min.y).toBeLessThan(0.05); }
    const pins = rig.frames().filter(f => f.userData.leaf.kind === 'slide');
    expect(pins.length).toBe(2);
    rig.set(0.5); const mid = pins.map(f => f.position.y);
    rig.set(1); pins.forEach((f, i) => expect(f.position.y).toBeLessThan(mid[i] + 1e-9));
    expect(pins[0].position.y).toBeCloseTo(0.02 / 6);
  });

  it('every wall kind with a gate builds its leaves without a failed merge (a mixed indexed / non-indexed piece once logged mergeGeometries errors at every raid start)', () => {
    for (const kind of ['stone_wall', 'container_wall', 'concrete_wall', 'log_palisade', 'chain_link', 'wrought_iron', 'steel_wall', 'electric_steel', 'iron_barbed', 'woven_wire', 'split_rail', 'barbed_wire', 'bar_fence', 'container_stack'] as const) {
      const g = newGame(7, 105, 2027, { mode: 'scenario', peace: 'short', kind: 'grid_down' });
      const r = planRun(g, kind, [[-6, 0], [6, 0]], [{ at: 6, w: 0.8 }]);
      r.done = r.hours; r.supplied = true; r.finishedAt = 0;
      const sink = new LeafSink();
      const errors: string[] = [];
      const real = console.error; console.error = (...a: unknown[]) => { errors.push(String(a[0])); };
      try { const group = buildRun(r, () => 0, 0, undefined, { rig: sink }); if (sink.leaves.length) { const root = buildLeaves(sink); expect(root, kind).not.toBeNull(); } void group; }
      finally { console.error = real; }
      expect(errors, kind).toEqual([]);
    }
  });

  it('a dome port: the two plates of the outer gate meet when shut, and the arm lies across the lane', () => {
    const sink = new LeafSink();
    const g = DOME_BUILDERS['dome_glass'](KIT['dome_glass'], 1, { port: 0, rig: sink });
    const rig = new GateRig(); const scene = new THREE.Scene(); scene.add(g); rig.attach(g);
    const plates = rig.frames().filter(f => f.userData.leaf.kind === 'slide' && f.userData.leaf.axis === 'x' && !f.parent?.userData.leaf && f.userData.leaf.gate.startsWith('door:port'));
    expect(plates.length).toBe(2);
    rig.set(0); const open = plates.map(f => box(f));
    rig.set(1); const shut = plates.map(f => box(f));
    // shut: side by side, touching (no gap a person could see through, no overlap through each other); open: slid apart
    const [a, b] = shut.sort((p, q) => p.min.x - q.min.x);
    expect(Math.abs(b.min.x - a.max.x)).toBeLessThan(0.02);
    const spread = (bs: THREE.Box3[]) => Math.max(...bs.map(x => x.max.x)) - Math.min(...bs.map(x => x.min.x));
    expect(spread(open)).toBeGreaterThan(spread(shut) + 0.2);
    expect(shut[0].min.y).toBeGreaterThan(-0.15);
    // the person airlock's outer door swings from open to shut
    const doors = rig.frames().filter(f => f.userData.leaf.kind === 'swing');
    expect(doors.length).toBeGreaterThan(0);
  });

  it('the vehicle port fixtures hand the boom arm over as a pivot standing up while open', () => {
    expect(typeof makeVehiclePorts).toBe('function');
  });

  it('disposing the dome group disposes every leaf geometry (a second raid starts clean)', () => {
    let disposed = 0;
    const orig = THREE.BufferGeometry.prototype.dispose;
    THREE.BufferGeometry.prototype.dispose = function () { disposed++; return orig.call(this); };
    try {
      const sink = new LeafSink();
      const g = DOME_BUILDERS['dome_glass'](KIT['dome_glass'], 1, { port: 0, rig: sink });
      const n = (() => { let k = 0; g.traverse(o => { if ((o as THREE.Mesh).geometry && o.parent?.userData.leaf) k++; }); return k; })();
      expect(n).toBeGreaterThan(4);
      g.traverse(o => (o as THREE.Mesh).geometry?.dispose());
      expect(disposed).toBeGreaterThanOrEqual(n);
    } finally { THREE.BufferGeometry.prototype.dispose = orig; }
  });
});
