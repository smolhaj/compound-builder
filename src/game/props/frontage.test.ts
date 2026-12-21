import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../buildkit/materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = 'kit_' + id; return m; } }));

// The mock only reaches modules loaded after it: with shared modules (`--no-isolate`) an earlier file may have loaded the real materials, so drop the cache and load this file's own copies.
vi.resetModules();
afterAll(() => { vi.resetModules(); });   // and do not leave the mocked-material copies for the next file
const { buildFrontage, onFrontage, planFrontage, WALK_INNER } = await import('./frontage');

const rect = { x0: 43.3, z0: 21.6, x1: 67, z1: 45.3 };
const roadX = (z: number) => 70.4 + 1.2 * Math.sin(z / 13);
const drive: [number, number][] = []; for (let x = 70; x > 50; x -= 0.5) drive.push([x, 33 + (70 - x) * 0.05]);

describe('suburban frontage', () => {
  const plan = planFrontage({ roadX, rect, drive, driveW: 0.55 });
  it('stays in the verge, outside the home square', () => {
    for (const run of [...plan.curbs, ...plan.walks]) for (const [x, z] of run) expect(x).toBeGreaterThan(rect.x1 + 0.3 - 1e-9 * z);
    expect(roadX(0) - WALK_INNER).toBeGreaterThan(rect.x1);
    for (const run of plan.walks) for (const [x] of run) expect(x + 0.11).toBeLessThan(roadX(30));
    expect(plan.mailbox!.x).toBeGreaterThan(rect.x1);
  });
  it('cuts curb and sidewalk at the drive', () => {
    const zc = 33 + (70 - 69) * 0.05;
    expect(plan.walks.length).toBe(2);
    for (const run of plan.walks) for (const [, z] of run) expect(Math.abs(z - zc)).toBeGreaterThan(0.3);
    expect(plan.apron).not.toBeNull();
    expect(onFrontage(plan, roadX, roadX(30) - 0.7, 30, 0)).toBe(true);
    expect(onFrontage(plan, roadX, rect.x1 - 1, 30, 0)).toBe(false);
  });
  it('builds merged meshes without shadow casters', () => {
    const g = buildFrontage(plan, () => 0);
    let meshes = 0; g.traverse(o => { if ((o as THREE.Mesh).isMesh) { meshes++; expect(o.castShadow).toBe(false); } });
    expect(meshes).toBeLessThanOrEqual(3);
    g.setBlocked(() => true);
    let pins = 0; g.traverse(o => { if (o.name === 'frontage_pins') pins++; });
    expect(pins).toBe(0);
  });
});
