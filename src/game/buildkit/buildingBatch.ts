/**
 * Building batches: the finished, opaque, static parts of the buildings standing in one 64-unit cell, baked into one world-space mesh per material.
 *
 * A finished building is one mesh per layer × material (about 20 visible draw calls from across the yard, 60 buildings = 1,200 calls), and each
 * building keeps its own meshes because construction stages, the cutaway and x-ray views, the lamp swap at dusk, the wear and the far-LOD all work on
 * them. The batch leaves those meshes where they are and only takes them off the camera's layer (`BATCH_LAYER`, so they neither draw nor cast a shadow;
 * `visible` is never touched, so every other system reads the building as before) while a baked copy draws in their place. The copy is made from the
 * very same geometry, material, transform and per-mesh wear, so the frame is the same pixel for pixel; the weathering shader reads two things from the
 * object (its origin and its height above the pad) that a baked world-space mesh no longer has, so those travel per vertex (`aBd`, see
 * `batchMaterialOf`). When anything a copy depends on changes (a lamp, a wear value, a layer shown or hidden by the far LOD, the view, a rebuild, a
 * building finishing or going), the cell is baked again; the signature below says what counts. Transparent materials, instanced, animated or moved
 * meshes and anything with a clip plane or an x-ray swap are never taken (they keep drawing on their own, so draw order and sorting are untouched).
 *
 * Pure THREE, no GL: `scripts/perfBudget.mjs` counts the result and `buildingBatch.test.ts` checks the bake against the source geometry.
 */
import * as THREE from 'three';
import { batchMaterialOf, syncBatchMaterials } from '../atmosphere/weathering';

/** The layer a batched source mesh is moved to (the camera draws layer 0 only). */
export const BATCH_LAYER = 3;
/** Cell size in world units (1 unit ≈ 20 ft): a homestead is one or two cells, a town a few. */
export const BATCH_CELL = 96;
/**
 * A place with fewer finished buildings than this keeps drawing each on its own (a baked copy costs memory, and under this a place is inside the draw-call
 * budget anyway: the budgeted mountain showcase holds 15); once it has this many the batches start, and they stay until it is down to BATCH_KEEP.
 */
export const BATCH_MIN = 24;
export const BATCH_KEEP = 18;

export interface BatchEntry {
  id: string;
  group: THREE.Group;
  /** Finished, above ground, plain exterior view, no section cut, no rig: the building may be batched. */
  eligible: boolean;
}

interface Item { m: THREE.Mesh; mat: THREE.Material; wear: boolean; key: string; sig: string }
interface Cell { sig: string; meshes: THREE.Mesh[]; sources: Map<string, THREE.Mesh[]>; shadowSig: string }

const NOOP_SRC = String(new THREE.Object3D().onBeforeRender);   // (an animated mesh hangs its own hook here)
const isWear = (m: THREE.Material): boolean => !!(m as THREE.MeshStandardMaterial).defines && 'WEAR' in ((m as THREE.MeshStandardMaterial).defines as object);

/** QA: a filter that keeps meshes out of the batches (to find which part of a frame a batch changes). */
export const BATCH_DEBUG: { skip?: (m: THREE.Mesh) => boolean } = {};

/** Why this mesh of a building cannot be baked into a batch right now, or null when it can. */
export function whyNot(m: THREE.Mesh, group: THREE.Group): string | null {
  if (!m.isMesh) return 'not a mesh';
  if ((m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return 'instanced or skinned';
  if (m.parent !== group) return 'nested';
  if (!m.name.startsWith('bldg_')) return 'not a building part';
  if (!m.visible) return 'hidden';
  if (m.userData.noBatch) return 'opted out';
  if (BATCH_DEBUG.skip?.(m)) return 'debug';
  if (m.layers.mask !== 1 && m.layers.mask !== 1 << BATCH_LAYER) return 'on another layer';
  const mat = m.material;
  if (Array.isArray(mat)) return 'material list';
  if (mat.clippingPlanes && mat.clippingPlanes.length) return 'clipped';
  if (!mat.name.startsWith('kit_')) return 'not a kit material';
  const base = m.userData.baseMat as THREE.Material | undefined;
  if (base && base !== mat) return 'material swapped (x-ray)';
  if (m.position.lengthSq() > 0 || m.scale.x !== 1 || m.scale.y !== 1 || m.scale.z !== 1 || m.quaternion.x !== 0 || m.quaternion.y !== 0 || m.quaternion.z !== 0) return 'moved';
  if (String(m.onBeforeRender) !== NOOP_SRC) return 'animated';
  const g = m.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos || (pos as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || !(pos.array instanceof Float32Array) || pos.count === 0) return 'position';
  if (g.groups.length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity || Object.keys(g.morphAttributes).length) return 'groups or draw range';
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k] as THREE.BufferAttribute;
    if ((a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return 'interleaved';
    if (k === 'normal' && !(a.array instanceof Float32Array || a.array instanceof Int8Array)) return 'normal type';
  }
  return null;
}
const takeable = (m: THREE.Mesh, group: THREE.Group): boolean => whyNot(m, group) === null;

function freeArray(this: THREE.BufferAttribute): void { (this as unknown as { array: unknown }).array = null; }

const wearOf = (g: THREE.BufferGeometry): number[] => { const a = g.getAttribute('aWear') as THREE.BufferAttribute | undefined; return a ? [a.array[0], a.array[1], a.array[2], a.array[3]] : [0, 0, 0, 1]; };   // (no wear set yet: the attribute is absent and the shader reads the default (0, 0, 0, 1), `w` is 1 minus the paint peel)
const attrKey = (g: THREE.BufferGeometry): string => Object.keys(g.attributes).filter(k => k !== 'aWear').sort().map(k => { const a = g.attributes[k] as THREE.BufferAttribute; return `${k}${a.itemSize}${a.normalized ? 'n' : ''}${a.array.constructor.name[0]}`; }).join(',') + (g.index ? '' : '|ni');

/** The batchable meshes of a building and what each one's baked copy depends on. */
function itemsOf(group: THREE.Group): Item[] {
  const out: Item[] = [];
  for (const o of group.children) {
    const m = o as THREE.Mesh;
    if (!takeable(m, group)) continue;
    const mat = m.material as THREE.Material, wear = isWear(mat);
    const w = wear ? wearOf(m.geometry) : null;
    out.push({ m, mat, wear, key: `${mat.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${attrKey(m.geometry)}`, sig: `${m.id}:${mat.uuid}:${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}${w ? ':' + w.map(v => Math.round(v * 1e4)).join('.') : ''}` });
  }
  return out;
}

/** Bake meshes (all one material and attribute set) into one world-space non-indexed geometry. */
export function bake(items: ReadonlyArray<{ m: THREE.Mesh; origin: THREE.Group }>, wear: boolean, at0 = new THREE.Vector3()): THREE.BufferGeometry {
  const first = items[0].m.geometry;
  const names = Object.keys(first.attributes).filter(k => k !== 'aWear');
  let n = 0;
  for (const it of items) { const g = it.m.geometry; n += g.index ? g.index.count : g.getAttribute('position').count; }
  const out = new Map<string, { arr: Float32Array | Int8Array | Uint8Array | Uint16Array; size: number; norm: boolean }>();
  for (const k of names) { const a = first.attributes[k] as THREE.BufferAttribute; out.set(k, { arr: new (a.array.constructor as new (n: number) => Float32Array)(n * a.itemSize), size: a.itemSize, norm: a.normalized }); }
  const aw = wear ? new Float32Array(n * 4) : null, abd = wear ? new Float32Array(n * 3) : null;
  let at = 0;
  for (const it of items) {
    const g = it.m.geometry, ix = g.index, cnt = ix ? ix.count : g.getAttribute('position').count;
    it.origin.updateMatrixWorld(true);
    const e = it.origin.matrixWorld.elements, ox = it.origin.position.x, oz = it.origin.position.z, oy = it.origin.position.y;
    const src = (k: string) => g.attributes[k] as THREE.BufferAttribute;
    for (const k of names) {
      const sa = src(k), s = sa.itemSize, arr = sa.array as unknown as ArrayLike<number>, dst = out.get(k)!.arr;
      if (k === 'position') {
        for (let i = 0; i < cnt; i++) {
          const v = (ix ? ix.getX(i) : i) * 3, o = (at + i) * 3, x = arr[v], y = arr[v + 1], z = arr[v + 2];
          dst[o] = e[0] * x + e[4] * y + e[8] * z + e[12] - at0.x; dst[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] - at0.y; dst[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] - at0.z;
        }
      } else if (k === 'normal') {
        const q = sa.normalized ? 127 : 1, int = sa.normalized;
        for (let i = 0; i < cnt; i++) {
          const v = (ix ? ix.getX(i) : i) * 3, o = (at + i) * 3, x = arr[v] / q, y = arr[v + 1] / q, z = arr[v + 2] / q;
          let nx = e[0] * x + e[4] * y + e[8] * z, ny = e[1] * x + e[5] * y + e[9] * z, nz = e[2] * x + e[6] * y + e[10] * z;
          const l = Math.hypot(nx, ny, nz) || 1; nx = (nx / l) * q; ny = (ny / l) * q; nz = (nz / l) * q;
          dst[o] = int ? Math.round(nx) : nx; dst[o + 1] = int ? Math.round(ny) : ny; dst[o + 2] = int ? Math.round(nz) : nz;
        }
      } else {
        for (let i = 0; i < cnt; i++) { const v = (ix ? ix.getX(i) : i) * s, o = (at + i) * s; for (let c = 0; c < s; c++) dst[o + c] = arr[v + c]; }
      }
    }
    if (aw && abd) {
      const w = wearOf(g);
      for (let i = 0; i < cnt; i++) { const o = at + i; aw[o * 4] = w[0]; aw[o * 4 + 1] = w[1]; aw[o * 4 + 2] = w[2]; aw[o * 4 + 3] = w[3]; abd[o * 3] = ox; abd[o * 3 + 1] = oz; abd[o * 3 + 2] = oy - at0.y; }
    }
    at += cnt;
  }
  const geo = new THREE.BufferGeometry();
  for (const [k, d] of out) geo.setAttribute(k, new THREE.BufferAttribute(d.arr, d.size, d.norm));
  if (aw && abd) { geo.setAttribute('aWear', new THREE.BufferAttribute(aw, 4)); geo.setAttribute('aBd', new THREE.BufferAttribute(abd, 3)); }
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  // the copy lives on the GPU once it is drawn: the arrays are let go after the upload (the world bakes it again if the context is lost, see `BuildingBatch.dispose`)
  for (const a of Object.values(geo.attributes)) (a as THREE.BufferAttribute).onUpload(freeArray);
  return geo;
}

export class BuildingBatch {
  readonly group = new THREE.Group();
  private readonly _cells = new Map<string, Cell>();
  private readonly _onShadows: () => void;
  private _on = false;
  private readonly _min: number;
  private readonly _keep: number;
  constructor(onShadows: () => void, min = BATCH_MIN, keep = BATCH_KEEP) { this._onShadows = onShadows; this._min = min; this._keep = Math.min(keep, min); this.group.name = 'building_batch'; this.group.userData.type = 'building_batch'; }

  /** The copies of wear materials follow what the world writes on the originals (night, weather): every frame. */
  syncMaterials(): void { syncBatchMaterials(); }

  /** Draw calls the batches add and the source meshes they replace (QA, the census prints the rest). */
  stats(): { cells: number; batchMeshes: number; buildings: number; sources: number } {
    let b = 0, bl = 0, s = 0;
    for (const c of this._cells.values()) { b += c.meshes.length; bl += c.sources.size; for (const l of c.sources.values()) s += l.length; }
    return { cells: this._cells.size, batchMeshes: b, buildings: bl, sources: s };
  }

  /** Bring the batches in line with the buildings. Cheap when nothing changed (one signature per building). `max`: cells re-baked per call. */
  update(entries: readonly BatchEntry[], max = 2): void {
    syncBatchMaterials();
    const byCell = new Map<string, Array<{ e: BatchEntry; items: Item[] }>>();
    for (const e of entries) {
      if (!e.eligible) continue;
      const items = itemsOf(e.group);
      if (!items.length) continue;
      const k = `${Math.floor(e.group.position.x / BATCH_CELL)},${Math.floor(e.group.position.z / BATCH_CELL)}`;
      let l = byCell.get(k); if (!l) byCell.set(k, l = []);
      l.push({ e, items });
    }
    let total = 0;
    for (const l of byCell.values()) total += l.length;
    this._on = total >= this._min || (this._on && total >= this._keep);
    if (!this._on) byCell.clear();
    let baked = 0;
    for (const k of [...this._cells.keys()]) if (!byCell.has(k)) { this._clear(k); this._onShadows(); }
    for (const [k, list] of byCell) {
      list.sort((a, b) => (a.e.id < b.e.id ? -1 : 1));
      const sig = list.map(({ e, items }) => `${e.id}@${e.group.uuid}@${e.group.position.x.toFixed(3)},${e.group.position.y.toFixed(3)},${e.group.position.z.toFixed(3)},${e.group.rotation.y.toFixed(4)}|${items.map(i => i.sig).join(';')}`).join('\n');
      const cur = this._cells.get(k);
      if (cur && cur.sig === sig) continue;
      if (baked >= max) continue;
      baked++;
      this._bake(k, list, sig);
    }
  }

  private _clear(k: string): void {
    const c = this._cells.get(k); if (!c) return;
    for (const l of c.sources.values()) for (const m of l) { m.layers.set(0); }
    for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); }
    this._cells.delete(k);
  }

  private _bake(k: string, list: Array<{ e: BatchEntry; items: Item[] }>, sig: string): void {
    const old = this._cells.get(k);
    const shadowSig = list.map(({ e, items }) => e.id + ':' + items.filter(i => i.m.castShadow).map(i => i.m.id).join('.')).join('|');
    if (old) this._clear(k);
    const groups = new Map<string, Array<{ m: THREE.Mesh; origin: THREE.Group; mat: THREE.Material; wear: boolean }>>();
    const sources = new Map<string, THREE.Mesh[]>();
    for (const { e, items } of list) {
      for (const it of items) {
        let l = groups.get(it.key); if (!l) groups.set(it.key, l = []);
        l.push({ m: it.m, origin: e.group, mat: it.mat, wear: it.wear });
        let s = sources.get(e.id); if (!s) sources.set(e.id, s = []);
        s.push(it.m);
      }
    }
    const meshes: THREE.Mesh[] = [];
    // the copies sit at the centroid of the cell's buildings (baked relative to it): the renderer sorts transparent parts by an object's origin, and that keeps it among its buildings
    const at0 = new THREE.Vector3();
    for (const { e } of list) at0.add(e.group.position);
    at0.divideScalar(list.length);
    for (const [, l] of groups) {
      const geo = bake(l, l[0].wear, at0);
      const mat = l[0].wear ? batchMaterialOf(l[0].mat) : l[0].mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = l[0].m.castShadow; mesh.receiveShadow = l[0].m.receiveShadow;
      mesh.name = 'bldg_batch_' + l[0].mat.name.replace(/^kit_/, '');
      mesh.position.copy(at0); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      this.group.add(mesh); meshes.push(mesh);
    }
    for (const l of sources.values()) for (const m of l) { m.layers.set(BATCH_LAYER); m.userData.batched = true; }
    this._cells.set(k, { sig, meshes, sources, shadowSig });
    if (!old || old.shadowSig !== shadowSig) this._onShadows();
  }

  dispose(): void {
    for (const k of [...this._cells.keys()]) this._clear(k);
  }
}
