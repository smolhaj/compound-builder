import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { R_MAX, TerrainRenderer, terrainAxis } from './TerrainRenderer';

describe('the drawn ground after grading', () => {
  it('is the ground surfaceAt reads: every drawn triangle in the graded rect lies on it', () => {
    let lump = 0;
    const h = (x: number, z: number) => 0.8 * Math.sin(x * 0.31) * Math.cos(z * 0.27) + (Math.abs(x) < 6 && Math.abs(z) < 6 ? lump * Math.sin(x * 2.3 + z * 1.7) : 0);
    const source = { sample: (x: number, z: number) => ({ h: h(x, z), forest: 0, field: 0 }) };
    const t = new TerrainRenderer(new THREE.Scene());
    try { t.build({ source, kind: 'drumlin', cx: 0, cz: 0, core: { x: 12, z: 12 }, quality: 'low' }); } catch (e) { if (!t.mesh) throw e; }
    lump = 0.5; t.refresh(source, -6, -6, 6, 6);
    const p = t.mesh!.geometry.getAttribute('position'), ix = t.mesh!.geometry.getIndex()!;
    let seen = 0, worst = 0;
    for (let q = 0; q < ix.count; q += 3) {
      const [a, b, c] = [0, 1, 2].map(k => ix.getX(q + k)), x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3, z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3;
      if (Math.abs(x) > 7 || Math.abs(z) > 7) continue;
      seen++; worst = Math.max(worst, Math.abs((p.getY(a) + p.getY(b) + p.getY(c)) / 3 - t.surfaceAt(x, z)));
    }
    expect(seen).toBeGreaterThan(200);
    expect(worst).toBeLessThan(1e-4);
  });
});

describe('the cover shares', () => {
  it('coverAt reads the ground it is asked about, near and far, and after a regrade', () => {
    let k = 1;
    const forest = (x: number) => Math.min(1, Math.max(0, 0.5 + x / 400)) * k, field = (z: number) => Math.min(1, Math.max(0, 0.5 - z / 400));
    const source = { sample: (x: number, z: number) => ({ h: 0, forest: forest(x), field: field(z) }) };
    const t = new TerrainRenderer(new THREE.Scene());
    try { t.build({ source, kind: 'drumlin', cx: 0, cz: 0, core: { x: 12, z: 12 }, quality: 'low' }); } catch (e) { if (!t.mesh) throw e; }
    for (const [x, z] of [[0.3, 0.2], [-11, 7], [10.9, -11.7], [40, -60], [-90, 120], [150, 33], [-170, -160]]) {
      const c = t.coverAt(x, z), far = Math.max(Math.abs(x), Math.abs(z)), tol = 0.006 + (far > 12 ? 0.1 * far / 400 * 2 : 0.4 / 400);
      expect(Math.abs(c.forest - forest(x)), `forest ${x},${z}`).toBeLessThan(tol);
      expect(Math.abs(c.field - field(z)), `field ${x},${z}`).toBeLessThan(tol);
    }
    k = 0.2; t.refresh(source, -6, -6, 6, 6);
    expect(t.coverAt(1, 1).forest).toBeCloseTo(forest(1), 1);
    expect(t.coverAt(11, 11).forest).toBeCloseTo(0.5 + 11 / 400, 1);
  });
});

describe('terrainAxis', () => {
  it('is uniform in the core, grows outside it and spans ±R_MAX, sorted', () => {
    const a = terrainAxis(30, 50, 0.5, 1.07);
    for (let i = 1; i < a.length; i++) expect(a[i]).toBeGreaterThan(a[i - 1]);
    expect(a[0]).toBeCloseTo(30 - R_MAX, 6);
    expect(a[a.length - 1]).toBeCloseTo(30 + R_MAX, 6);
    const mid = a.indexOf(30);
    expect(mid).toBeGreaterThan(0);
    expect(a[mid + 1] - a[mid]).toBeCloseTo(0.5, 6);
    expect(a[mid + 100] - a[mid + 99]).toBeCloseTo(0.5, 6);
    expect(a[a.length - 1] - a[a.length - 2]).toBeGreaterThan(10);
    expect(a.length).toBeLessThan(500);
  });
});
