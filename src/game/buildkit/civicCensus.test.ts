import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { KIT } = await import('./kit');
const { buildLayers } = await import('./buildings');


/** Triangles and merged meshes (draw calls) of one finished piece. */
const census = (kind: string) => {
  const g = buildLayers(KIT[kind], 1); let tris = 0, meshes = 0;
  g.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; meshes++; const gm = m.geometry; tris += (gm.index ? gm.index.count : gm.getAttribute('position').count) / 3; });
  return { tris: Math.round(tris), meshes };
};

describe('peace buildings stay peer-sized', () => {
  const peers = ['workshop', 'forge', 'barn', 'cottage', 'guest_house'].map(k => census(k));
  const ceil = { tris: Math.max(...peers.map(p => p.tris)), meshes: Math.max(...peers.map(p => p.meshes)) };
  for (const k of ['schoolroom', 'grain_mill', 'trade_post', 'meeting_hall', 'clinic', 'sawmill']) {
    it(`${k} is no bigger than the largest of its building peers (workshop, barn, cottage)`, () => {
      const c = census(k); console.log(k, c, 'peer ceiling', ceil);
      expect(c.tris).toBeLessThanOrEqual(ceil.tris); expect(c.meshes).toBeLessThanOrEqual(ceil.meshes);
    });
  }
});
