import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const table = { data: new Float32Array(0), touched: 0 };
vi.mock('../atmosphere/weathering', () => ({
  batchMaterialOf: (m: THREE.Material) => m, syncBatchMaterials: () => {},
  batchTableEnsure: (texels: number) => { if (table.data.length < texels * 4) { const d = new Float32Array(texels * 4); d.set(table.data); table.data = d; } return table.data; },
  batchTableTouch: () => { table.touched++; },
}));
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
    const batch = new BuildingBatch(() => { shadows++; }, 1, 1, undefined, 0, 0);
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
    const batch = new BuildingBatch(() => {}, 5, 3, undefined, 0, 0);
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
    const batch = new BuildingBatch(() => {}, 1, 1, undefined, 0, 0);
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

  const wearMat = () => Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_wood', defines: { WEAR: '' } });

  it('a wear group keeps one slot a source in the shared table (wear, origin, pad height) and a float index a vertex, with indexed sources staying indexed', () => {
    const mat = wearMat();
    const mk = (x: number, w: number): THREE.Group => {
      const g = new THREE.Group(); g.position.set(x, 2, 7); g.updateMatrixWorld(true);
      const bg = new THREE.BoxGeometry(1, 1, 1); bg.clearGroups(); const m = new THREE.Mesh(bg, mat); m.name = 'bldg_walls_wood'; g.add(m);
      m.geometry.setAttribute('aWear', new THREE.InstancedBufferAttribute(new Float32Array([w, 0.5, 0.25, 1]), 4, false, 1));
      return g;
    };
    const a = mk(0, 0.1), b = mk(10, 0.9);
    const batch = new BuildingBatch(() => {}, 1, 1, undefined, 0, 0);
    batch.update([{ id: 'a', group: a, eligible: true }, { id: 'b', group: b, eligible: true }]);
    const mesh = batch.group.children.find(c => c.name.startsWith('bldg_batch_wood')) as THREE.Mesh, geo = mesh.geometry;
    expect(geo.index).not.toBeNull();
    expect(geo.getAttribute('position').count).toBe(48);
    expect(geo.getAttribute('aWear')).toBeUndefined(); expect(geo.getAttribute('aBd')).toBeUndefined();
    const src = geo.getAttribute('aSrc') as THREE.BufferAttribute;
    const s0 = src.getX(0), s1 = src.getX(47);
    expect(s1).toBe(s0 + 1);
    expect(table.data[s0 * 8]).toBeCloseTo(0.1); expect(table.data[s1 * 8]).toBeCloseTo(0.9);
    expect(table.data[s1 * 8 + 4]).toBe(10); expect(table.data[s1 * 8 + 5]).toBe(7);
    expect(Math.max(...Array.from(geo.index!.array))).toBe(47);
  });

  it('frees what it made: a re-bake and a clear dispose the old geometry and give the table slots back; the hidden warm meshes stay one a material', () => {
    const mat = wearMat();
    const gs = [building(0, 0, 0, mat), building(8, 3, 0, mat)];
    const disposed: THREE.BufferGeometry[] = [];
    const orig = THREE.BufferGeometry.prototype.dispose;
    THREE.BufferGeometry.prototype.dispose = function (this: THREE.BufferGeometry) { disposed.push(this); orig.call(this); };
    try {
      let warms = 0;
      const batch = new BuildingBatch(() => {}, 1, 1, () => { warms++; }, 0, 0);
      const ents = (n: number) => gs.slice(0, n).map((g, i) => ({ id: 'b' + i, group: g, eligible: true }));
      batch.update(ents(1));
      const first = batch.group.children.find(c => c.name.startsWith('bldg_batch_wood')) as THREE.Mesh;
      const slot0 = (first.geometry.getAttribute('aSrc') as THREE.BufferAttribute).getX(0);
      batch.update(ents(2));   // a building finishing: the cell bakes again
      expect(disposed).toContain(first.geometry);
      expect(batch.group.children.filter(c => c.name.startsWith('bldg_batch_wood')).length).toBe(1);
      batch.update(ents(1));   // one demolished
      expect((batch.group.children.find(c => c.name.startsWith('bldg_batch_wood')) as THREE.Mesh).geometry.getAttribute("position").count).toBe(36);
      const live = batch.group.children.find(c => c.name.startsWith('bldg_batch_wood')) as THREE.Mesh;
      expect((live.geometry.getAttribute('aSrc') as THREE.BufferAttribute).getX(0)).toBe(slot0);   // (the freed slots are reused, the table does not creep up)
      batch.update([]);
      expect(disposed).toContain(live.geometry);
      expect(batch.group.children.filter(c => c.name.startsWith('bldg_batch_wood')).length).toBe(0);
      for (const g of gs) expect((g.children[0] as THREE.Mesh).layers.mask).toBe(1);
      const warmGroup = batch.group.children.find(c => c.name === 'batch_warm') as THREE.Group;
      expect(warmGroup.visible).toBe(false); expect(warmGroup.children.length).toBe(1); expect(warms).toBe(1);
    } finally { THREE.BufferGeometry.prototype.dispose = orig; }
  });

  /** A building of `parts` meshes in `parts` different materials (a house is about 20), at (x, z). */
  const house = (x: number, z: number, mats: THREE.Material[]): THREE.Group => {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    mats.forEach((mat, i) => { const m = new THREE.Mesh(plain(), mat); m.name = 'bldg_part' + i; m.userData = { layer: 'walls' }; g.add(m); });
    g.updateMatrixWorld(true); return g;
  };
  const kit = (n: number) => Array.from({ length: n }, (_, i) => Object.assign(new THREE.MeshStandardMaterial(), { name: 'kit_m' + i }));

  it('starts on the calls it saves, not only on a building count, and stops on the lower mark', () => {
    const mats = kit(10), hs = Array.from({ length: 8 }, (_, i) => house(i * 6, 0, mats));   // each house: 10 meshes, the batch draws 10 for all of them
    const ents = (n: number) => hs.slice(0, n).map((g, i) => ({ id: 'h' + i, group: g, eligible: true }));
    const batch = new BuildingBatch(() => {}, 2, 2, undefined, 40, 20);
    batch.update(ents(3)); expect(batch.lastSaved).toBe(20); expect(batch.stats().batchMeshes).toBe(0);   // 30 meshes - 10 = 20 < 40
    batch.update(ents(5)); expect(batch.lastSaved).toBe(40); expect(batch.stats().batchMeshes).toBe(10);
    batch.update(ents(3)); expect(batch.stats().batchMeshes).toBe(10);   // saves 20: still above the stop mark
    batch.update(ents(2)); expect(batch.lastSaved).toBe(10); expect(batch.stats().batchMeshes).toBe(0);
    expect((hs[0].children[0] as THREE.Mesh).layers.mask).toBe(1);
    batch.update(ents(4)); expect(batch.stats().batchMeshes).toBe(0);   // 30 < 40: it does not come back until the start mark
  });

  it('a place of stuck projects keeps its finished buildings batched: unfinished ones neither count nor block', () => {
    const mats = kit(10), hs = Array.from({ length: 7 }, (_, i) => house(i * 6, 0, mats));
    const batch = new BuildingBatch(() => {}, 4, 3, undefined, 40, 20);
    const all = (fin: number) => hs.map((g, i) => ({ id: 'h' + i, group: g, eligible: i < fin }));
    batch.update(all(7)); expect(batch.stats().buildings).toBe(7);
    batch.update(all(4)); expect(batch.stats().buildings).toBe(4); expect(batch.stats().batchMeshes).toBe(10);   // three went back to work: the rest stay in
    batch.update(all(3)); expect(batch.stats().buildings).toBe(3);                                             // (3 are kept)
    batch.update(all(2)); expect(batch.stats().batchMeshes).toBe(0);
  });

  it('bakes one cell once per change: buildings finishing one by one bake one each, several at once bake once, a quiet update bakes nothing', () => {
    const mats = kit(10), hs = Array.from({ length: 8 }, (_, i) => house(i * 6, 0, mats));
    const batch = new BuildingBatch(() => {}, 3, 2, undefined, 0, 0);
    const ents = (n: number) => hs.slice(0, n).map((g, i) => ({ id: 'h' + i, group: g, eligible: true }));
    batch.update(ents(3)); expect(batch.bakes).toBe(1);
    batch.update(ents(3)); batch.update(ents(3)); expect(batch.bakes).toBe(1);
    batch.update(ents(4)); expect(batch.bakes).toBe(2);
    batch.update(ents(5)); expect(batch.bakes).toBe(3);
    batch.update(ents(8)); expect(batch.bakes).toBe(4);   // three at once: one bake
    expect(batch.stats().cpuBytes).toBeGreaterThan(0);    // (the baked copy holds its arrays until a draw uploads them)
    batch.update(ents(8)); expect(batch.bakes).toBe(4);
  });
});
