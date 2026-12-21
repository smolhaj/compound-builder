import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { KIT } = await import('./kit');
const { buildLayers } = await import('./buildings');

describe('the renewable buildings', () => {
  it('the turbine house keeps its walls once finished: they are the frame layer, which is otherwise the scaffold that comes down', () => {
    const g = buildLayers(KIT.micro_hydro);
    expect(g.userData.keep).toContain('frame');
    expect(g.children.some(c => c.userData.layer === 'frame')).toBe(true);
  });
});
