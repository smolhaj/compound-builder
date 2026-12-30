import * as THREE from 'three';

/**
 * Index a finished triangle-soup geometry in place: vertices that are the same in every attribute, bit for bit, are kept once and the triangles point at them.
 * The kit builds everything non-indexed (six vertices a flat quad, four of them distinct), so a standing compound held about 3 MB of repeats, and the GPU ran the
 * vertex shader on each. The picture cannot change: the same triangles in the same order, so a draw range counted in the old vertices is the same count of indices.
 *
 * Left alone (and returned as it is): a geometry that is already indexed, has groups or morphs, or would not get smaller. Instanced attributes (one value a mesh or an
 * instance) are kept as they are. For geometry nobody edits vertex by vertex afterwards; readers must go through the index.
 */
export function weldExact(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position') as THREE.BufferAttribute | undefined;
  if (g.index || !pos || g.groups.length || Object.keys(g.morphAttributes).length || pos.count < 12 || pos.count % 3) return g;
  const n = pos.count, names: string[] = [];
  let bytesPer = 0;
  for (const k of Object.keys(g.attributes)) {
    const a = g.attributes[k] as THREE.BufferAttribute;
    if ((a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) return g;
    if ((a as unknown as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) continue;
    if (a.count !== n) return g;
    names.push(k); bytesPer += a.itemSize * a.array.BYTES_PER_ELEMENT;
  }
  // each attribute as whole words where it is float, as its own integers where it is not
  const views = names.map(k => { const a = g.attributes[k] as THREE.BufferAttribute, r = a.array; return { r: (r instanceof Float32Array ? new Uint32Array(r.buffer, r.byteOffset, r.length) : r) as ArrayLike<number>, s: a.itemSize }; });
  let bits = 16; while (1 << bits < n * 1.5) bits++;
  const mask = (1 << bits) - 1, table = new Int32Array(1 << bits).fill(-1), firstOf = new Int32Array(n), at = new Uint32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    let h = 17;
    for (const { r, s } of views) for (let j = i * s, e = j + s; j < e; j++) h = Math.imul(h ^ r[j], 0x9e3779b1) ^ (h >>> 15);
    let q = (h ^ (h >>> 16)) & mask;
    for (;;) {
      const u = table[q];
      if (u < 0) { table[q] = m; firstOf[m] = i; at[i] = m++; break; }
      const k = firstOf[u];
      let same = true;
      for (const { r, s } of views) { for (let j = 0; j < s; j++) if (r[k * s + j] !== r[i * s + j]) { same = false; break; } if (!same) break; }
      if (same) { at[i] = u; break; }
      q = (q + 1) & mask;
    }
  }
  const wide = m > 65535;
  if (m * bytesPer + n * (wide ? 4 : 2) >= n * bytesPer * 0.97) return g;
  for (const k of names) {
    const a = g.attributes[k] as THREE.BufferAttribute, s = a.itemSize, src = a.array, out = new (src.constructor as new (len: number) => Float32Array)(m * s);
    for (let v = 0; v < m; v++) for (let j = 0, f = firstOf[v] * s; j < s; j++) out[v * s + j] = src[f + j];
    g.setAttribute(k, Object.assign(new THREE.BufferAttribute(out, s, a.normalized), { usage: a.usage, name: a.name }));
  }
  g.setIndex(new THREE.BufferAttribute(wide ? at : Uint16Array.from(at), 1));
  return g;
}

/**
 * Weld the merged kit meshes of a finished building or wall run (its own children in a kit material; anything nested or animated keeps its soup). Done by the world as it
 * takes a piece in, not by the builders: the builders' output is still merged, audited and measured as plain triangles.
 * `take` picks other children instead (a dome's plant, the ports, the yard: one merged mesh each).
 */
export function weldKit<T extends THREE.Object3D>(root: T, take: (m: THREE.Mesh) => boolean = isKit): T {
  const seen = new Set<THREE.BufferGeometry>();
  for (const o of root.children) {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || !take(m) || seen.has(m.geometry)) continue;
    seen.add(m.geometry); weldExact(m.geometry);
  }
  return root;
}
const isKit = (m: THREE.Mesh): boolean => !Array.isArray(m.material) && m.material.name.startsWith('kit_');
