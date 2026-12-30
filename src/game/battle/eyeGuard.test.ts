import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { freeEye, lensIn } from './eyeGuard';
import { sceneSolids } from './sceneSolids';
import type { Box } from './cameraObstacles';

const flat = (): number => 0;
const at = (x: number, y: number, z: number) => ({ x, y, z });
const ctx2d = (): unknown => new Proxy({}, { get: (_t, k) => (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'getImageData' || k === 'createImageData' ? (_a: number, _b: number, w = 1, h = 1) => ({ data: new Uint8ClampedArray((w || 1) * (h || 1) * 4) }) : () => {}), set: () => true });
beforeAll(() => { vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) }); vi.spyOn(THREE.Texture.prototype, 'needsUpdate', 'set').mockImplementation(() => {}); });
afterAll(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const solids = (o: THREE.Object3D): Box[] => sceneSolids([o], { ground: flat, around: { x: 0, z: 0, r: 60 } });

describe('the lens is never inside something solid', () => {
  it('leaves a free eye alone and takes one in a box out by the shortest way, not through what it looks at', () => {
    const box: Box = { x0: -1, x1: 1, z0: -1, z1: 1, h: 0.8, kind: 'building' }, look = at(4, 0.2, 0);
    const out = at(-3, 0.3, 0); expect(freeEye(out, look, [box], flat)).toBe(out);
    const e = freeEye(at(-0.7, 0.3, 0), look, [box], flat);
    expect(lensIn(e, [box], flat)).toBeNull(); expect(Math.hypot(e.x + 0.7, e.y - 0.3, e.z)).toBeLessThan(0.7); expect(e.x).toBeLessThan(-1);
  });
  it('steps over or round a row of boxes, and never under the ground', () => {
    const row: Box[] = Array.from({ length: 30 }, (_, i) => ({ x0: i * 0.3 - 4.5, x1: i * 0.3 - 4.1, z0: -0.3, z1: 0.3, h: 0.5, kind: 'wall' as const }));
    for (let x = -4; x <= 4; x += 0.37) { const e = freeEye(at(x, 0.02, 0.05), at(x, 0.2, 5), row, flat); expect(lensIn(e, row, flat)).toBeNull(); expect(e.y).toBeGreaterThan(0.1); }
  });
  it('ground cover does not count', () => { expect(lensIn(at(0, 0.1, 0), [{ x0: -1, x1: 1, z0: -1, z1: 1, h: 0.4, kind: 'brush' }], flat)).toBeNull(); });
});

describe('the boxes are read from what is drawn', () => {
  it('the wall tent of the camp, whichever way the camp stands', async () => {
    const { buildCamp, CAMP } = await import('../props/campGeometry');
    for (const rot of [0, 0.5, 1.2, 2.6]) {
      const camp = buildCamp({ fire: false }); camp.position.set(3, 0, -2); camp.rotation.y = rot; camp.updateMatrixWorld(true);
      const boxes = solids(camp), t = CAMP.tent, w = (lx: number, ly: number, lz: number) => camp.localToWorld(new THREE.Vector3(lx, ly, lz));
      // all through the tent, corner to corner under the eaves
      for (const u of [-0.45, 0, 0.45]) for (const v of [-0.45, 0, 0.45]) expect(lensIn(w(t.x + u * t.w, 0.2, t.z + v * t.d), boxes, flat), `${rot} ${u} ${v}`).not.toBeNull();
      // and the open ground a few steps off is free: the boxes are tight
      const free = [w(t.x - t.w / 2 - 3, 0.2, t.z), w(t.x, t.ridge + 0.6, t.z)];
      for (const p of free) expect(lensIn(p, boxes, flat)).toBeNull();
    }
  });
  it('stacks, a long turned beam and a yard-wide fence are boxed tight; rugs, cords, glass and hidden things are not boxed', () => {
    const mat = new THREE.MeshStandardMaterial(), g = new THREE.Group();
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, ry = 0, m: THREE.Material = mat): THREE.Mesh => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; g.add(o); return o; };
    add(new THREE.BoxGeometry(0.8, 0.5, 0.4), 0, 0.25, 0, 0.7);
    add(new THREE.BoxGeometry(3, 0.3, 0.2), 8, 0.15, 8, Math.PI / 4);
    add(new THREE.BoxGeometry(12, 0.4, 0.05), 0, 0.2, 12, 0.6);
    add(new THREE.BoxGeometry(2, 0.02, 2), -6, 0.01, 0); add(new THREE.CylinderGeometry(0.003, 0.003, 2), -6, 0.5, 4);
    add(new THREE.BoxGeometry(1, 1, 1), -9, 0.5, 0, 0, new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.3 })); add(new THREE.BoxGeometry(1, 1, 1), -12, 0.5, 0).visible = false;
    g.updateMatrixWorld(true);
    const b = solids(g), inBox = (x: number, z: number, y = 0.2) => lensIn(at(x, y, z), b, flat) !== null;
    expect(inBox(0, 0)).toBe(true); expect(inBox(0.7, 0.7)).toBe(false);
    expect(inBox(8 + 0.9, 8 - 0.9, 0.15)).toBe(true); expect(inBox(8 + 0.9, 8 + 0.9, 0.15)).toBe(false);
    for (const t of [-5, -2, 0, 3, 5.5]) { const x = Math.cos(0.6) * t, z = 12 - Math.sin(0.6) * t; expect(inBox(x, z)).toBe(true); expect(inBox(x + Math.sin(0.6) * 0.7, z + Math.cos(0.6) * 0.7)).toBe(false); }
    expect([inBox(-6, 0, 0.05), inBox(-6, 4), inBox(-9, 0), inBox(-12, 0)]).toEqual([false, false, false, false]);
  });
  it('every stack the delivery yard draws', async () => {
    const m = await import('../props/stockpileGeometry');
    const g = m.buildStockpile({ lumber: 600, plywood: 40, concrete: 60, canned: 200, water: 100, firewood: 4 } as never);
    if (!g) return; const o = (g as unknown as { group?: THREE.Object3D }).group ?? (g as unknown as THREE.Object3D); o.updateMatrixWorld(true);
    const boxes = solids(o); expect(boxes.length).toBeGreaterThan(0); expect(boxes.length).toBeLessThan(400);
  });
});
