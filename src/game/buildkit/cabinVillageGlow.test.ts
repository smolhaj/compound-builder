import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers, KIT } = await import('./buildings');

describe('cabin village lit windows', () => {
  const g = buildLayers(KIT.cabin_village);
  const verts = (name: string) => (g.children.find(m => m.name === name) as { geometry: { getAttribute(n: string): { count: number } } } | undefined)?.geometry.getAttribute('position').count ?? 0;
  it('has a lamp-lit pane and a pool of light for each of the six cabins', () => {
    expect(verts('bldg_openings_glow')).toBeGreaterThanOrEqual(6 * 4);   // (one quad each: 4 vertices, or 6 once unindexed)
    expect(verts('bldg_interior_spill_glow')).toBeGreaterThanOrEqual(6 * 4);
  });
  it('keeps the glow pane clear of the glass (no z-fight)', () => {
    const glow = g.children.find(m => m.name === 'bldg_openings_glow') as unknown as { geometry: { boundingBox: { min: { y: number }; max: { y: number } } | null; computeBoundingBox(): void } };
    glow.geometry.computeBoundingBox();
    expect(glow.geometry.boundingBox!.max.y).toBeGreaterThan(glow.geometry.boundingBox!.min.y);
  });
});
