/**
 * Where a county road stops (docs/layout/regions139.md): the turnaround a dead-end road ends in, with its striped barricade,
 * and the stop signs where a side road meets the county road. Built from the road's own surface material plus one small
 * painted mesh. 1 unit is 20 ft: a stop sign's face is 30 in, its foot 5 ft up; a barricade is 4 ft high.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ROAD_W, CORNER_R, TURNAROUND_R, type CountyRoad } from './countyRoad';

type Ground = (x: number, z: number) => number;

/** The turnaround's surface: a round pad, crowned a hair, its rim rolled under the ground like the road's shoulder. */
export function turnaroundGeometry(cx: number, cz: number, r: number, ground: Ground): THREE.BufferGeometry {
  const S = 36, K = [0.33, 0.66, 0.92, 1, 1.1], pos: number[] = [cx, ground(cx, cz) + 0.024, cz], uv: number[] = [0.7, 0], col: number[] = [1, 1, 1], idx: number[] = [];
  for (let i = 0; i < S; i++) {
    const a = i / S * Math.PI * 2;
    for (const k of K) {
      const x = cx + Math.cos(a) * r * k, z = cz + Math.sin(a) * r * k, e = Math.max(0, (k - 0.92) / 0.18);
      pos.push(x, ground(x, z) + (k > 1 ? -0.03 : 0.022 - 0.004 * k), z);
      // (one side of the surface texture only: its middle carries the center line)
      uv.push(0.64 + 0.26 * (0.5 + 0.5 * Math.cos(a) * k), Math.sin(a) * k * r);
      col.push(1 - 0.5 * e, 1 - 0.4 * e, 1 - 0.64 * e);
    }
  }
  const n = K.length, at = (i: number, k: number) => 1 + (i % S) * n + k;
  for (let i = 0; i < S; i++) {
    idx.push(0, at(i + 1, 0), at(i, 0));
    for (let k = 0; k < n - 1; k++) idx.push(at(i, k), at(i + 1, k), at(i, k + 1), at(i + 1, k), at(i + 1, k + 1), at(i, k + 1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** One rounded corner where the county road ends at a cross road (`side` +1 / -1: the corner past the place, or on its side): the pavement between the two roads' edges and the curb return. */
export function cornerGeometry(c: CountyRoad, side: 1 | -1, ground: Ground): THREE.BufferGeometry {
  const e = c.end!, sd = c.side!, N = 10, h1 = ROAD_W / 2, h2 = ROAD_W * 0.43, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
  // `a` out from the county road's center line, `b` back from the cross road's
  const at = (a: number, b: number, lift: number, dark: number): void => {
    const z0 = e.z - e.dir * b, x = c.x(z0) + side * a, z = b < h2 + CORNER_R * 0.6 ? sd.z(x) - e.dir * b : z0;
    pos.push(x, ground(x, z) + lift, z); uv.push(0.64 + 0.26 * (a / (h1 + CORNER_R)), b); col.push(1 - 0.5 * dark, 1 - 0.4 * dark, 1 - 0.64 * dark);
  };
  const ka = h1 - 0.08, kb = h2 - 0.08, K = [0.35, 0.7, 1];
  at(ka, kb, 0.018, 0);
  for (let i = 0; i <= N; i++) {
    const f = (i / N) * Math.PI / 2, a = h1 + CORNER_R * (1 - Math.cos(f)), b = h2 + CORNER_R * (1 - Math.sin(f));
    for (const k of K) at(ka + (a - ka) * k, kb + (b - kb) * k, 0.02, k === 1 ? 0.3 : 0);
    at(a + 0.12 * Math.cos(f), b + 0.12 * Math.sin(f), -0.03, 1);
  }
  const n = K.length + 1, v = (i: number, k: number) => 1 + i * n + k, flip = side * e.dir > 0;
  const tri = (p: number, q: number, r: number) => (flip ? idx.push(p, r, q) : idx.push(p, q, r));
  for (let i = 0; i < N; i++) {
    tri(0, v(i, 0), v(i + 1, 0));
    for (let k = 0; k < n - 1; k++) { tri(v(i, k), v(i, k + 1), v(i + 1, k)); tri(v(i + 1, k), v(i, k + 1), v(i + 1, k + 1)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** The two rounded corners of a T, in the road's own surface. */
export function buildCorners(c: CountyRoad, ground: Ground, surface: THREE.Material): THREE.Mesh {
  const parts = ([1, -1] as const).map(s => cornerGeometry(c, s, ground)), m = new THREE.Mesh(mergeGeometries(parts), surface);
  m.name = 'road_corners'; m.receiveShadow = true; for (const p of parts) p.dispose();
  return m;
}

const tinted = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
  const q = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), n = q.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  q.setAttribute('color', new THREE.BufferAttribute(a, 3)); q.deleteAttribute('uv');
  return q;
};
const RED = 0xb02a22, WHITE = 0xe8e6de, POST = 0x7d8184;
const painted = (parts: THREE.BufferGeometry[], name: string): THREE.Mesh => {
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
  m.name = name; m.castShadow = true; for (const p of parts) p.dispose();
  return m;
};

/** The end of a dead-end road: the turnaround and, on its far rim, a barricade of three striped boards on two posts. */
export function buildRoadEnd(c: CountyRoad, ground: Ground, surface: THREE.Material): THREE.Object3D[] {
  const e = c.end!, cx = c.x(e.z), out: THREE.Object3D[] = [];
  const pad = new THREE.Mesh(turnaroundGeometry(cx, e.z, TURNAROUND_R, ground), surface);
  pad.name = 'road_turnaround'; pad.receiveShadow = true; out.push(pad);
  const z = e.z + e.dir * (TURNAROUND_R + 0.3), W = 0.62, parts: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) { const x = cx + s * W * 0.4, y = ground(x, z); parts.push(tinted(new THREE.BoxGeometry(0.02, 0.3, 0.02).translate(x, y + 0.1, z), POST)); }
  const y0 = (ground(cx - W * 0.4, z) + ground(cx + W * 0.4, z)) / 2;
  for (const h of [0.08, 0.145, 0.21]) for (let i = 0; i < 8; i++) parts.push(tinted(new THREE.BoxGeometry(W / 8, 0.036, 0.008).translate(cx + (i - 3.5) * W / 8, y0 + h, z - e.dir * 0.014), i % 2 ? RED : WHITE));
  out.push(painted(parts, 'road_barricade'));
  return out;
}

/** Stop signs: on the side road's right-hand verge where it meets the county road, or on the county road's own where it ends at a cross road. */
export function stopSigns(c: CountyRoad, ground: Ground): THREE.Mesh {
  const sd = c.side!, e = c.end, off = ROAD_W / 2 + 0.24, parts: THREE.BufferGeometry[] = [];
  /** `dx, dz`: the way the driver who must stop is heading. */
  const put = (x: number, z: number, dx: number, dz: number): void => {
    const px = x - dz * off, pz = z + dx * off, y = ground(px, pz), ry = Math.atan2(-dx, -dz);
    parts.push(tinted(new THREE.CylinderGeometry(0.006, 0.006, 0.42, 5).translate(px, y + 0.17, pz), POST));
    const face = (r: number, d: number, hex: number) => parts.push(tinted(new THREE.CylinderGeometry(r, r, 0.004, 8).rotateY(Math.PI / 8).rotateX(Math.PI / 2).rotateY(ry).translate(px - dx * d, y + 0.34, pz - dz * d), hex));
    face(0.062, 0.008, WHITE); face(0.054, 0.0105, RED);
  };
  if (e?.kind === 'tee') { const z = e.z - e.dir * (ROAD_W / 2 + CORNER_R + 0.25); put(c.x(z), z, 0, e.dir); }
  else if (sd.x0 > c.x(0) - 8) { const x = sd.x0 + ROAD_W / 2 + 0.5; put(x, sd.z(x), -1, 0); }
  else { const x = sd.x1 - ROAD_W / 2 - CORNER_R - 0.25; put(x, sd.z(x), 1, 0); }
  return painted(parts, 'stop_signs');
}
