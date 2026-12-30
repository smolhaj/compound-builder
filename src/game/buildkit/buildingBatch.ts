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
import { batchMaterialOf, syncBatchMaterials, batchTableEnsure, batchTableTouch } from '../atmosphere/weathering';

/** The layer a batched source mesh is moved to (the camera draws layer 0 only). */
export const BATCH_LAYER = 3;
/** Cell size in world units (1 unit ≈ 20 ft): a homestead is one or two cells, a town a few. */
export const BATCH_CELL = 96;
/**
 * When the batches start. A baked copy costs memory (the geometry twice) and a bake, and it only pays when it replaces enough draw calls, so the rule reads the
 * calls it would save and not only a building count: `saved` = the visible, takeable meshes of the finished buildings minus the meshes the batch would draw
 * (one per material and attribute set). The batches start at BATCH_MIN finished buildings AND a saving of BATCH_SAVE_ON calls, and stay until the place is down
 * to BATCH_KEEP buildings or the saving falls under BATCH_SAVE_OFF (the gap is the hysteresis: a far-LOD swing or one building going must not flip them).
 * The first cut (batch103) started at 24 buildings, which left places of 6 to 23 buildings (and any place whose stuck projects kept the finished count under
 * 18) at 420 to 620 calls against a budget of 430 (Playthru 111); docs/perf/grown_homestead.md has the calls-against-size table.
 */
export const BATCH_MIN = 4;
export const BATCH_KEEP = 3;
export const BATCH_SAVE_ON = 40;
export const BATCH_SAVE_OFF = 20;

export interface BatchEntry {
  id: string;
  group: THREE.Group;
  /** Finished, above ground, plain exterior view, no section cut, no rig: the building may be batched. */
  eligible: boolean;
}

/** Texels of the per-source table (2 a source) handed out to cells: first fit, freed when a cell bakes again or goes. */
const _used: Array<{ start: number; len: number }> = [];
function tableAlloc(len: number): number {
  _used.sort((a, b) => a.start - b.start);
  let at = 0;
  for (const r of _used) { if (r.start - at >= len) break; at = r.start + r.len; }
  _used.push({ start: at, len });
  return at;
}
function tableFree(start: number): void { const i = _used.findIndex(r => r.start === start); if (i >= 0) _used.splice(i, 1); }

interface Item { m: THREE.Mesh; mat: THREE.Material; wear: boolean; key: string; sig: string }
interface Cell { tableAt: number; tableLen: number; sig: string; meshes: THREE.Mesh[]; sources: Map<string, THREE.Mesh[]>; shadowSig: string }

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
const attrKey = (g: THREE.BufferGeometry): string => Object.keys(g.attributes).filter(k => k !== 'aWear').sort().map(k => { const a = g.attributes[k] as THREE.BufferAttribute; return `${k}${a.itemSize}${a.normalized ? 'n' : ''}${a.array.constructor.name[0]}`; }).join(',');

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

/**
 * Bake meshes (all one material and attribute set) into one world-space geometry. Indexed sources stay indexed (vertices are shared as the source shares
 * them); a wear group gets one float `aSrc` a vertex, the source's slot in the shared table (`srcBase` + its number in `items`, see `fillTable`).
 */
export function bake(items: ReadonlyArray<{ m: THREE.Mesh; origin: THREE.Group }>, wear: boolean, at0 = new THREE.Vector3(), srcBase = 0): THREE.BufferGeometry {
  const first = items[0].m.geometry;
  const names = Object.keys(first.attributes).filter(k => k !== 'aWear');
  const indexed = items.some(it => it.m.geometry.index);
  let n = 0, ni = 0;
  for (const it of items) { const g = it.m.geometry; n += g.getAttribute('position').count; if (indexed) ni += g.index ? g.index.count : g.getAttribute('position').count; }
  const out = new Map<string, { arr: Float32Array | Int8Array | Uint8Array | Uint16Array; size: number; norm: boolean }>();
  for (const k of names) { const a = first.attributes[k] as THREE.BufferAttribute; out.set(k, { arr: new (a.array.constructor as new (n: number) => Float32Array)(n * a.itemSize), size: a.itemSize, norm: a.normalized }); }
  const asrc = wear ? new Float32Array(n) : null;
  const idx = indexed ? (n > 65535 ? new Uint32Array(ni) : new Uint16Array(ni)) : null;
  let at = 0, ia = 0, si = 0;
  for (const it of items) {
    const g = it.m.geometry, cnt = g.getAttribute('position').count;
    it.origin.updateMatrixWorld(true);
    const e = it.origin.matrixWorld.elements;
    const src = (k: string) => g.attributes[k] as THREE.BufferAttribute;
    for (const k of names) {
      const sa = src(k), s = sa.itemSize, arr = sa.array as unknown as ArrayLike<number>, dst = out.get(k)!.arr;
      if (k === 'position') {
        for (let i = 0; i < cnt; i++) {
          const v = i * 3, o = (at + i) * 3, x = arr[v], y = arr[v + 1], z = arr[v + 2];
          dst[o] = e[0] * x + e[4] * y + e[8] * z + e[12] - at0.x; dst[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] - at0.y; dst[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] - at0.z;
        }
      } else if (k === 'normal') {
        const q = sa.normalized ? 127 : 1, int = sa.normalized;
        for (let i = 0; i < cnt; i++) {
          const v = i * 3, o = (at + i) * 3, x = arr[v] / q, y = arr[v + 1] / q, z = arr[v + 2] / q;
          let nx = e[0] * x + e[4] * y + e[8] * z, ny = e[1] * x + e[5] * y + e[9] * z, nz = e[2] * x + e[6] * y + e[10] * z;
          const l = Math.hypot(nx, ny, nz) || 1; nx = (nx / l) * q; ny = (ny / l) * q; nz = (nz / l) * q;
          dst[o] = int ? Math.round(nx) : nx; dst[o + 1] = int ? Math.round(ny) : ny; dst[o + 2] = int ? Math.round(nz) : nz;
        }
      } else {
        dst.set((arr as unknown as Float32Array).subarray(0, cnt * s), at * s);
      }
    }
    if (idx) { const ix = g.index, m = ix ? ix.count : cnt; for (let i = 0; i < m; i++) idx[ia + i] = (ix ? ix.getX(i) : i) + at; ia += m; }
    if (asrc) asrc.fill(srcBase + si, at, at + cnt);
    at += cnt; si++;
  }
  const geo = new THREE.BufferGeometry();
  for (const [k, d] of out) geo.setAttribute(k, new THREE.BufferAttribute(d.arr, d.size, d.norm));
  if (asrc) geo.setAttribute('aSrc', new THREE.BufferAttribute(asrc, 1));
  if (idx) geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere(); geo.computeBoundingBox();
  // the copy lives on the GPU once it is drawn: the arrays are let go after the upload (the world bakes it again if the context is lost, see `BuildingBatch.dispose`)
  for (const a of Object.values(geo.attributes)) (a as THREE.BufferAttribute).onUpload(freeArray);
  if (geo.index) geo.index.onUpload(freeArray);
  return geo;
}

/** Write the wear and the building origin of each source of a wear group into the shared table (texel 2s: wear; 2s + 1: origin x, z, pad y), `base` = first source's slot. */
function fillTable(items: ReadonlyArray<{ m: THREE.Mesh; origin: THREE.Group }>, base: number, at0: THREE.Vector3, d: Float32Array): void {
  items.forEach((it, i) => {
    const w = wearOf(it.m.geometry), o = (base + i) * 8, p = it.origin.position;
    d[o] = w[0]; d[o + 1] = w[1]; d[o + 2] = w[2]; d[o + 3] = w[3];
    d[o + 4] = p.x; d[o + 5] = p.z; d[o + 6] = p.y - at0.y; d[o + 7] = 0;
  });
}

export class BuildingBatch {
  readonly group = new THREE.Group();
  private readonly _cells = new Map<string, Cell>();
  private readonly _onShadows: () => void;
  private _on = false;
  private _origin: { x: number; z: number } | null = null;
  private readonly _min: number;
  private readonly _keep: number;
  private readonly _saveOn: number;
  private readonly _saveOff: number;
  /** QA: the saving the rule read at the last update, and how many cells baked. */
  lastSaved = 0;
  bakes = 0;
  private readonly _onWarm: (() => void) | undefined;
  private readonly _warmed = new Set<THREE.Material>();
  private _warmGroup: THREE.Group | null = null;
  constructor(onShadows: () => void, min = BATCH_MIN, keep = BATCH_KEEP, onWarm?: () => void, saveOn = BATCH_SAVE_ON, saveOff = BATCH_SAVE_OFF) { this._saveOn = saveOn; this._saveOff = Math.min(saveOff, saveOn); this._onWarm = onWarm; this._onShadows = onShadows; this._min = min; this._keep = Math.min(keep, min); this.group.name = 'building_batch'; this.group.userData.type = 'building_batch'; }

  /** The copies of wear materials follow what the world writes on the originals (night, weather): every frame. */
  syncMaterials(): void { syncBatchMaterials(); }

  /**
   * Shader warm-up: a batch of wear materials links one more program per wear class (`batchMaterialOf`), which would otherwise compile on the frame the 24th
   * building finishes. Each wear material of a finished building gets its batch copy on a hidden one-triangle mesh (`renderer.compile` walks hidden objects, so the
   * boot warm-up and the idle one link it; it never draws), and `onWarm` asks the world to compile when a new one appears.
   */
  private _warm(items: ReadonlyArray<Item>): void {
    let added = false;
    for (const it of items) {
      if (!it.wear || this._warmed.has(it.mat)) continue;
      this._warmed.add(it.mat);
      if (!this._warmGroup) { this._warmGroup = new THREE.Group(); this._warmGroup.name = 'batch_warm'; this._warmGroup.visible = false; this.group.add(this._warmGroup); }
      // the same attribute set (names, sizes, types) as a real baked copy of this material, three vertices long: the program is keyed on them (vertex colors, uv)
      const g = new THREE.BufferGeometry(), src = it.m.geometry;
      for (const k of Object.keys(src.attributes)) {
        if (k === 'aWear') continue;
        const a = src.attributes[k] as THREE.BufferAttribute;
        g.setAttribute(k, new THREE.BufferAttribute(new (a.array.constructor as new (n: number) => Float32Array)(3 * a.itemSize), a.itemSize, a.normalized));
      }
      g.setAttribute('aSrc', new THREE.BufferAttribute(new Float32Array(3), 1));
      if (src.index) g.setIndex(new THREE.BufferAttribute(new Uint16Array([0, 1, 2]), 1));
      const m = new THREE.Mesh(g, batchMaterialOf(it.mat)); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.name = 'bldg_batch_warm';
      this._warmGroup.add(m); added = true;
    }
    if (added) this._onWarm?.();
  }

  /** The hidden warm meshes (for the world to link their programs), or null before any wear material was seen. */
  warmObject(): THREE.Object3D | null { return this._warmGroup; }

  /** Make the programs ready for these buildings without batching them (see `_warm`). */
  warm(entries: readonly BatchEntry[]): void {
    for (const e of entries) if (e.eligible) this._warm(itemsOf(e.group));
  }

  /** Draw calls the batches add and the source meshes they replace (QA, the census prints the rest). */
  stats(): { cells: number; batchMeshes: number; buildings: number; sources: number; cpuBytes: number } {
    let b = 0, bl = 0, s = 0, cpu = 0;
    for (const c of this._cells.values()) {
      b += c.meshes.length; bl += c.sources.size; for (const l of c.sources.values()) s += l.length;
      // the arrays a baked copy still holds on the CPU: a drawn game lets them go after the GPU upload (`freeArray`), a ?lowrender page never uploads them
      for (const m of c.meshes) { for (const a of Object.values(m.geometry.attributes)) cpu += (a as THREE.BufferAttribute).array?.byteLength ?? 0; cpu += m.geometry.index?.array?.byteLength ?? 0; }
    }
    return { cells: this._cells.size, batchMeshes: b, buildings: bl, sources: s, cpuBytes: cpu };
  }

  /** Bring the batches in line with the buildings. Cheap when nothing changed (one signature per building). `max`: cells re-baked per call. */
  update(entries: readonly BatchEntry[], max = 2): void {
    syncBatchMaterials();
    const elig: Array<{ e: BatchEntry; items: Item[] }> = [];
    for (const e of entries) {
      if (!e.eligible) continue;
      const items = itemsOf(e.group);
      if (!items.length) continue;
      this._warm(items);
      elig.push({ e, items });
    }
    // the calls a batch would save: every taken mesh draws on its own now, the batch draws one per material and attribute set
    let sources = 0; const kinds = new Set<string>();
    for (const { items } of elig) { sources += items.length; for (const i of items) kinds.add(i.key); }
    const saved = sources - kinds.size;
    this.lastSaved = saved;
    this._on = (elig.length >= this._min && saved >= this._saveOn) || (this._on && elig.length >= this._keep && saved >= this._saveOff);
    if (!this._on) this._origin = null;
    else if (!this._origin) {
      // the grid starts here: the middle of the place sits in the middle of a cell (a cell edge through a homestead splits it into two sets of material meshes), and it
      // stays put while the batches stay on, so a growing place keeps its cells
      let cx = 0, cz = 0;
      for (const { e } of elig) { cx += e.group.position.x; cz += e.group.position.z; }
      this._origin = { x: cx / elig.length - BATCH_CELL / 2, z: cz / elig.length - BATCH_CELL / 2 };
    }
    const byCell = new Map<string, Array<{ e: BatchEntry; items: Item[] }>>();
    if (this._on) for (const it of elig) {
      const k = `${Math.floor((it.e.group.position.x - this._origin!.x) / BATCH_CELL)},${Math.floor((it.e.group.position.z - this._origin!.z) / BATCH_CELL)}`;
      let l = byCell.get(k); if (!l) byCell.set(k, l = []);
      l.push(it);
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
    if (c.tableLen) tableFree(c.tableAt);
    this._cells.delete(k);
  }

  private _bake(k: string, list: Array<{ e: BatchEntry; items: Item[] }>, sig: string): void {
    const old = this._cells.get(k);
    const shadowSig = list.map(({ e, items }) => e.id + ':' + items.filter(i => i.m.castShadow).map(i => i.m.id).join('.')).join('|');
    this.bakes++;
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
    let nWear = 0;
    for (const [, l] of groups) if (l[0].wear) nWear += l.length;
    const tableAt = nWear ? tableAlloc(nWear) : 0;
    const table = nWear ? batchTableEnsure((tableAt + nWear) * 2) : null;
    let slot = tableAt;
    for (const [, l] of groups) {
      if (l[0].wear && table) fillTable(l, slot, at0, table);
      const geo = bake(l, l[0].wear, at0, slot);
      if (l[0].wear) slot += l.length;
      const mat = l[0].wear ? batchMaterialOf(l[0].mat) : l[0].mat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = l[0].m.castShadow; mesh.receiveShadow = l[0].m.receiveShadow;
      mesh.name = 'bldg_batch_' + l[0].mat.name.replace(/^kit_/, '');
      mesh.position.copy(at0); mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
      this.group.add(mesh); meshes.push(mesh);
    }
    if (nWear) batchTableTouch();
    for (const l of sources.values()) for (const m of l) { m.layers.set(BATCH_LAYER); m.userData.batched = true; }
    this._cells.set(k, { tableAt, tableLen: nWear, sig, meshes, sources, shadowSig });
    if (!old || old.shadowSig !== shadowSig) this._onShadows();
  }

  dispose(): void {
    for (const k of [...this._cells.keys()]) this._clear(k);
    // (the warm meshes stay: they hold no cell data and the programs they link are still wanted after a context restore)
  }
}
