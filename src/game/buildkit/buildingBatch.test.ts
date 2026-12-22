import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../atmosphere/weathering', () => ({ batchMaterialOf: (m: THREE.Material) => m, syncBatchMaterials: () => {} }));
const { BuildingBatch, bake, BATCH_LAYER } = await import('./buildingBatch');

const plain = (): THREE.BufferGeometry => { const g = new THREE.BoxGeometry(1, 1, 1); g.clearGroups(); return g; };

function building(x: number, z: number, rot: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 1.5, z); g.rotation.y = rot;
  const geo = new THREE.BoxGeometry(1, 2, 3).translate(0.5, 1, 0).toNonIndexed(); geo.clearGroups();
  const m = new THREE.Mesh(geo, mat); m.name = 'bldg_walls_wood'; m.userData = { layer: 'walls', mat: 'wood' }; m.castShadow = true;
  g.add(m); g.updateMatrixWorld(true);
  return g;
}

describe('buildingBatch', () => {
  it('bakes the same world-space triangles as the source meshes draw', () => {
    const mat = Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_wood' });
    const g = building(10, -4, 0.7, mat), src = g.children[0] as THREE.Mesh;
    const geo = bake([{ m: src, origin: g }], false);
    const p = src.geometry.getAttribute('position'), q = geo.getAttribute('position'), n = geo.getAttribute('normal'), sn = src.geometry.getAttribute('normal');
    expect(q.count).toBe(p.count);
    const v = new THREE.Vector3(), nv = new THREE.Vector3(), M = g.matrixWorld, NM = new THREE.Matrix3().getNormalMatrix(M);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(M);
      expect(q.getX(i)).toBeCloseTo(v.x, 4); expect(q.getY(i)).toBeCloseTo(v.y, 4); expect(q.getZ(i)).toBeCloseTo(v.z, 4);
      nv.fromBufferAttribute(sn, i).applyMatrix3(NM).normalize();
      expect(n.getX(i)).toBeCloseTo(nv.x, 4); expect(n.getY(i)).toBeCloseTo(nv.y, 4); expect(n.getZ(i)).toBeCloseTo(nv.z, 4);
    }
  });

  it('takes the meshes of eligible buildings off the camera layer, draws one mesh per material, and gives them back', () => {
    const mat = Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_wood' });
    const a = building(5, 5, 0, mat), b = building(20, 8, 1.2, mat);
    let shadows = 0;
    const batch = new BuildingBatch(() => { shadows++; }, 1, 1);
    batch.update([{ id: 'a', group: a, eligible: true }, { id: 'b', group: b, eligible: true }]);
    expect(batch.group.children.length).toBe(1);
    expect(batch.stats()).toMatchObject({ cells: 1, batchMeshes: 1, buildings: 2, sources: 2 });
    for (const g of [a, b]) { const m = g.children[0] as THREE.Mesh; expect(m.layers.mask).toBe(1 << BATCH_LAYER); expect(m.visible).toBe(true); }
    expect(shadows).toBeGreaterThan(0);
    batch.update([{ id: 'a', group: a, eligible: true }, { id: 'b', group: b, eligible: false }]);
    expect((b.children[0] as THREE.Mesh).layers.mask).toBe(1);
    expect((a.children[0] as THREE.Mesh).layers.mask).toBe(1 << BATCH_LAYER);
    batch.update([]);
    expect(batch.group.children.length).toBe(0);
    expect((a.children[0] as THREE.Mesh).layers.mask).toBe(1);
  });

  it('stays off below the building count, starts at it and keeps going down to the lower mark', () => {
    const mat = Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_wood' });
    const gs = Array.from({ length: 6 }, (_, i) => building(i * 4, 0, 0, mat));
    const ents = (n: number) => gs.slice(0, n).map((g, i) => ({ id: 'b' + i, group: g, eligible: true }));
    const batch = new BuildingBatch(() => {}, 5, 3);
    batch.update(ents(4)); expect(batch.stats().batchMeshes).toBe(0);
    batch.update(ents(5)); expect(batch.stats().batchMeshes).toBe(1);
    batch.update(ents(3)); expect(batch.stats().batchMeshes).toBe(1);
    batch.update(ents(2)); expect(batch.stats().batchMeshes).toBe(0); expect((gs[0].children[0] as THREE.Mesh).layers.mask).toBe(1);
    batch.update(ents(4)); expect(batch.stats().batchMeshes).toBe(0);
  });

  it('takes transparent parts, leaves moved and non-building meshes on their own, and bakes again when a material changes', () => {
    const wood = Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_wood' }), glass = Object.assign(new THREE.MeshStandardMaterial({ transparent: true }), { name: 'kit_glass' });
    const g = building(0, 0, 0, wood);
    const gl = new THREE.Mesh(plain(), glass); gl.name = 'bldg_openings_glass'; g.add(gl);
    const moved = new THREE.Mesh(plain(), wood); moved.name = 'bldg_walls_door'; moved.position.set(0, 1, 0); g.add(moved);
    const other = new THREE.Mesh(plain(), wood); other.name = 'planMark'; g.add(other);
    const batch = new BuildingBatch(() => {}, 1, 1);
    batch.update([{ id: 'a', group: g, eligible: true }]);
    expect(batch.stats().sources).toBe(2);
    expect(gl.layers.mask).toBe(1 << BATCH_LAYER); expect(moved.layers.mask).toBe(1); expect(other.layers.mask).toBe(1);
    const lit = Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_lit' });
    const first = batch.group.children.slice();
    (g.children[0] as THREE.Mesh).material = lit;
    batch.update([{ id: 'a', group: g, eligible: true }]);
    expect(batch.group.children.some(c => first.includes(c))).toBe(false);
    expect(batch.group.children.some(c => (c as THREE.Mesh).material === lit)).toBe(true);
  });
});
