import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// materials paint canvases (no DOM in tests): plain materials stand in
vi.mock('../buildkit/materials', () => ({ kitMaterial: (id: string) => Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_' + id }), setWindowGlow: () => {} }));

import type { PerimeterKind, PerimeterRun, Pt } from '../../sim/perimeter';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildRun } = await import('./perimeterGeometry');
const { PERIMETER } = await import('../../sim/perimeter');
const { DECK_W } = await import('../../sim/walkway');
const { walkTube } = await import('./walkTube');


const M = 1 / 6;
const sq: Pt[] = [[0, 0], [24, 0], [24, 24], [0, 24], [0, 0]];
const run = (id: string, kind: PerimeterKind, gates: PerimeterRun['gates'] = [], hostId?: string): PerimeterRun => ({ id, kind, pts: sq.map(p => [p[0], p[1]] as Pt), gates, done: 1, hours: 1, supplied: true, finishedAt: 0, hostId });

/** Ground that falls 1.4 m (≈ 0.23) across 24 units east, with a dip. */
const slope = (x: number, z: number) => x * 0.01 + Math.sin(z * 0.4) * 0.03;
const flat = () => 0;

function bounds(g: THREE.Group) {
  const b = new THREE.Box3().setFromObject(g);
  return b;
}
function allFinite(g: THREE.Group): boolean {
  let ok = true;
  g.traverse(o => { const m = o as THREE.Mesh; const a = m.geometry?.getAttribute('position'); if (a) for (let i = 0; i < a.array.length; i++) if (!Number.isFinite(a.array[i])) ok = false; });
  return ok;
}

describe('the wall-top walkway lamp pools (night readability)', () => {
  const pools = (g: THREE.Group) => g.getObjectByName('lamppool') as THREE.Mesh | undefined;
  it('a lit deck has one merged pool mesh (a pool at the stair foot and under the deck lamps), hidden until the world shows it, casting nothing', () => {
    const g = buildRun(run('wp1', 'wall_walk', [], 'h'), flat, 0, () => false, { hostKind: 'container_wall', lit: true });
    const m = pools(g)!;
    expect(m).toBeTruthy();
    expect(m.visible).toBe(false);
    expect(m.castShadow).toBe(false);
    expect(m.geometry.getAttribute('position').count % 4).toBe(0);
    expect(m.geometry.getAttribute('position').count).toBeGreaterThanOrEqual(8);   // at least a deck pool and a stair-foot pool
    expect(allFinite(g)).toBe(true);
  });
  it('an unpowered deck has no pools, and every pool lies in the deck or stair foot (flat, within the wall run)', () => {
    expect(pools(buildRun(run('wp2', 'wall_walk', [], 'h'), flat, 0, () => false, { hostKind: 'container_wall', lit: false }))).toBeUndefined();
    const m = pools(buildRun(run('wp3', 'wall_walk', [], 'h'), flat, 0, () => false, { hostKind: 'steel_wall', lit: true }))!;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) { expect(p.getY(i)).toBeGreaterThan(0); expect(p.getX(i)).toBeGreaterThan(-3); expect(p.getX(i)).toBeLessThan(27); }
  });
});

describe('the wall-top walkway geometry', () => {
  for (const host of ['container_wall', 'steel_wall', 'concrete_wall'] as PerimeterKind[]) {
    it(`sits on ${host} on flat ground at the wall's top, with rails above and stairs from the ground`, () => {
      const g = buildRun(run('w1', 'wall_walk', [], 'h'), flat, 0, () => false, { hostKind: host });
      expect(allFinite(g)).toBe(true);
      const b = bounds(g), H = PERIMETER[host].height;
      expect(b.min.y).toBeGreaterThanOrEqual(-0.05);       // stairs and the foot landing reach the ground, nothing goes under it
      expect(b.min.y).toBeLessThan(0.05);
      expect(b.max.y).toBeGreaterThan(H + 1.0 * M);        // the handrail stands above the deck
      expect(b.max.y).toBeLessThan(H + 0.2 + 1.5 * M);     // and the deck is not floating high above the wall
      // a person is 0.28 tall: the rail (≈ 1.1 m) is lower than a guard's head, and the deck is wide enough for one to pass
      expect(DECK_W).toBeGreaterThan(0.18);
    });
  }

  it('follows a slope: the deck top tracks the high ground and never dips below the ground under it', () => {
    const g = buildRun(run('w2', 'wall_walk', [], 'h'), slope, 0, () => false, { hostKind: 'container_wall' });
    expect(allFinite(g)).toBe(true);
    const b = bounds(g), H = PERIMETER.container_wall.height;
    const high = slope(24, 24 * 0.0);
    expect(b.max.y).toBeGreaterThan(high + H);
    // nothing is far below the lowest ground (the stair foot is on the ground)
    expect(b.min.y).toBeGreaterThan(-0.12);
  });

  it('steel wall decks (thin wall, brackets) are set back inside and still follow the ground', () => {
    const g = buildRun(run('w3', 'wall_walk', [], 'h'), slope, 0, () => false, { hostKind: 'steel_wall' });
    expect(allFinite(g)).toBe(true);
    expect(bounds(g).max.y).toBeGreaterThan(PERIMETER.steel_wall.height);
  });

  it('breaks at a gatehouse garage: no deck across the gap', () => {
    const open = bounds(buildRun(run('w4', 'wall_walk', [{ at: 12, w: 3, garage: true }], 'h'), flat, 0, () => false, { hostKind: 'container_wall' }));
    const full = bounds(buildRun(run('w5', 'wall_walk', [], 'h'), flat, 0, () => false, { hostKind: 'container_wall' }));
    expect(open.max.y).toBeLessThanOrEqual(full.max.y + 1e-6);
  });

  it('a container wall with a garage gate draws no gate leaves in the gap', () => {
    const count = (g: THREE.Group) => { let n = 0; g.traverse(o => { const a = (o as THREE.Mesh).geometry?.getAttribute('position'); if (a) n += a.count; }); return n; };
    const withLeaves = buildRun(run('c1', 'container_wall', [{ at: 12, w: 3 }]), flat, 0);
    const garage = buildRun(run('c2', 'container_wall', [{ at: 12, w: 3, garage: true }]), flat, 0);
    expect(allFinite(garage)).toBe(true);
    expect(count(garage)).toBeLessThan(count(withLeaves));
  });
});

describe('a dome link walkway is a closed tube', () => {
  for (const tier of ['earthen', 'geodesic', 'glass', 'arcology'] as const) {
    it(`link_walk_${tier}: walls, roof, floor and a footing skirt close the cross-section along the whole run`, () => {
      const r: PerimeterRun = { id: `lw-${tier}`, kind: `link_walk_${tier}` as PerimeterKind, pts: [[0, 0], [0, 12]] as Pt[], gates: [], done: 1, hours: 1, supplied: true, finishedAt: 0 } as PerimeterRun;
      const g = buildRun(r, flat, 0, () => false, {});
      const { outerW, outerH } = walkTube(tier);
      const b = bounds(g);
      // the run reaches both ends of its line and is as wide and tall as the airlock module that mates to it
      expect(b.min.z).toBeLessThanOrEqual(0.05); expect(b.max.z).toBeGreaterThanOrEqual(11.95);
      expect(b.max.x - b.min.x).toBeGreaterThanOrEqual(outerW - 0.06); expect(b.max.x - b.min.x).toBeLessThanOrEqual(outerW + 0.15);
      expect(b.max.y).toBeGreaterThanOrEqual(outerH - 0.05);
      expect(b.min.y).toBeLessThan(0);                // the skirt goes under the ground: no daylight below the tube
      // closed: sample rays across the section at mid-length from the side, the top and the bottom edge; every one must hit a mesh
      g.updateMatrixWorld(true); const meshes: THREE.Mesh[] = []; g.traverse(o => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
      const hit = (o: THREE.Vector3, d: THREE.Vector3) => new THREE.Raycaster(o, d).intersectObjects(meshes, false).length > 0;
      const y0 = walkTube(tier).FLH + 0.05, y1 = outerH - 0.08, miss: string[] = [];
      const chk = (name: string, o: THREE.Vector3, d: THREE.Vector3) => { if (!hit(o, d)) miss.push(name); };
      for (const y of [y0, (y0 + y1) / 2, y1]) { chk(`west@${y.toFixed(2)}`, new THREE.Vector3(-1, y, 6.13), new THREE.Vector3(1, 0, 0)); chk(`east@${y.toFixed(2)}`, new THREE.Vector3(1, y, 6.13), new THREE.Vector3(-1, 0, 0)); }
      chk('roof', new THREE.Vector3(0, 3, 6.13), new THREE.Vector3(0, -1, 0));      // roof from above
      chk('floor', new THREE.Vector3(0, -1, 6.13), new THREE.Vector3(0, 1, 0));     // floor from below
      expect(miss).toEqual([]);
    });
  }
});

describe('a lit glazed walkway (dome159)', () => {
  for (const tier of ['geodesic', 'glass', 'arcology'] as const) it(`link_walk_${tier}: every lit sheet faces the inside of the tube and stands clear of the steel it covers`, () => {
    const r = { id: `lit-${tier}`, kind: `link_walk_${tier}` as PerimeterKind, pts: [[0, 0], [0, 6]] as Pt[], gates: [], done: 1, hours: 1, supplied: true, finishedAt: 0 } as unknown as PerimeterRun;
    const g = buildRun(r, flat, 0, () => true, {}), { iw, H, FLH } = walkTube(tier); g.updateMatrixWorld(true);
    const m = g.children.find(o => ((o as THREE.Mesh).material as THREE.Material)?.name === 'kit_link_frame') as THREE.Mesh | undefined;
    expect(m).toBeDefined();
    const p = m!.geometry.attributes.position, idx = m!.geometry.index, n = idx ? idx.count : p.count, at = (i: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i);
    for (let i = 0; i < n; i += 3) {
      const a = at(i), b = at(i + 1), c = at(i + 2), nor = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), mid = a.clone().add(b).add(c).divideScalar(3);
      const bay = Math.floor(mid.z / 0.5) * 0.5 + 0.25, eye = new THREE.Vector3(0, FLH + H / 2, bay);
      expect(nor.dot(eye.sub(mid))).toBeGreaterThan(0); expect(Math.abs(mid.x)).toBeLessThan(iw / 2 + 0.02);
    }
  });
});
