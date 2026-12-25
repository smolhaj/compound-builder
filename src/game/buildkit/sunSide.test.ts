/** Solar pieces drawn for each side the sun can be on (sunSide.ts): the same number of panels, inside the piece's own footprint, clear of the chimney, facing south. */
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('./materials', () => ({ kitMaterial: (id: string) => { const m = new THREE.MeshStandardMaterial(); m.name = id; return m; }, setWindowGlow: () => {} }));
vi.resetModules();
afterAll(() => { vi.resetModules(); });
const { KIT, footprint } = await import('./kit');
const { buildLayers } = await import('./buildings');
const { audit, floating } = await import('../perimeter/auditKit');
const { showStage } = await import('./shell');
const { FACES_SUN, northness, rackSide, roofPlan, sunSide } = await import('./sunSide');

const PANELS: Record<string, number> = { solar_array: 12, solar_farm: 50, garage_solar: 20, lodge_solar: 25 };
const meshOf = (g: THREE.Group, mat: string, layer?: string) => g.children.filter(m => m.userData.mat === mat && (!layer || m.userData.layer === layer)) as THREE.Mesh[];
/** The panels as their four-cornered faces: center and normal. */
function panels(g: THREE.Group): Array<{ c: THREE.Vector3; n: THREE.Vector3; box: THREE.Box3 }> {
  const out: Array<{ c: THREE.Vector3; n: THREE.Vector3; box: THREE.Box3 }> = [];
  for (const m of meshOf(g, 'solar_cell')) {
    const p = m.geometry.getAttribute('position'), ix = m.geometry.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 6) {
      const v = [0, 1, 2, 3, 4, 5].map(k => new THREE.Vector3().fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k)), box = new THREE.Box3().setFromPoints(v);
      out.push({ c: box.getCenter(new THREE.Vector3()), n: v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize(), box });
    }
  }
  return out;
}

describe('the sun in a building\'s frame', () => {
  it('turns the compass by the piece\'s own turn', () => {
    expect(sunSide(null, 0)).toBe(0); expect(sunSide(null, 1)).toBe(3);
    expect(sunSide({ layout: { facing: 'S' } }, 0)).toBe(1); expect(sunSide({ layout: { facing: 'S' } }, 1)).toBe(0);
    expect(rackSide(3.6)).toBe(0); expect(rackSide(undefined)).toBe(0);
    expect(roofPlan(1)).toEqual({ kind: 'slope', side: 1 }); expect(roofPlan(3)).toEqual({ kind: 'slope', side: -1 }); expect(roofPlan(2)).toEqual({ kind: 'racks', dir: -1 });
    expect(northness(0, 0, -1)).toBeCloseTo(1); expect(northness(undefined, -1, 0)).toBeCloseTo(1); expect(northness(3, 1, 0)).toBeCloseTo(1);
  });

  for (const kind of FACES_SUN) for (const south of [0, 1, 2, 3]) {
    it(`${kind}, south at ${south} quarter turns`, () => {
      const def = KIT[kind], g = buildLayers(def, 1, { south }), list = panels(g), roof = kind === 'garage_solar' || kind === 'lodge_solar';
      expect(list.length).toBe(PANELS[kind]);
      const s = new THREE.Vector3(Math.sin(south * Math.PI / 2), 0, Math.cos(south * Math.PI / 2)), slope = roof && roofPlan(south).kind === 'slope';
      // the noon sun at the equinox, 40 degrees north: every panel sees it well, and better than flush on a roof that faces east or west
      const sun = new THREE.Vector3(0, Math.sin(50 * Math.PI / 180), 0).addScaledVector(s, Math.cos(50 * Math.PI / 180));
      for (const p of list) { expect(p.n.dot(sun)).toBeGreaterThan(slope ? 0.85 : 0.87); expect(p.n.dot(s)).toBeGreaterThan(slope ? 0.2 : 0.45); }
      // what is drawn stands on the piece's own ground: racks, posts, footings, the inverter pad
      const f = footprint(def, 0, 0, 0, false), box = new THREE.Box3();
      for (const m of roof ? [...meshOf(g, 'solar_cell'), ...meshOf(g, 'steel', 'openings')] : (g.children as THREE.Mesh[])) box.union(new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute));
      expect(box.min.x).toBeGreaterThanOrEqual(f.x0 - 0.01); expect(box.max.x).toBeLessThanOrEqual(f.x1 + 0.01); expect(box.min.z).toBeGreaterThanOrEqual(f.z0 - 0.01); expect(box.max.z).toBeLessThanOrEqual(f.z1 + 0.01);
      // panels do not run into each other or the chimney
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) expect(list[i].c.distanceTo(list[j].c)).toBeGreaterThan(0.18);
      for (const m of g.children.filter(c => c.userData.layer === 'chimney') as THREE.Mesh[]) {
        const c = new THREE.Box3().setFromBufferAttribute(m.geometry.getAttribute('position') as THREE.BufferAttribute);
        for (const p of list) expect(c.intersectsBox(p.box), `panel at ${p.c.toArray().map(v => v.toFixed(2)).join(', ')} in the chimney`).toBe(false);
      }
      // the shell under roof panels is what it was; racks: whole, right side out, standing on the ground
      if (!roof) {
        showStage(g, 5, 0);
        const a = audit(g);
        expect([a.nanVerts, a.degenerate, a.mirrored]).toEqual([0, 0, 0]);
        expect(floating(a.parts, () => 0)).toEqual([]);
      }
    });
  }
});
