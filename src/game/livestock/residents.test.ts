import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

// materials paint canvases (no DOM in tests): plain materials with the kit's names stand in
vi.mock('../buildkit/materials', () => ({ kitMaterial: (id: string) => Object.assign(new THREE.MeshStandardMaterial(), { name: `kit_${id}` }), setWindowGlow: () => {} }));
import type { Resident } from './residents';
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { buildLayers } = await import('../buildkit/buildings');
const { KIT } = await import('../buildkit/kit');
const { LODS } = await import('./animalKit');
const { modelFor, modelOf } = await import('./animalModels');
const { placeResidents, residentsOf } = await import('./residents');
const { LivestockRenderer, UNIT } = await import('./LivestockRenderer');

/** The oriented box (center, axes, half sizes, height) of a resident, grown to the largest it is drawn (a lying body included in the width). */
function boxOf(r: Resident): { x: number; z: number; f: [number, number]; hl: number; hw: number } {
  const m = modelOf(modelFor(r.kind, 'x')), g = m.build(LODS[2]), b = g.boundingBox!;
  const mid = (b.max.z + b.min.z) / 2 * UNIT, f: [number, number] = [Math.sin(r.rot), Math.cos(r.rot)];
  g.dispose();
  return { x: r.x + f[0] * mid, z: r.z + f[1] * mid, f, hl: (b.max.z - b.min.z) / 2 * UNIT, hw: (b.max.x - b.min.x) / 2 * UNIT * 0.72 };   // (0.72: without the ears)
}
/** How far two boxes overlap (the smallest of the four axes; negative: apart). */
function overlap(a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>): number {
  let least = Infinity;
  for (const [ux, uz] of [a.f, [-a.f[1], a.f[0]], b.f, [-b.f[1], b.f[0]]]) {
    const reach = (q: typeof a) => q.hl * Math.abs(q.f[0] * ux + q.f[1] * uz) + q.hw * Math.abs(-q.f[1] * ux + q.f[0] * uz);
    least = Math.min(least, reach(a) + reach(b) - Math.abs((a.x - b.x) * ux + (a.z - b.z) * uz));
  }
  return least;
}

describe('the animals that belong to a building', () => {
  it('no two stand in each other', () => {
    for (const kind of ['barnyard', 'sheep_barn', 'chicken_coop']) {
      const l = residentsOf(kind), out: string[] = [];
      for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
        if (Math.abs(l[i].y - l[j].y) > 0.03) continue;
        const o = overlap(boxOf(l[i]), boxOf(l[j]));
        if (o > 0.005) out.push(`${kind} ${i} ${l[i].kind} / ${j} ${l[j].kind}: ${(o * 6).toFixed(2)} m`);
      }
      expect(out).toEqual([]);
    }
  });

  it('none stands in a wall, a rail, a post or a trough', () => {
    const v = new THREE.Vector3(), out = new Set<string>();
    for (const kind of ['barnyard', 'sheep_barn', 'chicken_coop']) {
      const g = buildLayers(KIT[kind], 3);
      for (const o of g.children) {
        const m = o as THREE.Mesh, name = (m.material as THREE.Material).name;
        if (/straw|earth|concrete|gravel|decal/.test(name)) continue;        // (bedding and floors they stand on)
        const p = m.geometry.getAttribute('position');
        for (const [i, r] of residentsOf(kind).entries()) {
          const b = boxOf(r), top = r.y + modelOf(modelFor(r.kind, 'x')).withers * UNIT;
          for (let k = 0; k < p.count; k += 3) for (const w of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]]) {
            v.set(0, 0, 0); for (let c = 0; c < 3; c++) v.addScaledVector(new THREE.Vector3().fromBufferAttribute(p, k + c), w[c]);
            if (v.y < r.y + 0.015 || v.y > top) continue;
            const dx = v.x - b.x, dz = v.z - b.z;
            if (Math.abs(dx * b.f[0] + dz * b.f[1]) < b.hl * 0.92 && Math.abs(-dx * b.f[1] + dz * b.f[0]) < b.hw * 0.8) out.add(`${kind} ${i} ${r.kind} in ${o.userData.layer} ${name}`);
          }
        }
      }
    }
    expect([...out]).toEqual([]);
  });

  it('turns with the building', () => {
    const [a] = placeResidents('b', 'barnyard', 10, 2, 20, Math.PI / 2);
    const [r] = residentsOf('barnyard');
    expect(a.wx).toBeCloseTo(10 + r.z, 6); expect(a.wz).toBeCloseTo(20 - r.x, 6); expect(a.wy).toBeCloseTo(2 + r.y, 6);
  });

  it('draws them near, not from afar, and only head the herd has to spare', () => {
    const scene = new THREE.Scene(), L = new LivestockRenderer(scene), before = scene.children.length;
    const c = { hour: 10, raided: false, storm: false, house: [0, 0], clock: 3.4, young: false, pasture: null } as unknown as Parameters<InstanceType<typeof LivestockRenderer>['update']>[4];
    const ctx = { ground: () => 0, via: () => [] };
    L.setResidents(placeResidents('b', 'barnyard', 0, 0, 0, 0));
    L.update(0.1, { cow: 20 }, 0, [], c, ctx, 1, { x: 400, y: 5, z: 0 });
    expect(L.residentsDrawn).toBe(0); expect(scene.children.length).toBe(before);
    const big = { cow: 20, goat: 20, pig: 20 };
    L.update(0.1, big, 0, [], c, ctx, 1, { x: 0, y: 2, z: 3 });
    expect(L.residentsDrawn).toBeGreaterThan(5);
    // never more animals on the ground than there are head: one cow and one pig over the eight that walk about, no goats at all
    const few = { cow: 9, pig: 7, sow: 1, boar: 1 };
    L.update(0.1, few, 0, [], c, ctx, 1, { x: 0, y: 2, z: 300 });
    L.update(0.1, few, 0, [], c, ctx, 1, { x: 0, y: 2, z: 3 });
    expect(L.animals().length + L.residentsDrawn).toBeLessThanOrEqual(18);
    L.update(0.1, { cow: 8, goat: 5, pig: 8 }, 0, [], c, ctx, 1, { x: 0, y: 2, z: 3 });
    expect(L.residentsDrawn).toBe(0);
    L.dispose();
  });
});
