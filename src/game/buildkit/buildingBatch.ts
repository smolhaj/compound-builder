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
import { batchMaterialOf } from '../atmosphere/weathering';

/** The layer a batched source mesh is moved to (the camera draws layer 0 only). */
export const BATCH_LAYER = 3;
/** Cell size in world units (1 unit ≈ 20 ft): a homestead is one or two cells, a town a few. */
export const BATCH_CELL = 64;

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

/** Can this mesh of a building be baked into a batch right now. */
function takeable(m: THREE.Mesh, group: THREE.Group): boolean {
  if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  if (m.parent !== group || !m.name.startsWith('bldg_') || !m.visible || m.userData.noBatch) return false;
  if (m.layers.mask !== 1 && m.layers.mask !== 1 << BATCH_LAYER) return false;
  const mat = m.material;
  if (Array.isArray(mat) || mat.transparent || (mat.clippingPlanes && mat.clippingPlanes.length) || !mat.name.startsWith('kit_')) return false;
  const base = m.userData.baseMat as THREE.Material | undefined;
  if (base && base !== mat) return false;
  if (m.position.lengthSq() > 0 || m.scale.x !== 1 || m.scale.y !== 1 || m.scale.z !== 1 || m.quaternion.x !== 0 || m.quaternion.y !== 0 || m.quaternion.z !== 0) return false;
  if (String(m.onBeforeRender) !== NOOP_SRC) return false;
  const g = m.geometry, pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (!pos || (pos as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || !(pos.array instanceof Float32Array) || pos.count === 0) return false;
  if (g.groups.length || g.drawRange.start !== 0 || g.drawRange.count !== Infinity || Object.keys(g.morphAttributes).length) return false;
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k] as THREE.BufferAttribute;
    if ((a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return false;
    if (k === 'normal' && !(a.array instanceof Float32Array || a.array instanceof Int8Array)) return false;
  }
  return true;
}

const wearOf = (g: THREE.BufferGeometry): number[] => { const a = g.getAttribute('aWear') as THREE.BufferAttribute | undefined; return a ? [a.array[0], a.array[1], a.array[2], a.array[3]] : [0, 0, 0, 0]; };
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
export function bake(items: ReadonlyArray<{ m: THREE.Mesh; origin: THREE.Group }>, wear: boolean): THREE.BufferGeometry {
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
          dst[o] = e[0] * x + e[4] * y + e[8] * z + e[12]; dst[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; dst[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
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
      for (let i = 0; i < cnt; i++) { const o = at + i; aw[o * 4] = w[0]; aw[o * 4 + 1] = w[1]; aw[o * 4 + 2] = w[2]; aw[o * 4 + 3] = w[3]; abd[o * 3] = ox; abd[o * 3 + 1] = oz; abd[o * 3 + 2] = oy; }
    }
    at += cnt;
  }
  const geo = new THREE.BufferGeometry();
  for (const [k, d] of out) geo.setAttribute(k, new THREE.BufferAttribute(d.arr, d.size, d.norm));
  if (aw && abd) { geo.setAttribute('aWear', new THREE.BufferAttribute(aw, 4)); geo.setAttribute('aBd', new THREE.BufferAttribute(abd, 3)); }
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  return geo;
}

export class BuildingBatch {
  readonly group = new THREE.Group();
  private readonly _cells = new Map<string, Cell>();
  private readonly _onShadows: () => void;
  constructor(onShadows: () => void) { this._onShadows = onShadows; this.group.name = 'building_batch'; this.group.userData.type = 'building_batch'; }

  /** Draw calls the batches add and the source meshes they replace (QA, the census prints the rest). */
  stats(): { cells: number; batchMeshes: number; buildings: number; sources: number } {
    let b = 0, bl = 0, s = 0;
    for (const c of this._cells.values()) { b += c.meshes.length; bl += c.sources.size; for (const l of c.sources.values()) s += l.length; }
    return { cells: this._cells.size, batchMeshes: b, buildings: bl, sources: s };
  }

  /** Bring the batches in line with the buildings. Cheap when nothing changed (one signature per building). `max`: cells re-baked per call. */
  update(entries: readonly BatchEntry[], max = 2): void {
    const byCell = new Map<string, Array<{ e: BatchEntry; items: Item[] }>>();
    for (const e of entries) {
      if (!e.eligible) continue;
      const items = itemsOf(e.group);
      if (!items.length) continue;
      const k = `${Math.floor(e.group.position.x / BATCH_CELL)},${Math.floor(e.group.position.z / BATCH_CELL)}`;
      let l = byCell.get(k); if (!l) byCell.set(k, l = []);
      l.push({ e, items });
    }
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
    for (const [, l] of groups) {
      const geo = bake(l, l[0].wear);
      const mat = l[0].wear ? batchMaterialOf(l[0].mat) : l[0].mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = l[0].m.castShadow; mesh.receiveShadow = l[0].m.receiveShadow;
      mesh.name = 'bldg_batch_' + l[0].mat.name.replace(/^kit_/, '');
      mesh.matrixAutoUpdate = false;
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
