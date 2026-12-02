import * as THREE from 'three';

/**
 * Heap trims for finished (static) geometry. A merged building, wall or terrain mesh keeps its attribute arrays in the JS heap for
 * its whole life, so the width of each one is real memory (scripts/perfBudget.json heapMB, docs/DECISIONS.md 2026-12-02):
 *  - normals as normalized Int8 (3 bytes a vertex, not 12): axis-aligned faces are exact (±127/127), a curved face is off by under half a degree,
 *    and the shader normalizes the normal anyway;
 *  - vertex colors as normalized Uint8 (an 8-bit step in linear light, under half a percent of the range; DomePlant has done the same since the dome work);
 *  - a 32-bit index as 16-bit when the mesh has under 65,536 vertices (half the bytes, the same triangles).
 * Call this only on a geometry that will not be merged, re-lit (`computeVertexNormals` is fine, it writes through the accessor) or read as a
 * Float32Array again: `mergeGeometries` wants every input to share array types.
 */
export function compactGeometry(g: THREE.BufferGeometry): THREE.BufferGeometry {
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
  if (c && c.array instanceof Float32Array && c.itemSize <= 4) {
    const src = c.array, out = new Uint8Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.round(Math.min(1, Math.max(0, src[i])) * 255);
    g.setAttribute('color', new THREE.BufferAttribute(out, c.itemSize, true));
  }
  const ix = g.getIndex();
  if (ix && ix.array instanceof Uint32Array && (g.getAttribute('position')?.count ?? Infinity) < 65535) g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix.array), 1));
  return g;
}
