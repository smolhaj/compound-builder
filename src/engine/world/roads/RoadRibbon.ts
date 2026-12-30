/**
 * RoadRibbon — a road surface draped on the terrain along a center line:
 * a strip subdivided across its width so it follows cross-slope, lifted a
 * hair above the ground with polygon offset, UVs in world units (u across
 * 0…1, v along the length). Gravel / dirt textures come from roadTextures.
 */
import * as THREE from 'three';

export type Pt = [number, number];

export function buildRibbon(line: readonly Pt[], width: number, ground: (x: number, z: number) => number, lift = 0.018, across = 4, tail = 0, stations?: ReadonlyArray<readonly [number, number]>): THREE.BufferGeometry {
  // `stations` ([place across 0..1, how much of the surface covers the ground there]) replaces the even spacing and writes the cover as vertex alpha: a worn edge (materials: vergeMaterial)
  if (stations) across = stations.length - 1;
  const col = stations ? new Float32Array(line.length * (across + 1) * 4).fill(1) : null;
  const n = line.length;
  // `tail`: the last `tail` units close in a round end (a dead-end drive does not stop square; gfx144: a long taper to a point read from the camp as a gray diamond standing on the grass)
  const cum: number[] = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = cum[n - 1] ?? 0;
  const taper = (i: number): number => { if (tail <= 0 || total < tail * 1.5) return 1; const t = Math.max(0, Math.min(1, (cum[i] - (total - tail)) / tail)); return Math.max(0.06, Math.sqrt(1 - t * t)); };
  // the last stretch also sinks into the ground (a fine pale tip floating a hair above the dirt read as a wedge from the air)
  const sink = (i: number): number => { if (tail <= 0 || total < tail * 1.5) return 0; const t = Math.max(0, Math.min(1, (cum[i] - (total - tail * 0.5)) / (tail * 0.5))); return lift * 1.5 * t; };
  const pos = new Float32Array(n * (across + 1) * 3);
  const uv = new Float32Array(n * (across + 1) * 2);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = line[i];
    const [ax, az] = line[Math.max(0, i - 1)], [bx, bz] = line[Math.min(n - 1, i + 1)];
    let tx = bx - ax, tz = bz - az;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = tz, nz = -tx;           // left normal
    if (i > 0) v += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    for (let k = 0; k <= across; k++) {
      const u = stations ? stations[k][0] : k / across, o = (u - 0.5) * width * taper(i);
      const px = x + nx * o, pz = z + nz * o;
      const q = i * (across + 1) + k;
      pos[q * 3] = px; pos[q * 3 + 1] = ground(px, pz) + lift - sink(i); pos[q * 3 + 2] = pz;
      uv[q * 2] = u; uv[q * 2 + 1] = v;
      if (col) col[q * 4 + 3] = stations![k][1];
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < across; k++) {
    const a = i * (across + 1) + k, b = a + 1, c = a + across + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Across a built drive: whole from a foot in, thinning to nothing at a ragged line a little outside the lane (`DRIVE_WORN` times its width). */
export const DRIVE_EDGE: ReadonlyArray<readonly [number, number]> = [[0, 0], [0.11, 1], [0.37, 1], [0.63, 1], [0.89, 1], [1, 0]];
export const DRIVE_WORN = 1.14;
/** Across-road stations of a crowned road, in road widths from the centre line: the shoulder starts at the surface edge and runs out under the ground. */
const CROWN_O = [-0.66, -0.57, -0.5, -0.25, 0, 0.25, 0.5, 0.57, 0.66];
/** Shoulder verge tint at its outer edge (multiplies the road texture's edge column). */
/** Height of the crowned surface over the ground it is laid on, `lat` units from the middle of a road `width` wide (0 on the verge): what drives and walks on it stands this much higher. */
export function crownLift(lat: number, width: number, crown = 0.014): number {
  const t = Math.abs(lat) / (width / 2);
  return t <= 1 ? 0.014 + crown * (1 - t * t) : Math.max(0, 0.014 * (1 - (t - 1) / 0.2));
}
const VERGE_TINT: [number, number, number] = [0.5, 0.6, 0.36];

/**
 * A county road with a believable section: a crowned surface (the centre a
 * little higher than the edges so water sheds), a short shoulder on each side
 * that rolls down and runs out under the ground (so the edge meets the terrain
 * mesh cleanly even where the mesh and the height function differ by a hair),
 * and a verge tint on the shoulder. `shoulder(z)` scales the shoulder width
 * (0 on a bridge deck, where the deck is its own geometry). One draw call.
 * UVs: u across the surface, folded back at its edge over the shoulder (one fixed column there drew every row of grain out into a rib across the verge),
 * v along in world units; a `color` attribute (RGBA) carries the verge fade: its tint, and how much of the shoulder still covers the grass.
 */
export function buildCrownedRibbon(line: readonly Pt[], width: number, ground: (x: number, z: number) => number, shoulder: (x: number, z: number) => number = () => 1, crown = 0.014): THREE.BufferGeometry {
  const n = line.length, S = CROWN_O.length;
  const pos = new Float32Array(n * S * 3), uv = new Float32Array(n * S * 2), col = new Float32Array(n * S * 4);
  let v = 0;
  for (let i = 0; i < n; i++) {
    const [x, z] = line[i];
    const [ax, az] = line[Math.max(0, i - 1)], [bx, bz] = line[Math.min(n - 1, i + 1)];
    let tx = bx - ax, tz = bz - az;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = tz, nz = -tx;
    if (i > 0) v += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    const sh = shoulder(x, z);
    for (let k = 0; k < S; k++) {
      const o0 = CROWN_O[k], edge = Math.abs(o0) > 0.5;
      // shoulder rows collapse onto the surface edge where there is no shoulder (a bridge deck)
      const o = edge ? Math.sign(o0) * (0.5 + (Math.abs(o0) - 0.5) * sh) : o0;
      const a = Math.abs(o0);
      const px = x + nx * o * width, pz = z + nz * o * width;
      let h: number;
      if (!edge) { const t = a / 0.5; h = 0.014 + crown * (1 - t * t); }
      else if (a < 0.6) h = 0.014; else h = -0.006;   // (level with the surface to where it has thinned out, then under: it used to dive at once, and the ground's facets cut a saw-toothed edge out of it)
      const q = i * S + k;
      pos[q * 3] = px; pos[q * 3 + 1] = ground(px, pz) + h; pos[q * 3 + 2] = pz;
      uv[q * 2] = edge ? (o0 < 0 ? a - 0.5 : 1.5 - a) : o0 + 0.5; uv[q * 2 + 1] = v;
      const f = edge ? (a < 0.6 ? 0.6 : 1) : 0;                  // verge fade: none on the surface, full at the outer edge
      for (let c = 0; c < 3; c++) col[q * 4 + c] = 1 + (VERGE_TINT[c] - 1) * f;
      col[q * 4 + 3] = !edge || sh <= 0 ? 1 : a < 0.6 ? 0.55 : 0;
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n - 1; i++) for (let k = 0; k < S - 1; k++) {
    const a = i * S + k, b = a + 1, c = a + S, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}


/** The turnaround's outline (u): `R` round the end of the drive, drawn out in a tongue `TONGUE` long back over the lane so there is no line where the two meet. */
export const TURN = { R: 0.62, TONGUE: 1.3, BACK: 0.14 } as const;
/** How far the worn gravel reaches from its middle at angle `th` off the way back up the drive (radians), for a lane `half` wide each side. Pure. */
export function turnReach(th: number, half: number): number {
  return Math.max(TURN.R, Math.min(TURN.TONGUE, half / Math.max(1e-3, Math.abs(Math.sin(th)))) * (Math.cos(th) > 0 ? 1 : 0));
}

/**
 * The worn, round turnaround where a drive ends in the yard: the gravel is whole in the middle, thins out over the last third and stops at a ragged line, with the loop the truck's
 * wheels have pressed a little darker. `end` is the end of the drive, `dir` the unit way it runs. One mesh of 224 triangles, draped on the ground.
 */
export function buildTurnaround(end: Pt, dir: Pt, half: number, ground: (x: number, z: number) => number, lift = 0.026): THREE.BufferGeometry {
  const N = 32, F = [0, 0.46, 0.66, 0.82, 1], A = [1, 1, 0.95, 0.45, 0], W = [1, 0.85, 0.92, 1, 1];
  const [dx, dz] = dir, cx = end[0] - dx * TURN.BACK, cz = end[1] - dz * TURN.BACK;
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  const rag = (i: number, k: number): number => { const s = Math.sin(i * 127.1 + k * 311.7 + end[0] * 17.3 + end[1] * 9.1) * 43758.5453; return s - Math.floor(s) - 0.5; };
  for (let k = 0; k < F.length; k++) for (let i = 0; i < N; i++) {
    const th = i / N * Math.PI * 2, r = turnReach(th, half) * F[k] * (1 + (k > 1 ? 0.14 : k > 0 ? 0.05 : 0) * rag(i, k));
    const b = Math.cos(th) * r, a = Math.sin(th) * r, x = cx - dx * b - dz * a, z = cz - dz * b + dx * a;
    pos.push(x, ground(x, z) + lift * (k === F.length - 1 ? 0.45 : 1), z);
    uv.push(x, z); col.push(W[k], W[k] * 0.99, W[k] * 0.97, A[k]);
  }
  for (let k = 0; k < F.length - 1; k++) for (let i = 0; i < N; i++) {
    const p = k * N + i, q = k * N + (i + 1) % N, s = p + N, t = q + N;
    if (k > 0) idx.push(p, q, s);
    idx.push(q, t, s);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // (faces up whichever way the drive runs)
  if (g.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

/** The worn corners where one drive runs into another: how wide they are at the join, and from how far out (center to center) they begin. */
export const FLARE = { WIDE: 0.45, FROM: 1.2 } as const;
/**
 * The corner a lane makes with the one it joins, worn round by wheels: a strip of gravel along each edge of `line` over its last stretch, widening as it nears `into`, whole at the
 * lane and gone at a ragged outer line. Only toward the other lane, or along it where the two meet square; never on the side that runs away from it. Draped on the ground.
 */
export function buildJoinFlare(line: readonly Pt[], into: readonly Pt[], half: number, ground: (x: number, z: number) => number, lift = 0.026): THREE.BufferGeometry {
  const off = (x: number, z: number): number => { let b = Infinity; for (let i = 1; i < into.length; i++) { const [ax, az] = into[i - 1], dx = into[i][0] - ax, dz = into[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); b = Math.min(b, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return b; };
  // (close stations over the last stretch: the lane's own are too far apart for a round corner)
  const st: Pt[] = [];
  for (let i = Math.max(1, line.length - 24); i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], k = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.12)); for (let j = 0; j < k; j++) st.push([ax + (bx - ax) * j / k, az + (bz - az) * j / k]); }
  st.push(line[line.length - 1]);
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], K = [-0.18, 0, 0.45, 0.75, 1], A = [0, 1, 1, 0.6, 0];
  for (const sg of [1, -1]) {
    let prev = -1;
    for (let i = 0; i < st.length; i++) {
      const [x, z] = st[i], d = off(x, z), p = st[Math.max(0, i - 1)], q = st[Math.min(st.length - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / l * sg, nz = -(q[0] - p[0]) / l * sg;
      const u = Math.max(0, Math.min(1, 1 - (d - half) / (FLARE.FROM - half)));
      // (how much nearer the other lane a step to this side gets: along it is 0, away from it is -1)
      const toward = d > 1e-3 ? (d - off(x + nx * 0.2, z + nz * 0.2)) / 0.2 : 0, side = Math.max(0, Math.min(1, 1 + 2 * toward)), wide = FLARE.WIDE * u * u * side;
      if (wide < 0.02) { prev = -1; continue; }
      const r0 = Math.sin(i * 12.9898 + sg * 78.233 + line[0][0]) * 43758.5453, rag = r0 - Math.floor(r0) - 0.5, base = pos.length / 3;
      K.forEach((k, n) => { const o = half + wide * k * (1 + (n > 2 ? 0.16 * rag : 0)), px = x + nx * o, pz = z + nz * o; pos.push(px, ground(px, pz) + lift * (n === K.length - 1 ? 0.45 : 1), pz); uv.push(px, pz); col.push(0.94, 0.93, 0.91, A[n] * Math.min(1, u * 1.6)); });
      if (prev >= 0) for (let n = 0; n < K.length - 1; n++) { const a = prev + n, b = a + 1, c = base + n, e = c + 1; if (sg > 0) idx.push(a, c, b, b, c, e); else idx.push(a, b, c, b, e, c); }
      prev = base;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx); g.computeVertexNormals();
  if (g.attributes.normal && g.attributes.normal.count && g.attributes.normal.getY(0) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}
