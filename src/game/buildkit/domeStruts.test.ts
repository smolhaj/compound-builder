import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: () => new THREE.MeshStandardMaterial(), setWindowGlow: () => {} }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildLayers } = await import('./buildings');
const { KIT } = await import('./kit');
const { setDetailTier } = await import('./buildingDetail');
const { arcologyFrequency } = await import('./domeBuildings');


/** Triangles of the meshes that cast a shadow in the arcology's frame layer (the lattice struts). */
function strutTris(): number {
  const g = buildLayers(KIT['dome_arcology'], 1, {});
  let n = 0;
  g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.name === 'bldg_frame_steel') n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  return n;
}

describe('arcology lattice by detail tier', () => {
  afterEach(() => setDetailTier('high'));
  it('is finer on High and never finer on a lower tier', () => {
    expect(arcologyFrequency('high')).toBeGreaterThan(arcologyFrequency('medium'));
    expect(arcologyFrequency('medium')).toBeGreaterThanOrEqual(arcologyFrequency('low'));
  });
  it('a bigger arcology gets a finer lattice on High only; the default size and the lower tiers are unchanged', () => {
    expect(arcologyFrequency('high', 9)).toBe(12);
    expect(arcologyFrequency('high', 0)).toBe(12);
    expect(arcologyFrequency('high', 15)).toBeGreaterThan(12);
    expect(arcologyFrequency('high', 32.5)).toBeGreaterThan(arcologyFrequency('high', 15));
    expect(arcologyFrequency('high', 200)).toBeLessThanOrEqual(21);
    expect(arcologyFrequency('medium', 32.5)).toBe(arcologyFrequency('medium', 9));
    expect(arcologyFrequency('low', 32.5)).toBe(8);
  });
  it('struts are 3-sided prisms: 6 triangles each, and Medium has far fewer than High', () => {
    setDetailTier('high');
    const hi = strutTris();
    setDetailTier('medium');
    const med = strutTris();
    expect(hi % 6).toBe(0);
    expect(med % 6).toBe(0);
    expect(hi).toBeLessThanOrEqual(1400 * 6);
    expect(med).toBeLessThan(hi * 0.5);
  });
});
