import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../buildkit/materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = 'kit_' + id; return m; } }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildSpringBox, SPRING_BOX, SPRING_BOX_R } = await import('./springBox');

describe('spring box', () => {
  const g = buildSpringBox();
  const meshes = g.children as THREE.Mesh[];
  it('is a few merged meshes that cast no shadow (the shadow budget is untouched)', () => {
    expect(meshes.length).toBeLessThanOrEqual(3);
    for (const m of meshes) { expect(m.castShadow).toBe(false); expect(m.geometry.getAttribute('position').count).toBeLessThan(600); }
  });
  it('is a small box at real scale (about 3 ft square, 2 ft proud; 1 u = 20 ft) inside its placement radius, never under the ground by more than its footing', () => {
    const b = new THREE.Box3().setFromObject(g), v = new THREE.Vector3();
    b.getSize(v);
    expect(SPRING_BOX.w * 20).toBeGreaterThan(2.5); expect(SPRING_BOX.w * 20).toBeLessThan(4);
    expect(b.max.y).toBeLessThan(0.15);                 // below the knee of a 0.28 u person
    expect(b.min.y).toBeGreaterThan(-0.05);
    expect(Math.max(Math.abs(b.min.x), b.max.x, Math.abs(b.min.z), b.max.z)).toBeLessThanOrEqual(SPRING_BOX_R);
  });
});
