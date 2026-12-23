import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { WaterEdgeRenderer } from './WaterEdgeRenderer';

describe('shore planting along a falling creek', () => {
  it('stands each reed at the water beside it, not at one level for the whole course', () => {
    const scene = new THREE.Scene(), e = new WaterEdgeRenderer(scene), level = (x: number) => 3 - 0.05 * x;
    e.buildShore({ bounds: { x0: 0, z0: -3, x1: 60, z1: 3 }, shore: (_x, z) => 0.6 - 0.1 * Math.abs(z), depth: () => 0.1, speed: () => 0, rocks: [], site: { ground: x => level(x) - 0.1 }, waterY: x => level(x), quality: 'high', season: 'summer', seed: 3 });
    const m = new THREE.Matrix4(), p = new THREE.Vector3(); let n = 0;
    scene.traverse(o => { const im = o as THREE.InstancedMesh; if (!im.isInstancedMesh) return; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); p.setFromMatrixPosition(m); if (Math.hypot(p.x, p.z) < 1e-6) continue; n++; expect(Math.abs(p.y - level(p.x))).toBeLessThan(0.2); } });
    expect(n).toBeGreaterThan(20);
    e.dispose();
  });
});
