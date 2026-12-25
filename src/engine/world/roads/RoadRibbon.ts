/**
 * RoadRibbon — a road surface draped on the terrain along a center line:
 * a strip subdivided across its width so it follows cross-slope, lifted a
 * hair above the ground with polygon offset, UVs in world units (u across
 * 0…1, v along the length). Gravel / dirt textures come from roadTextures.
 */
import * as THREE from 'three';

export type Pt = [number, number];

export function buildRibbon(line: readonly Pt[], width: number, ground: (x: number, z: number) => number, lift = 0.018, across = 4, tail = 0): THREE.BufferGeometry {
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
      const u = k / across, o = (u - 0.5) * width * taper(i);
      const px = x + nx * o, pz = z + nz * o;
      const q = i * (across + 1) + k;
      pos[q * 3] = px; pos[q * 3 + 1] = ground(px, pz) + lift - sink(i); pos[q * 3 + 2] = pz;
      uv[q * 2] = u; uv[q * 2 + 1] = v;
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
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** Across-road stations of a crowned road, in road widths from the centre line: the shoulder starts at the surface edge and runs out under the ground. */
const CROWN_O = [-0.66, -0.57, -0.5, -0.25, 0, 0.25, 0.5, 0.57, 0.66];
/** Shoulder verge tint at its outer edge (multiplies the road texture's edge column). */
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
