import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../buildkit/materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = 'kit_' + id; return m; }, setWindowGlow: () => {} }));

import type { DamageLook } from '../../sim/damageLooks';
// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('../buildkit/buildings');
const { KIT } = await import('../buildkit/kit');
const { measure, buildDamage, StructureDamageLayer } = await import('./structureDamage');
const { NO_LOOK } = await import('../../sim/damageLooks');

const ALL: DamageLook = { soot: 1, burnedRoof: true, tarp: 1, boarded: 0.75, door: 'breached', patchRoof: 1, patchWall: 1, waterline: 0.3, debris: true, cracks: true, embers: 1, wreck: 'none' };

describe('structure damage geometry', () => {
  for (const kind of ['timber_cabin', 'barn']) {
    it(`${kind}: measured, every state lies on the building and stays small`, () => {
      const g = buildLayers(KIT[kind]);
      const f = measure('s_' + kind, g, kind === 'timber_cabin')!;
      expect(f).toBeTruthy();
      expect(f.ridgeY).toBeGreaterThan(f.eaveY);
      expect(f.windows.length).toBeGreaterThan(0);
      const one = (look: Partial<DamageLook>) => buildDamage([{ frame: f, look: { ...NO_LOOK, ...look } }]);
      const states: Array<Partial<DamageLook>> = [{ soot: 1 }, { burnedRoof: true, embers: 1 }, { tarp: 1 }, { boarded: 1 }, { door: 'breached' }, { door: 'boarded' }, { patchRoof: 1, patchWall: 1 }, { waterline: 0.3 }, { debris: true }, { cracks: true }, { wreck: 'burned' }, { wreck: 'rubble' }];
      for (const s of states) {
        const b = one(s);
        expect(b.main ?? b.embers, JSON.stringify(s)).toBeTruthy();
        expect(b.tris).toBeLessThan(2500);
        const bb = new THREE.Box3().setFromBufferAttribute((b.main ?? b.embers)!.getAttribute('position') as THREE.BufferAttribute);
        for (const v of [...bb.min.toArray(), ...bb.max.toArray()]) expect(Number.isFinite(v)).toBe(true);
        expect(bb.min.y).toBeGreaterThan(f.floorY - 0.3);
        expect(bb.max.y).toBeLessThan(f.ridgeY + 0.3);
        expect(bb.min.x).toBeGreaterThan(f.x0 - 1.6); expect(bb.max.x).toBeLessThan(f.x1 + 1.6);
      }
      const all = one(ALL);
      expect(all.tris).toBeLessThan(9000);
    });
  }
  it('the layer is at most two meshes for any number of hurt buildings, none when sound', () => {
    const scene = new THREE.Scene(), layer = new StructureDamageLayer(scene);
    const mk = (id: string, x: number) => { const g = buildLayers(KIT.timber_cabin); g.position.x = x; return { id, group: g, finished: true, home: true }; };
    const bs = [mk('a', 0), mk('b', 5), mk('c', 10), mk('d', 15)];
    layer.sync(bs, new Map());
    expect(scene.children.length).toBe(0);
    layer.sync(bs, new Map(bs.map(b => [b.id, ALL])));
    expect(layer.meshCount).toBeLessThanOrEqual(2);
    expect(scene.children.length).toBeLessThanOrEqual(2);
    layer.sync(bs, new Map());
    expect(scene.children.length).toBe(0);
    layer.dispose();
  });
});
