import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: (m: string) => { const x = new THREE.MeshStandardMaterial(); x.name = `kit_${m}`; return x; }, setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');


const tris = (g: THREE.Group) => g.children.reduce((a, m) => a + ((m as THREE.Mesh).geometry.index?.count ?? (m as THREE.Mesh).geometry.getAttribute('position').count) / 3, 0);

describe('age in the geometry: sagging trim and patched roof sheets', () => {
  it('age adds at most two meshes (the wall patches, the patched roof sheets) and a new building none', () => {
    for (const kind of ['farmhouse', 'cottage', 'timber_cabin', 'barn', 'guest_house']) {
      const fresh = buildLayers(KIT[kind]), mid = buildLayers(KIT[kind], 1, { age: 1 }), old = buildLayers(KIT[kind], 1, { age: 2 });
      expect(mid.children.length - fresh.children.length, `${kind} lived-in`).toBeLessThanOrEqual(1);
      expect(old.children.length - fresh.children.length, `${kind} worn`).toBeLessThanOrEqual(2);
    }
  });

  it('the sag costs a modest number of triangles', () => {
    const fresh = tris(buildLayers(KIT.farmhouse)), old = tris(buildLayers(KIT.farmhouse, 1, { age: 2 }));
    expect(old).toBeGreaterThanOrEqual(fresh);
    expect(old - fresh).toBeLessThan(fresh * 0.14);
  });

  it('a worn roof has its own patch mesh (replaced sheets, blotches)', () => {
    const roofMats = (g: THREE.Group) => new Set(g.children.filter(m => m.userData.layer === 'roof').map(m => (m as THREE.Mesh).name));
    expect(roofMats(buildLayers(KIT.farmhouse, 1, { age: 2 })).size).toBeGreaterThan(roofMats(buildLayers(KIT.farmhouse)).size);
  });
});
