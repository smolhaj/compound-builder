/**
 * terrainLod — the terrain mesh as an adaptive tiling of its tensor grid.
 *
 * The terrain samples a tensor grid (`terrainAxis`: a fine uniform core, cells growing outward). Drawn cell by cell, the
 * outer bands are mostly slivers: a column that is 0.5 u wide in the core stays 0.5 u wide out to 2 km, where the rows
 * are 70 u tall. Here the same nodes are tiled with a kd-tree instead: a block of grid cells is split (along its longer
 * side) until it is no bigger than `tau` × its distance from the fine focus rectangle, or one cell. The focus (the core)
 * stays one triangle pair per cell, exactly as before; away from it every leaf is roughly as wide as it is tall and its
 * size is a constant fraction of the distance, so the number of triangles falls from O(cells) to O(core + log R).
 *
 * Leaves of different size meet in T-junctions. Every node that lies inside another leaf's edge is snapped onto that
 * edge's line (coarsest edge first), so the mesh stays watertight without skirts or fans: two triangles per leaf.
 * Pure data in, typed arrays out; `terrainLod.test.ts` checks the tiling, the snapping and `leafSurface`.
 */

/** A block of grid cells: node index ranges (i0..i1, j0..j1), i along x, j along z. */
export interface Leaf { i0: number; i1: number; j0: number; j1: number }

/** The rectangle kept at full grid resolution (world units). */
export interface Focus { x0: number; x1: number; z0: number; z1: number }

/** Tile the grid: split a block until its size <= max(`minSize`, tau × its distance to the focus) or it is one cell. */
export function planLeaves(xs: ArrayLike<number>, zs: ArrayLike<number>, focus: Focus, tau: number, minSize: number): Leaf[] {
  const out: Leaf[] = [];
  const NX = xs.length, NZ = zs.length;
  const stack: Leaf[] = [{ i0: 0, i1: NX - 1, j0: 0, j1: NZ - 1 }];
  while (stack.length) {
    const b = stack.pop()!;
    const bx0 = xs[b.i0], bx1 = xs[b.i1], bz0 = zs[b.j0], bz1 = zs[b.j1];
    const sx = bx1 - bx0, sz = bz1 - bz0;
    const dx = Math.max(focus.x0 - bx1, bx0 - focus.x1, 0), dz = Math.max(focus.z0 - bz1, bz0 - focus.z1, 0);
    const lim = Math.max(minSize, tau * Math.hypot(dx, dz));
    const canX = b.i1 - b.i0 > 1, canZ = b.j1 - b.j0 > 1;
    if ((sx <= lim || !canX) && (sz <= lim || !canZ)) { out.push(b); continue; }
    // split the longer side (in world units) that can still be split, at the middle node
    const splitX = canX && sx > lim && (!canZ || sz <= lim || sx >= sz);
    if (splitX) {
      const m = (b.i0 + b.i1) >> 1;
      stack.push({ i0: b.i0, i1: m, j0: b.j0, j1: b.j1 }, { i0: m, i1: b.i1, j0: b.j0, j1: b.j1 });
    } else {
      const m = (b.j0 + b.j1) >> 1;
      stack.push({ i0: b.i0, i1: b.i1, j0: b.j0, j1: m }, { i0: b.i0, i1: b.i1, j0: m, j1: b.j1 });
    }
  }
  return out;
}

/** The snapped nodes, packed in parallel typed arrays (an array of objects cost about 48 bytes a snap): vertex `v[k]` takes the height on the line between vertices `a[k]` and `b[k]`, `t[k]` of the way from a to b. */
export interface Snaps { v: Int32Array; a: Int32Array; b: Int32Array; t: Float64Array }

/** What the drawn mesh needs after it is built: the height function and `refresh` read these. (A vertex of a leaf is read off the index, `leafCorners`.) */
export interface AdaptiveMesh {
  /** The leaves packed four to a leaf (i0, i1, j0, j1): an array of objects held about 32 bytes a leaf, 8 MB for the High terrain. */
  leaf: Uint16Array | Uint32Array;
  /** Grid cell (j * (NX - 1) + i) -> leaf index. */
  cellLeaf: Uint16Array | Uint32Array;
  snaps: Snaps;
  /** Triangle indices (two per leaf). */
  index: Uint32Array | Uint16Array;
}
/** The tables of the build itself: let go once the geometry is filled (0.6 MB at Low, several times that at High). */
export interface AdaptiveBuild extends AdaptiveMesh {
  /** Vertex -> grid node (i, j packed as j * NX + i). */
  nodeOf: Int32Array;
  /** Grid node -> vertex, -1 when no leaf uses the node. */
  vertexOf: Int32Array;
}

/** The corners of leaf `k` (a, b = same row, c = next row, d), read back off its two triangles (`setLeafTriangles` writes a c d, a d b or a c b, b c d). */
export function leafCorners(index: ArrayLike<number>, k: number, out: number[]): number[] {
  const q = k * 6, a = index[q];
  out[0] = a; out[2] = index[q + 1];
  if (index[q + 3] === a) { out[3] = index[q + 2]; out[1] = index[q + 5]; } else { out[1] = index[q + 2]; out[3] = index[q + 5]; }
  return out;
}

/** The vertex at grid node (i, j), -1 when no leaf has a corner there: every leaf with a corner there covers one of the four cells round the node. */
export function vertexAt(m: AdaptiveMesh, i: number, j: number, NX: number, NZ: number): number {
  const lf = m.leaf;
  for (let cj = j - 1; cj <= j; cj++) for (let ci = i - 1; ci <= i; ci++) {
    if (ci < 0 || cj < 0 || ci >= NX - 1 || cj >= NZ - 1) continue;
    const k = m.cellLeaf[cj * (NX - 1) + ci], q = k * 4, right = lf[q + 1] === i, low = lf[q + 3] === j;
    if ((right || lf[q] === i) && (low || lf[q + 2] === j)) return leafCorners(m.index, k, corner)[(low ? 2 : 0) + (right ? 1 : 0)];
  }
  return -1;
}
const corner = [0, 0, 0, 0];

/** Heights of the vertices after snapping. */
export function applySnaps(h: Float32Array, snaps: Snaps): void {
  const { v, a, b, t } = snaps;
  for (let k = 0; k < v.length; k++) h[v[k]] = h[a[k]] * (1 - t[k]) + h[b[k]] * t[k];
}


/** The two triangles of a leaf (corners a, b = same row, c = next row, d) with the diagonal that follows the lesser height change: the rule `leafSurface` reads. */
function setLeafTriangles(index: Uint32Array | Uint16Array, q: number, a: number, b: number, c: number, d: number, hv: ArrayLike<number>): void {
  if (Math.abs(hv[a] - hv[d]) <= Math.abs(hv[b] - hv[c])) { index[q] = a; index[q + 1] = c; index[q + 2] = d; index[q + 3] = a; index[q + 4] = d; index[q + 5] = b; }
  else { index[q] = a; index[q + 1] = c; index[q + 2] = b; index[q + 3] = b; index[q + 4] = c; index[q + 5] = d; }
}

/**
 * Choose the diagonals again for the leaves touching grid nodes i0..i1 x j0..j1 (one node of margin) after their vertex heights changed (`hv`, the snapped
 * heights), writing into `m.index`. The rule picks the diagonal from the corner heights, so a regraded pad corner can flip it: without this the drawn
 * triangles keep the old diagonal while `leafSurface` reads the new one, and the height function disagrees with the mesh by up to half a cell's rise
 * (a retaining wall at a pad corner then stands in the air over the drawn ground). Returns whether any leaf changed;
 * `corners` (one byte a vertex) is set to 1 at the corners of those that did.
 */
export function retriangulate(m: AdaptiveMesh, hv: ArrayLike<number>, i0: number, i1: number, j0: number, j1: number, _NX: number, corners?: Uint8Array): boolean {
  let changed = false;
  const was = new Uint32Array(6);
  const lf = m.leaf;
  for (let k = 0, n = lf.length >> 2; k < n; k++) {
    const li0 = lf[k * 4], li1 = lf[k * 4 + 1], lj0 = lf[k * 4 + 2], lj1 = lf[k * 4 + 3];
    if (li1 < i0 - 1 || li0 > i1 + 1 || lj1 < j0 - 1 || lj0 > j1 + 1) continue;
    const [a, b, c, d] = leafCorners(m.index, k, corner);
    for (let t = 0; t < 6; t++) was[t] = m.index[k * 6 + t];
    setLeafTriangles(m.index, k * 6, a, b, c, d, hv);
    let flip = false;
    for (let t = 0; t < 6; t++) if (was[t] !== m.index[k * 6 + t]) flip = true;
    if (flip) { changed = true; if (corners) corners[a] = corners[b] = corners[c] = corners[d] = 1; }
  }
  return changed;
}

/**
 * The vertex normals after a part of the mesh moved: the same numbers `BufferGeometry.computeVertexNormals` gives for the whole mesh, worked out only where they can
 * differ. `moved` marks the vertices whose height changed, `dirty` those whose triangles changed (`retriangulate`); it comes back marking every vertex rewritten.
 */
export function refreshNormals(index: ArrayLike<number>, pos: ArrayLike<number>, nor: Float32Array, moved: Uint8Array, dirty: Uint8Array): void {
  const n = index.length;
  for (let i = 0; i < n; i += 3) { const a = index[i], b = index[i + 1], c = index[i + 2]; if (moved[a] | moved[b] | moved[c]) dirty[a] = dirty[b] = dirty[c] = 1; }
  for (let v = 0; v < dirty.length; v++) if (dirty[v]) nor[v * 3] = nor[v * 3 + 1] = nor[v * 3 + 2] = 0;
  // (in the index's order and through the same single-precision sums as three.js, so a vertex rewritten here is bit for bit the one it would have had)
  for (let i = 0; i < n; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (!(dirty[a] | dirty[b] | dirty[c])) continue;
    const A = a * 3, B = b * 3, C = c * 3, bx = pos[B], by = pos[B + 1], bz = pos[B + 2];
    const ux = pos[C] - bx, uy = pos[C + 1] - by, uz = pos[C + 2] - bz, wx = pos[A] - bx, wy = pos[A + 1] - by, wz = pos[A + 2] - bz;
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    if (dirty[a]) { nor[A] += x; nor[A + 1] += y; nor[A + 2] += z; }
    if (dirty[b]) { nor[B] += x; nor[B + 1] += y; nor[B + 2] += z; }
    if (dirty[c]) { nor[C] += x; nor[C + 1] += y; nor[C + 2] += z; }
  }
  for (let v = 0; v < dirty.length; v++) if (dirty[v]) {
    const x = nor[v * 3], y = nor[v * 3 + 1], z = nor[v * 3 + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    nor[v * 3] = x * k; nor[v * 3 + 1] = y * k; nor[v * 3 + 2] = z * k;
  }
}

/** Build the vertex set, the snaps and the triangles for `leaves`; `h` receives the (snapped) vertex heights from `nodeH` (grid heights). */
export function buildAdaptiveMesh(xs: ArrayLike<number>, zs: ArrayLike<number>, leaves: Leaf[], nodeH: ArrayLike<number>, h: { out: Float32Array | null }): AdaptiveBuild {
  const NX = xs.length, NZ = zs.length;
  const vertexOf = new Int32Array(NX * NZ).fill(-1);
  const nodes: number[] = [];
  const claim = (i: number, j: number): number => {
    const k = j * NX + i;
    if (vertexOf[k] < 0) { vertexOf[k] = nodes.length; nodes.push(k); }
    return vertexOf[k];
  };
  for (const l of leaves) { claim(l.i0, l.j0); claim(l.i1, l.j0); claim(l.i0, l.j1); claim(l.i1, l.j1); }
  const nodeOf = Int32Array.from(nodes);
  const hv = new Float32Array(nodeOf.length);
  for (let v = 0; v < nodeOf.length; v++) hv[v] = nodeH[nodeOf[v]];

  // T-junctions: nodes strictly inside a leaf's edge that another leaf uses; coarsest leaves first so a snapped node can anchor a finer edge
  const order = leaves.map((_, k) => k);
  const size = (l: Leaf): number => Math.max(xs[l.i1] - xs[l.i0], zs[l.j1] - zs[l.j0]);
  order.sort((a, b) => size(leaves[b]) - size(leaves[a]));
  const sv: number[] = [], sa: number[] = [], sb: number[] = [], st: number[] = [];
  for (const k of order) {
    const l = leaves[k];
    const edge = (iA: number, jA: number, iB: number, jB: number, along: 'x' | 'z'): void => {
      const va = vertexOf[jA * NX + iA], vb = vertexOf[jB * NX + iB];
      const n0 = along === 'x' ? iA : jA, n1 = along === 'x' ? iB : jB;
      const c0 = along === 'x' ? xs[iA] : zs[jA], c1 = along === 'x' ? xs[iB] : zs[jB];
      for (let n = n0 + 1; n < n1; n++) {
        const node = along === 'x' ? jA * NX + n : n * NX + iA;
        const v = vertexOf[node];
        if (v < 0) continue;
        const c = along === 'x' ? xs[n] : zs[n];
        sv.push(v); sa.push(va); sb.push(vb); st.push((c - c0) / (c1 - c0));
      }
    };
    edge(l.i0, l.j0, l.i1, l.j0, 'x'); edge(l.i0, l.j1, l.i1, l.j1, 'x');
    edge(l.i0, l.j0, l.i0, l.j1, 'z'); edge(l.i1, l.j0, l.i1, l.j1, 'z');
  }
  const snaps: Snaps = { v: Int32Array.from(sv), a: Int32Array.from(sa), b: Int32Array.from(sb), t: Float64Array.from(st) };
  applySnaps(hv, snaps);
  h.out = hv;

  const index = new Uint32Array(leaves.length * 6);
  const cells = Math.max(0, (NX - 1) * (NZ - 1)), cellLeaf = leaves.length < 65536 ? new Uint16Array(cells) : new Uint32Array(cells);
  let q = 0;
  leaves.forEach((l, k) => {
    const a = vertexOf[l.j0 * NX + l.i0], b = vertexOf[l.j0 * NX + l.i1], c = vertexOf[l.j1 * NX + l.i0], d = vertexOf[l.j1 * NX + l.i1];
    setLeafTriangles(index, q, a, b, c, d, hv);
    q += 6;
    for (let j = l.j0; j < l.j1; j++) for (let i = l.i0; i < l.i1; i++) cellLeaf[j * (NX - 1) + i] = k;
  });
  const leaf = Math.max(NX, NZ) < 65536 ? new Uint16Array(leaves.length * 4) : new Uint32Array(leaves.length * 4);
  leaves.forEach((l, k) => { leaf[k * 4] = l.i0; leaf[k * 4 + 1] = l.i1; leaf[k * 4 + 2] = l.j0; leaf[k * 4 + 3] = l.j1; });
  return { nodeOf, vertexOf, leaf, cellLeaf, snaps, index };
}

/** Height of the drawn surface at (x, z): the leaf's two triangles, with the same diagonal rule the index buffer uses. */
export function leafSurface(xs: ArrayLike<number>, zs: ArrayLike<number>, m: AdaptiveMesh, x: number, z: number, vh: (v: number) => number): number {
  const NX = xs.length;
  const find = (a: ArrayLike<number>, v: number): number => {
    let lo = 0, hi = a.length - 2;
    if (v <= a[0]) return 0;
    if (v >= a[a.length - 1]) return a.length - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (a[mid] <= v) lo = mid; else hi = mid - 1; }
    return lo;
  };
  const ci = find(xs, x), cj = find(zs, z);
  const q = m.cellLeaf[cj * (NX - 1) + ci] * 4, li0 = m.leaf[q], li1 = m.leaf[q + 1], lj0 = m.leaf[q + 2], lj1 = m.leaf[q + 3];
  const u = Math.max(0, Math.min(1, (x - xs[li0]) / (xs[li1] - xs[li0])));
  const v = Math.max(0, Math.min(1, (z - zs[lj0]) / (zs[lj1] - zs[lj0])));
  leafCorners(m.index, q >> 2, corner);
  const ya = vh(corner[0]), yb = vh(corner[1]), yc = vh(corner[2]), yd = vh(corner[3]);
  if (Math.abs(ya - yd) <= Math.abs(yb - yc)) {
    return v >= u ? ya + v * (yc - ya) + u * (yd - yc) : ya + u * (yb - ya) + v * (yd - yb);
  }
  return u + v <= 1 ? ya + u * (yb - ya) + v * (yc - ya) : yd + (1 - u) * (yc - yd) + (1 - v) * (yb - yd);
}
