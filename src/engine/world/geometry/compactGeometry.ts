import * as THREE from 'three';

const UV_MAPS = ['map', 'normalMap', 'bumpMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'emissiveMap', 'lightMap', 'displacementMap', 'specularMap', 'clearcoatMap', 'transmissionMap', 'thicknessMap'] as const;
/** True when nothing about this material reads the `uv` attribute: a standard / basic material with no maps and no shader patch. */
export function materialIgnoresUv(mat: THREE.Material | THREE.Material[]): boolean {
  if (Array.isArray(mat)) return mat.every(materialIgnoresUv);
  const t = mat.type;
  if (t !== 'MeshStandardMaterial' && t !== 'MeshBasicMaterial' && t !== 'MeshLambertMaterial') return false;
  // a patch that reads no uv (the weathering patch: `patchWear`) says so with `userData.uvFree`
  if (mat.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && !mat.userData?.uvFree) return false;
  const m = mat as unknown as Record<string, unknown>;
  return UV_MAPS.every(k => !m[k]);
}

/**
 * Heap trims for finished (static) geometry. A merged building, wall or terrain mesh keeps its attribute arrays in the JS heap for
 * its whole life, so the width of each one is real memory (scripts/perfBudget.json heapMB, docs/DECISIONS.md 2026-12-02):
 *  - normals as normalized Int8 (3 bytes a vertex, not 12): axis-aligned faces are exact (±127/127), a curved face is off by under half a degree,
 *    and the shader normalizes the normal anyway;
 *  - vertex colors as normalized Uint8 (an 8-bit step in linear light, under half a percent of the range; DomePlant has done the same since the dome work);
 *  - a 32-bit index as 16-bit when the mesh has under 65,536 vertices (half the bytes, the same triangles).
 * Call this only on a geometry that will not be merged, re-lit (`computeVertexNormals` is fine, it writes through the accessor) or read as a
 * Float32Array again: `mergeGeometries` wants every input to share array types.
 *  - pass the mesh's material and the UV set is dropped when that material samples no texture and patches no shader (a plain colored kit material never reads
 *    `uv`, so a merged building kept 8 bytes a vertex for nothing; 2026-12-06). A material swapped in later must not need UVs (the glow and spill materials
 *    sample an emissive map, so they keep theirs).
 */
/** Drop the UV set of a finished mesh geometry whose material never reads it (see `materialIgnoresUv`). Returns the geometry. */
export function trimUv(g: THREE.BufferGeometry, material: THREE.Material | THREE.Material[]): THREE.BufferGeometry {
  if (g.getAttribute('uv') && materialIgnoresUv(material)) g.deleteAttribute('uv');
  return g;
}

export function compactGeometry(g: THREE.BufferGeometry, material?: THREE.Material | THREE.Material[], opts: { keepColor?: boolean } = {}): THREE.BufferGeometry {
  if (material) trimUv(g, material);
  const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (n && n.array instanceof Float32Array && n.itemSize === 3) {
    const src = n.array, out = new Int8Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i], y = src[i + 1], z = src[i + 2], l = Math.hypot(x, y, z) || 1;   // unit length first, so the quantized vector is as close as it can get
      out[i] = Math.round((x / l) * 127); out[i + 1] = Math.round((y / l) * 127); out[i + 2] = Math.round((z / l) * 127);
    }
    g.setAttribute('normal', new THREE.BufferAttribute(out, 3, true));
  }
  const c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (c && !opts.keepColor && c.array instanceof Float32Array && c.itemSize <= 4) {
    const src = c.array, out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, src[i])) * 255);
    g.setAttribute('color', new THREE.BufferAttribute(out, c.itemSize, true));
  }
  const ix = g.getIndex();
  if (ix && ix.array instanceof Uint32Array && (g.getAttribute('position')?.count ?? Infinity) < 65535) g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix.array), 1));
  return g;
}

/**
 * The gentler trim, for ground that is lit across and fades by vertex color (roads and their shoulders): normals and colors as normalized 16-bit, half the bytes and no
 * step the screen could show. A color outside 0..1 keeps its floats. For meshes nobody writes to after they are built.
 */
export function slim16(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.getAttribute('normal') as THREE.BufferAttribute | undefined, c = g.getAttribute('color') as THREE.BufferAttribute | undefined;
  if (n?.array instanceof Float32Array) g.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(n.array, v => Math.round(Math.max(-1, Math.min(1, v)) * 32767)), n.itemSize, true));
  if (c?.array instanceof Float32Array && c.array.every(v => v >= 0 && v <= 1)) g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(c.array, v => Math.round(v * 65535)), c.itemSize, true));
  return g;
}

function attrBytes(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Uint8Array {
  const arr = a.array as ArrayBufferView;
  return new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function equalGeometry(a: THREE.BufferGeometry, b: THREE.BufferGeometry): boolean {
  const ka = Object.keys(a.attributes), kb = Object.keys(b.attributes);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    const x = a.attributes[k], y = b.attributes[k];
    if (!y || x.itemSize !== y.itemSize || x.normalized !== y.normalized || x.array.constructor !== y.array.constructor || !sameBytes(attrBytes(x), attrBytes(y))) return false;
  }
  const ia = a.getIndex(), ib = b.getIndex();
  if (!!ia !== !!ib) return false;
  return !ia || !ib || (ia.array.constructor === ib.array.constructor && sameBytes(attrBytes(ia), attrBytes(ib)));
}

/**
 * Share one geometry between meshes that would hold byte-identical copies (a decor piece drawn in four material colors, a repeated part): returns an
 * earlier equal geometry from `seen` (and disposes `g`), else records `g` and returns it. Only for finished geometry nobody writes to per mesh, and
 * only within one group that is torn down together (the kit's `finish()`): the sharers must also agree on anything set per geometry, so the caller keeps one
 * `seen` map per build layer (`showStage` sets a draw range per layer).
 */
export function sameGeometry(g: THREE.BufferGeometry, seen: Map<number, THREE.BufferGeometry[]>): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  if (!pos) return g;
  const bytes = attrBytes(pos);
  let h = (pos.count * 2654435761) >>> 0;
  const step = Math.max(1, Math.floor(bytes.length / 4096));
  for (let i = 0; i < bytes.length; i += step) h = (Math.imul(h, 31) + bytes[i]) >>> 0;
  const list = seen.get(h) ?? [];
  for (const o of list) if (equalGeometry(g, o)) { g.dispose(); return o; }
  list.push(g); seen.set(h, list);
  return g;
}
