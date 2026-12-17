/**
 * figureGeometry.ts
 * The procedural body of the figure kit, at three levels of detail. Every limb is a smooth lofted tube (elliptical rings along an axis with
 * tapering radii), so shoulders, elbows, knees, calves, necks and fingers have real volume instead of boxes. Each part carries its part id and
 * limb id in the `aPL` attribute (see figureDims: P and L) and the vertex shader in figureKit poses it: legs and arms hinge at the hip /
 * knee and shoulder / elbow, feet roll at the ankle, the head turns on the neck.
 *
 * LOD ladder (triangles for the whole geometry, optional parts such as tools and gear included; a test holds it to FIGURE_TRI_BUDGET):
 *   near  8 sided tubes, a modelled face (nose, ears), hands with four fingers and a thumb, full hair and gear
 *   mid   6 sided tubes, mitten hands, simple hair and gear
 *   far   4 sided tubes, no hands or face parts, hair as a cap, umbrella canopy only
 * Pure THREE geometry, no DOM, no textures. Deterministic.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ANKLE_Y, ELBOW_Y, EYE_Y, FOREARM, HAND_LEN, HAND_Y, HEAD_C, HEAD_RX, HEAD_RY, HEAD_RZ, HIP_X, HIP_Y, GRIP_DX, GRIP_DZ, KNEE_Y, L, PL_HC, PL_K, PL_LIMB0, PL_METAL, P,
  SHOULDER_Y, SH_X, UPPER_ARM, type FigureLod,
} from './figureDims';

interface Ring { y: number; rx: number; rz?: number; cx?: number; cz?: number }
type Caps = 'both' | 'top' | 'bottom' | 'none';

/** A tube lofted along +y through elliptical rings (outward normals, smooth sides, flat caps). `swap` lofts along z instead (y and z exchanged). */
export function loft(rings: Ring[], seg: number, caps: Caps = 'both', swap = false, arc?: readonly [number, number]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  if (rings[rings.length - 1].y < rings[0].y) rings = [...rings].reverse();          // (rings run bottom to top, whichever way they were listed)
  const n = rings.length;
  // an arc (radians from +x toward +z) makes an open strip instead of a closed tube: seg + 1 vertices per ring, no caps
  const per = arc ? seg + 1 : seg;
  if (arc) caps = 'none';
  for (const r of rings) for (let i = 0; i < per; i++) {
    const a = arc ? arc[0] + (arc[1] - arc[0]) * i / seg : (i / seg) * Math.PI * 2;
    pos.push((r.cx ?? 0) + r.rx * Math.cos(a), r.y, (r.cz ?? 0) + (r.rz ?? r.rx) * Math.sin(a));
  }
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < seg; i++) {
    const i1 = arc ? i + 1 : (i + 1) % seg;
    const a = k * per + i, b = k * per + i1, c = (k + 1) * per + i, d = (k + 1) * per + i1;
    idx.push(b, a, c, b, c, d);
  }
  const addCap = (k: number, up: boolean): void => {
    const r = rings[k], base = pos.length / 3;
    pos.push(r.cx ?? 0, r.y, r.cz ?? 0);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push((r.cx ?? 0) + r.rx * Math.cos(a), r.y, (r.cz ?? 0) + (r.rz ?? r.rx) * Math.sin(a));
    }
    for (let i = 0; i < seg; i++) {
      const p0 = base + 1 + i, p1 = base + 1 + (i + 1) % seg;
      if (up) idx.push(base, p1, p0); else idx.push(base, p0, p1);
    }
  };
  if (caps === 'both' || caps === 'bottom') addCap(0, false);
  if (caps === 'both' || caps === 'top') addCap(n - 1, true);
  if (swap) {
    for (let i = 0; i < pos.length; i += 3) { const y = pos[i + 1]; pos[i + 1] = pos[i + 2]; pos[i + 2] = y; }
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A tapered tube between two points. */
function tubeBetween(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, seg: number, caps: Caps = 'both', mid?: number): THREE.BufferGeometry {
  const len = a.distanceTo(b);
  const rings: Ring[] = [{ y: 0, rx: r0 }];
  if (mid) rings.push({ y: len * 0.5, rx: (r0 + r1) / 2 * mid });
  rings.push({ y: len, rx: r1 });
  const g = loft(rings, seg, caps);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}


/**
 * A tube swept along a path: rings perpendicular to the path (elliptical: `rx` across the first frame axis, `rz` across the second), radii per point, smooth sides,
 * a flat cap at the tip (and optionally at the start). Used for fingers and the nose bridge, where a lofted tube along +y cannot curl.
 */
function sweep(path: THREE.Vector3[], radii: ReadonlyArray<readonly [number, number]>, seg: number, ref = new THREE.Vector3(1, 0, 0), capStart = false): THREE.BufferGeometry {
  const n = path.length, pos: number[] = [], idx: number[] = [], centers: THREE.Vector3[] = [];
  for (let k = 0; k < n; k++) {
    const t = (k === 0 ? path[1].clone().sub(path[0]) : k === n - 1 ? path[k].clone().sub(path[k - 1]) : path[k + 1].clone().sub(path[k - 1])).normalize();
    const u = new THREE.Vector3().crossVectors(t, ref).normalize(), v = new THREE.Vector3().crossVectors(t, u).normalize();
    centers.push(path[k]);
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a) * radii[k][0], d = Math.sin(a) * radii[k][1];
      pos.push(path[k].x + u.x * c + v.x * d, path[k].y + u.y * c + v.y * d, path[k].z + u.z * c + v.z * d);
    }
  }
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < seg; i++) {
    const i1 = (i + 1) % seg, a = k * seg + i, b = k * seg + i1, c = (k + 1) * seg + i, d = (k + 1) * seg + i1;
    idx.push(b, a, c, b, c, d);
  }
  const cap = (k: number, up: boolean): void => {
    const base = pos.length / 3;
    pos.push(centers[k].x, centers[k].y, centers[k].z);
    for (let i = 0; i < seg; i++) { const q = (k * seg + i) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); }
    for (let i = 0; i < seg; i++) { const p0 = base + 1 + i, p1 = base + 1 + (i + 1) % seg; if (up) idx.push(base, p1, p0); else idx.push(base, p0, p1); }
  };
  cap(n - 1, true);
  if (capStart) cap(0, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // make the faces point outward whichever way the frame turned: test the first side quad against its ring center
  const P = g.attributes.position as THREE.BufferAttribute, N = g.attributes.normal as THREE.BufferAttribute;
  const out = new THREE.Vector3(P.getX(0) - centers[0].x, P.getY(0) - centers[0].y, P.getZ(0) - centers[0].z);
  if (out.dot(new THREE.Vector3(N.getX(0), N.getY(0), N.getZ(0))) < 0) {
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

/** An ellipsoid (UV sphere) with radii (rx, ry, rz) at (x, y, z). */
function ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, seg = 6, rows = 3): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, rows);
  g.scale(rx, ry, rz);
  g.translate(x, y, z);
  return g;
}

/**
 * Hand vertex codes for the grip pose: the vertex shader rebuilds a gripped hand analytically from (part kind, ring, side index), so the relaxed hand and the fist
 * share one set of triangles. kind 1 palm, 2 thumb, 3 to 6 fingers (index to little), 7 mid mitten, 8 mid thumb. `capRings` lists the ring of each cap in the order the
 * generator pushed them (a cap is its centre vertex, then a copy of the ring); a centre vertex gets side index 7. The code rides in aPL above bit 11.
 */
function tagHand(g: THREE.BufferGeometry, kind: number, seg: number, rings: number, capRings: number[]): THREE.BufferGeometry {
  const n = g.attributes.position.count, codes = new Float32Array(n);
  for (let v = 0; v < rings * seg; v++) codes[v] = 1 + kind + 16 * Math.floor(v / seg) + 64 * (v % seg);
  let at = rings * seg;
  for (const k of capRings) {
    codes[at++] = 1 + kind + 16 * k + 64 * 7;
    for (let i = 0; i < seg; i++) codes[at++] = 1 + kind + 16 * k + 64 * i;
  }
  g.setAttribute('aHc', new THREE.BufferAttribute(codes, 1));
  return g;
}

/** A box with its edges rounded (two segments per side pushed onto a rounded shell): packs, boxes, a vest. */
function roundBox(w: number, h: number, d: number, r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const ix = w / 2 - r, iy = h / 2 - r, iz = d / 2 - r, v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.set(Math.max(-ix, Math.min(ix, v.x)), Math.max(-iy, Math.min(iy, v.y)), Math.max(-iz, Math.min(iz, v.z)));
    const dir = v.clone().sub(c);
    if (dir.lengthSq() > 1e-12) dir.normalize().multiplyScalar(r);
    p.setXYZ(i, c.x + dir.x + x, c.y + dir.y + y, c.z + dir.z + z);
  }
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** The skull profile: ring height (-1 chin to +1 crown), width and depth factors, forward shift (figure units). Mid and far use this one. */
const SKULL: ReadonlyArray<readonly [number, number, number, number]> = [
  [-1.0, 0.24, 0.3, 0.014], [-0.86, 0.6, 0.68, 0.012], [-0.6, 0.82, 0.88, 0.004], [-0.25, 0.97, 0.99, 0.0],
  [0.1, 1.0, 1.0, 0.0], [0.45, 0.94, 0.95, -0.002], [0.75, 0.74, 0.78, -0.003], [0.93, 0.43, 0.47, -0.003], [1.0, 0.06, 0.06, -0.003],
];
/** The near skull: a squarer chin and a jaw angle under the ear, cheekbones, a flat brow and forehead, a rounder back of the head. */
const SKULL_N: ReadonlyArray<readonly [number, number, number, number]> = [
  [-1.0, 0.2, 0.26, 0.016], [-0.93, 0.44, 0.54, 0.0155], [-0.82, 0.64, 0.72, 0.012], [-0.68, 0.79, 0.83, 0.006], [-0.5, 0.89, 0.92, 0.002],
  [-0.28, 0.985, 0.99, 0.0], [-0.05, 1.0, 1.0, 0.0], [0.2, 0.975, 1.0, 0.001], [0.45, 0.94, 0.95, -0.002], [0.7, 0.78, 0.82, -0.003],
  [0.88, 0.52, 0.58, -0.003], [0.97, 0.24, 0.27, -0.003], [1.0, 0.02, 0.02, -0.003],
];
type SkullTable = ReadonlyArray<readonly [number, number, number, number]>;
function skullRings(grow = 1, from = -1, to = 1, forward = 0, keep?: readonly number[], table: SkullTable = SKULL): Ring[] {
  return table.filter((s, i) => s[0] >= from - 1e-6 && s[0] <= to + 1e-6 && (!keep || keep.includes(i))).map(s => ({
    y: HEAD_C + s[0] * HEAD_RY * grow, rx: HEAD_RX * s[1] * grow, rz: HEAD_RZ * s[2] * grow, cz: 0.002 + s[3] + forward,
  }));
}
/** The skull surface at height t (-1..1) and angle a (0 = +x, pi/2 = front): the table is interpolated, so hair shells follow the head exactly. */
function skullPoint(t: number, a: number, grow: number, table: SkullTable = SKULL_N): [number, number, number] {
  let k = 0;
  while (k < table.length - 2 && table[k + 1][0] < t) k++;
  const u = Math.max(0, Math.min(1, (t - table[k][0]) / (table[k + 1][0] - table[k][0])));
  const f = (i: number): number => table[k][i] + (table[k + 1][i] - table[k][i]) * u;
  return [HEAD_RX * f(1) * grow * Math.cos(a), HEAD_C + t * HEAD_RY * grow, 0.002 + f(3) + HEAD_RZ * f(2) * grow * Math.sin(a)];
}
/**
 * A hair shell: a skin of the skull, `grow` times its size, between a lower rim (height t of the skull per angle: the hairline in front, the sideburn at the
 * ear, the nape behind) and a top ring, over `a0..a1` (an arc or the full circle). Open at the rim, so the edge reads as a hairline with a step down to the skull.
 */
function hairShell(grow: number, rim: (a: number) => number, top: number, seg: number, rows: number, a0 = 0, a1 = Math.PI * 2, crown = true): THREE.BufferGeometry {
  const full = Math.abs(a1 - a0 - Math.PI * 2) < 1e-6, per = full ? seg : seg + 1;
  const pos: number[] = [], idx: number[] = [];
  for (let k = 0; k <= rows; k++) for (let i = 0; i < per; i++) {
    const a = a0 + (a1 - a0) * i / seg, r0 = rim(a), t = r0 + (top - r0) * (k / rows);
    // a little puff in the middle rows so the shell has body, not a skin
    const puff = 1 + 0.075 * Math.sin(Math.PI * Math.min(1, k / rows)) * (0.75 + 0.25 * Math.abs(Math.cos(a)));
    const [x, y, z] = skullPoint(Math.min(0.985, t), a, grow * puff);
    pos.push(x, y, z);
  }
  for (let k = 0; k < rows; k++) for (let i = 0; i < seg; i++) {
    const i1 = full ? (i + 1) % seg : i + 1;
    const a = k * per + i, b = k * per + i1, c = (k + 1) * per + i, d = (k + 1) * per + i1;
    idx.push(b, a, c, b, c, d);
  }
  if (crown && full) {
    const [x, y, z] = skullPoint(1, 0, grow * 1.0), base = pos.length / 3;
    pos.push(x, y, z);
    for (let i = 0; i < seg; i++) idx.push(rows * per + (i + 1) % seg, rows * per + i, base);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Leg axis half-width: a little inside the hip pivot so the thighs sit within the width of the hips. */
const LEG_X = HIP_X - 0.0032;
const SEG: Record<FigureLod, { body: number; head: number; fine: number }> = {
  near: { body: 8, head: 10, fine: 5 },
  mid: { body: 6, head: 7, fine: 4 },
  far: { body: 4, head: 5, fine: 3 },
};

export interface FigureBuild { geometry: THREE.BufferGeometry; triangles: number; /** triangles per part id (for budgeting) */ byPart: number[] }

/** Build the merged figure geometry of one LOD with the aPL (part + limb) vertex attribute. */
export function buildFigure(lod: FigureLod): FigureBuild {
  const parts: THREE.BufferGeometry[] = [];
  const byPart: number[] = [];
  const S = SEG[lod], near = lod === 'near', far = lod === 'far';
  const add = (g: THREE.BufferGeometry, part: number, limb: number = L.NONE, metal = false): void => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    ng.deleteAttribute('uv');
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const n = ng.attributes.position.count;
    byPart[part] = (byPart[part] ?? 0) + n / 3;
    const base = part + (limb + PL_LIMB0) * PL_K + (metal ? PL_METAL : 0), hc = ng.getAttribute('aHc') as THREE.BufferAttribute | undefined;
    const pl = new Float32Array(n).fill(base);
    if (hc) { for (let i = 0; i < n; i++) pl[i] = base + PL_HC * hc.getX(i); ng.deleteAttribute('aHc'); }
    ng.setAttribute('aPL', new THREE.BufferAttribute(pl, 1));
    parts.push(ng);
  };
  const mirror = (g: THREE.BufferGeometry, side: number): THREE.BufferGeometry => {
    if (side > 0) return g;
    // reflect in x: positions and normals, then fix the winding
    const p = g.attributes.position as THREE.BufferAttribute, nrm = g.attributes.normal as THREE.BufferAttribute | undefined;
    for (let i = 0; i < p.count; i++) p.setX(i, -p.getX(i));
    if (nrm) for (let i = 0; i < nrm.count; i++) nrm.setX(i, -nrm.getX(i));
    if (g.index) { const ix = g.index; for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); } }
    else if (p.count % 3 === 0) {
      for (let i = 0; i < p.count; i += 3) {
        for (const a of [p, nrm]) if (a) { const x = a.getX(i + 1), y = a.getY(i + 1), z = a.getZ(i + 1); a.setXYZ(i + 1, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2)); a.setXYZ(i + 2, x, y, z); }
      }
    }
    return g;
  };
  const both = (make: (side: number) => THREE.BufferGeometry, part: number, limb: number, metal = false): void => {
    for (const side of [1, -1]) add(make(side), part, side * limb, metal);
  };
  // detail level: 2 near, 1 mid, 0 far
  const D = near ? 2 : far ? 0 : 1;
  const bs = S.body;
  /** A rounded box at the near LOD, a plain box otherwise. */
  const rbox = (w: number, h: number, d: number, r: number, x: number, y: number, z: number): THREE.BufferGeometry => (D >= 2 ? roundBox(w, h, d, r, x, y, z) : box(w, h, d, x, y, z));
  const pick = <T,>(a: T[], idx: number[][]): T[] => idx[D].map(i => a[i]);

  // ---- trunk ----
  // one smooth skin from the hem to the neck base: hips, waist, ribcage, chest, the shoulder girdle and the slope of the trapezius into the neck
  const torso: Ring[] = [
    { y: 0.246, rx: 0.0478, rz: 0.0312, cz: -0.001 }, { y: 0.264, rx: 0.0470, rz: 0.0308, cz: -0.002 }, { y: 0.292, rx: 0.0395, rz: 0.0272 },
    { y: 0.318, rx: 0.0350, rz: 0.0246 }, { y: 0.348, rx: 0.0408, rz: 0.0292, cz: 0.002 }, { y: 0.378, rx: 0.0478, rz: 0.0328, cz: 0.003 },
    { y: 0.405, rx: 0.0528, rz: 0.0332, cz: 0.002 }, { y: 0.423, rx: 0.0566, rz: 0.0312, cz: 0.0 }, { y: 0.4325, rx: 0.0548, rz: 0.0285, cz: -0.001 },
    { y: SHOULDER_Y + 0.002, rx: 0.0445, rz: 0.0246 }, { y: SHOULDER_Y + 0.010, rx: 0.0292, rz: 0.0216 }, { y: SHOULDER_Y + 0.0165, rx: 0.0188, rz: 0.0186 },
  ];
  add(loft(pick(torso, [[0, 5, 8, 11], [0, 3, 5, 7, 9, 11], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]]), bs, 'top'), P.SHIRT);
  // pelvis block: the trousers' seat and the tops of both thighs
  if (!far) add(loft([{ y: HIP_Y - 0.034, rx: 0.031, rz: 0.0245 }, { y: HIP_Y - 0.01, rx: 0.0445, rz: 0.03 }, { y: HIP_Y + 0.03, rx: 0.039, rz: 0.028 }], bs, D === 1 ? 'bottom' : 'both'), P.PANTS);
  // belt: a dark band standing proud of the waist (near and mid), with a buckle plate at the front (near)
  if (!far) add(loft([{ y: 0.29, rx: 0.0412, rz: 0.0286 }, { y: 0.2965, rx: 0.0418, rz: 0.029 }, { y: 0.303, rx: 0.0398, rz: 0.0278 }].filter((_, i) => near || i !== 0), bs), P.BELT);
  if (near) add(box(0.012, 0.009, 0.004, 0, 0.2965, 0.0305), P.BELT);
  // collar (the shirt's neckline): a turned collar band, flared at the top edge
  if (near) add(loft([{ y: SHOULDER_Y + 0.0, rx: 0.0232, rz: 0.0222 }, { y: SHOULDER_Y + 0.0105, rx: 0.0205, rz: 0.0196 }, { y: SHOULDER_Y + 0.0185, rx: 0.0222, rz: 0.0212 }], bs, 'none'), P.SHIRT);

  // ---- legs ----
  // thigh: the seat and the full upper thigh, tapering to the knee. The last ring (at the knee) is shared with the shin: the vertex shader bends the leg by a
  // share of the knee angle that grows across the knee zone (figureDims KNEE_ZONE), so there is one skin across the joint and no ball
  const thigh: Ring[] = [
    { y: HIP_Y + 0.006, rx: 0.0285, rz: 0.0305, cx: LEG_X }, { y: 0.243, rx: 0.0268, rz: 0.0298, cx: LEG_X + 0.0004 }, { y: 0.208, rx: 0.0228, rz: 0.0262, cx: LEG_X + 0.0006 },
    { y: KNEE_Y + 0.026, rx: 0.0188, rz: 0.0218, cx: LEG_X + 0.0006 }, { y: KNEE_Y + 0.013, rx: 0.0172, rz: 0.0198, cx: LEG_X + 0.0005 }, { y: KNEE_Y, rx: 0.0162, rz: 0.0186, cx: LEG_X + 0.0005, cz: 0.0004 },
  ];
  both(side => mirror(loft(pick(thigh, [[0, 5], [0, 5], [0, 1, 2, 3, 4, 5]]), bs), side), P.PANTS, L.THIGH);
  // shin: from the knee, the calf bulge behind, the narrow ankle and a trouser hem that flares a little over the shoe
  const shin: Ring[] = [
    { y: KNEE_Y, rx: 0.0162, rz: 0.0186, cx: LEG_X + 0.0005, cz: 0.0004 }, { y: KNEE_Y - 0.013, rx: 0.0176, rz: 0.0202, cx: LEG_X + 0.0005, cz: -0.0018 },
    { y: KNEE_Y - 0.026, rx: 0.0194, rz: 0.0222, cx: LEG_X + 0.0005, cz: -0.0038 }, { y: 0.097, rx: 0.0198, rz: 0.0230, cx: LEG_X + 0.0005, cz: -0.0055 },
    { y: 0.074, rx: 0.0150, rz: 0.0168, cx: LEG_X + 0.0005, cz: -0.003 }, { y: 0.056, rx: 0.0130, rz: 0.0140, cx: LEG_X + 0.0005 }, { y: 0.047, rx: 0.0156, rz: 0.0160, cx: LEG_X + 0.0005 },
    { y: ANKLE_Y + 0.004, rx: 0.0160, rz: 0.0164, cx: LEG_X + 0.0005 },
  ];
  both(side => mirror(loft(pick(shin, [[0, 7], [0, 3, 7], [0, 1, 2, 3, 4, 5, 6, 7]]), bs, D === 1 ? 'bottom' : 'both'), side), P.PANTS, L.SHIN);
  // shoes: a rounded shoe with heel, ankle opening, instep, ball and a toe box; lofted along z (the ring `y` is the forward position, `rx` the half width,
  // `rz` the height radius and `cz` the height of the center)
  const shoe: Ring[] = [
    { y: -0.026, rx: 0.0105, rz: 0.0105, cx: LEG_X + 0.0005, cz: 0.0125 }, { y: -0.018, rx: 0.0125, rz: 0.018, cx: LEG_X + 0.0005, cz: 0.0185 }, { y: 0.004, rx: 0.014, rz: 0.0215, cx: LEG_X + 0.0005, cz: 0.0205 },
    { y: 0.024, rx: 0.0152, rz: 0.017, cx: LEG_X + 0.0005, cz: 0.016 }, { y: 0.04, rx: 0.015, rz: 0.0118, cx: LEG_X + 0.0005, cz: 0.0108 }, { y: 0.052, rx: 0.0118, rz: 0.0088, cx: LEG_X + 0.0005, cz: 0.009 },
    { y: 0.059, rx: 0.006, rz: 0.005, cx: LEG_X + 0.0005, cz: 0.0055 },
  ];
  if (!far) both(side => mirror(loft(pick(shoe, [[], [0, 2, 5], [0, 1, 2, 3, 4, 5, 6]]), bs, 'both', true), side), P.SHOE, L.SHIN);

  // boot shaft (collapsed unless boots are worn): a leather tube from the ankle up the shin
  if (!far) both(side => mirror(loft([{ y: ANKLE_Y + 0.002, rx: 0.0158, rz: 0.0165, cx: LEG_X + 0.0005 }, { y: 0.075, rx: 0.0185, rz: 0.0195, cx: LEG_X + 0.0005 }, { y: 0.105, rx: 0.0198, rz: 0.0208, cx: LEG_X + 0.0005, cz: -0.002 }].filter((_, i) => i !== 1), bs, 'none'), side), P.BOOT, L.SHIN);

  // ---- arms ----
  // upper arm: a rounded deltoid that melts into the shoulder slope (its top sits below the girdle line, not above it), the full upper arm, then a taper to the elbow.
  // The last ring (at the elbow) is shared with the forearm; the vertex shader bends the arm by a share of the elbow angle that grows across the elbow zone.
  const upper: Ring[] = [
    { y: SHOULDER_Y - 0.0005, rx: 0.0085, rz: 0.0105, cx: SH_X - 0.011 }, { y: SHOULDER_Y - 0.006, rx: 0.0158, rz: 0.0176, cx: SH_X - 0.0045 },
    { y: SHOULDER_Y - 0.0175, rx: 0.0202, rz: 0.0218, cx: SH_X }, { y: SHOULDER_Y - 0.036, rx: 0.0196, rz: 0.0210, cx: SH_X }, { y: SHOULDER_Y - 0.056, rx: 0.0162, rz: 0.0176, cx: SH_X },
    { y: ELBOW_Y + 0.016, rx: 0.0138, rz: 0.0148, cx: SH_X }, { y: ELBOW_Y + 0.008, rx: 0.0132, rz: 0.0142, cx: SH_X }, { y: ELBOW_Y, rx: 0.0128, rz: 0.0138, cx: SH_X },
  ];
  const cuffY = ELBOW_Y - FOREARM * 0.82, wristY = ELBOW_Y - FOREARM;
  if (far) {
    // one tube per arm: at this distance the elbow cannot be seen to bend
    both(side => mirror(loft([{ y: SHOULDER_Y - 0.012, rx: 0.0175, cx: SH_X }, { y: wristY - HAND_LEN * 0.8, rx: 0.0115, cx: SH_X }], bs), side), P.SHIRT, L.UPPER);
  } else {
    both(side => mirror(loft(pick(upper, [[], [0, 2, 7], [0, 1, 2, 3, 4, 5, 6, 7]]), bs), side), P.SHIRT, L.UPPER);
    // forearm: the sleeve (full just under the elbow, narrowing to the wrist) to a cuff band that stands a little proud; bare skin and the hand below
    const fore: Ring[] = [
      { y: ELBOW_Y, rx: 0.0128, rz: 0.0138, cx: SH_X }, { y: ELBOW_Y - 0.008, rx: 0.0131, rz: 0.0140, cx: SH_X }, { y: ELBOW_Y - 0.016, rx: 0.0134, rz: 0.0142, cx: SH_X },
      { y: ELBOW_Y - FOREARM * 0.5, rx: 0.0112, rz: 0.0120, cx: SH_X },
      { y: cuffY + 0.007, rx: 0.0098, rz: 0.0104, cx: SH_X }, { y: cuffY + 0.0055, rx: 0.0124, rz: 0.0128, cx: SH_X }, { y: cuffY, rx: 0.0126, rz: 0.013, cx: SH_X },
    ];
    both(side => mirror(loft(pick(fore, [[], [0, 6], [0, 1, 2, 3, 4, 5, 6]]), bs), side), P.SHIRT, L.FORE);
    both(side => mirror(loft([{ y: cuffY + 0.002, rx: 0.0094, rz: 0.0100, cx: SH_X }, { y: wristY, rx: 0.0082, rz: 0.009, cx: SH_X }], bs, 'none'), side), P.SKIN, L.FORE);
    if (near) {
      // hand, relaxed and half closed: the palm hangs facing the thigh (thin across x, wide across z), the thumb splays forward and down from the base of
      // the palm, the four fingers curl in toward the palm (more toward the little finger), each one a single swept tube bending at its knuckles
      const W = wristY;
      const palm: Ring[] = [
        { y: W + 0.004, rx: 0.0088, rz: 0.0096, cx: SH_X }, { y: W - 0.010, rx: 0.0064, rz: 0.0128, cx: SH_X - 0.0004 },
        { y: W - 0.026, rx: 0.0060, rz: 0.0126, cx: SH_X - 0.0008, cz: 0.0006 }, { y: W - 0.035, rx: 0.0054, rz: 0.0118, cx: SH_X - 0.0014 },
      ];
      both(side => mirror(tagHand(loft(palm, 6, 'both'), 1, 6, 4, [0, 3]), side), P.SKIN, L.FORE);
      const thumb = [[-0.0010, -0.008, 0.0072, 0.0064, 0.0060], [-0.0030, -0.017, 0.0128, 0.0052, 0.0050], [-0.0050, -0.0265, 0.0172, 0.0044, 0.0042], [-0.0068, -0.0345, 0.0198, 0.0038, 0.0036]];
      both(side => mirror(tagHand(sweep(thumb.map(t => new THREE.Vector3(SH_X + t[0], W + t[1], t[2])), thumb.map(t => [t[3], t[4]] as const), 5, new THREE.Vector3(1, 0, 0)), 2, 5, 4, [3]), side), P.SKIN, L.FORE);
      const FL = [0.98, 1.0, 0.94, 0.78], CURL = [0, 0.05, 0.12, 0.2], SEGL = [0.0150, 0.0112, 0.0090], PHI = [0.3, 0.85, 1.35];
      for (let f = 0; f < 4; f++) {
        const z0 = 0.0100 - f * 0.0066, pts = [new THREE.Vector3(SH_X - 0.0014, W - 0.031, z0)], rad: Array<readonly [number, number]> = [[0.0036 * FL[f] ** 0.5, 0.0034 * FL[f] ** 0.5]];
        for (let k = 0; k < 3; k++) {
          const phi = PHI[k] + CURL[f] * (0.4 + 0.3 * k), prev = pts[k];
          pts.push(new THREE.Vector3(prev.x - Math.sin(phi) * SEGL[k] * FL[f], prev.y - Math.cos(phi) * SEGL[k] * FL[f], prev.z + z0 * 0.06));
          const r = 0.0036 - 0.0003 * (k + 1);
          rad.push([r * FL[f] ** 0.5, (r - 0.0002) * FL[f] ** 0.5]);
        }
        both(side => mirror(tagHand(sweep(pts, rad, 4, new THREE.Vector3(1, 0, 0)), 3 + f, 4, 4, [3]), side), P.SKIN, L.FORE);
      }
    } else {
      // mid: a mitten with its thumb splayed
      const W = wristY;
      both(side => mirror(tagHand(loft([{ y: W + 0.003, rx: 0.0090, rz: 0.0092, cx: SH_X }, { y: W - 0.028, rx: 0.0062, rz: 0.0128, cx: SH_X - 0.0006 }, { y: W - 0.056, rx: 0.0044, rz: 0.0108, cx: SH_X - 0.0040 }], 4, 'both'), 7, 4, 3, [0, 2]), side), P.SKIN, L.FORE);
      both(side => mirror(tagHand(tubeBetween(new THREE.Vector3(SH_X - 0.001, W - 0.008, 0.007), new THREE.Vector3(SH_X - 0.006, W - 0.034, 0.0185), 0.0052, 0.0036, 3, 'top'), 8, 3, 2, [1]), side), P.SKIN, L.FORE);
    }
  }

  // ---- neck and head ----
  // neck: a column that flares into the trapezius at the base and tilts forward under the skull
  if (!far) add(loft([{ y: SHOULDER_Y - 0.008, rx: 0.0172, rz: 0.0168, cz: 0.0 }, { y: SHOULDER_Y + 0.02, rx: 0.0130, rz: 0.0134, cz: 0.003 }, { y: HEAD_C - HEAD_RY + 0.012, rx: 0.0126, rz: 0.0130, cz: 0.005 }].filter((_, i) => near || i !== 1), near ? 8 : 5, 'none'), P.SKIN);
  const headTable = near ? SKULL_N : SKULL;
  const skullKeep = near ? undefined : D === 1 ? [0, 2, 5, 8] : [0, 3, 6, 8];
  add(loft(skullRings(1, -1, 1, 0, skullKeep, headTable), S.head, 'both'), P.SKIN);
  if (near) {
    // ears, nose, brow ridge, cheekbones and chin: relief so the face is not an egg
    for (const side of [1, -1]) {
      add(ball(0.0042, 0.0098, 0.0075, side * (HEAD_RX * 0.99), EYE_Y - 0.006, -0.003, 5, 3), P.SKIN);
    }
    add(ball(0.0042, 0.0072, 0.0068, 0, EYE_Y - 0.0092, HEAD_RZ * 0.96 + 0.0015, 6, 4), P.SKIN);
    add(ball(0.0028, 0.0028, 0.0034, 0, EYE_Y - 0.0148, HEAD_RZ * 0.97 + 0.0055, 5, 3), P.SKIN);
    // brow ridges: one arched ridge over each eye (low and heavy at the nose, peaking above the iris, falling away to the temple), following the skull's curve
    for (const side of [1, -1]) {
      const bp = [[0.0035, 0.0100], [0.0120, 0.0132], [0.0192, 0.0122], [0.0256, 0.0078]].map(([x, dy]) => new THREE.Vector3(side * x, EYE_Y + dy, HEAD_RZ * 0.99 * Math.sqrt(Math.max(0.05, 1 - (x / (HEAD_RX * 0.99)) ** 2)) + 0.0028));
      add(sweep(bp, [[0.0030, 0.0026], [0.0034, 0.0029], [0.0031, 0.0026], [0.0024, 0.0020]], 4, new THREE.Vector3(0, 1, 0)), P.SKIN);
      // the lower orbital rim under each eye and the cheek mass below it, so the eye sits in a socket and the nose runs into the cheek in a curve
      add(ball(0.0074, 0.0020, 0.0040, side * 0.0122, EYE_Y - 0.0064, HEAD_RZ * 0.955, 5, 3), P.SKIN);
      add(ball(0.0098, 0.0078, 0.0062, side * 0.0168, EYE_Y - 0.0172, HEAD_RZ * 0.83, 6, 3), P.SKIN);
    }
    add(ball(0.0085, 0.0052, 0.0058, 0, EYE_Y - 0.0335, HEAD_RZ * 0.9 + 0.006, 5, 3), P.SKIN);
    // a nose bridge running from between the brows down into the nose, nostril wings either side of the tip
    add(sweep([new THREE.Vector3(0, EYE_Y + 0.0045, HEAD_RZ * 0.93), new THREE.Vector3(0, EYE_Y - 0.004, HEAD_RZ * 0.955 + 0.0022), new THREE.Vector3(0, EYE_Y - 0.0125, HEAD_RZ * 0.97 + 0.0042)],
      [[0.0030, 0.0022], [0.0027, 0.0030], [0.0030, 0.0034]], 4, new THREE.Vector3(1, 0, 0)), P.SKIN);
    for (const side of [1, -1]) add(ball(0.0017, 0.0022, 0.0023, side * 0.0040, EYE_Y - 0.0136, HEAD_RZ * 0.965 + 0.0022, 4, 2), P.SKIN);
    // lips: an upper and a fuller lower lip either side of the painted mouth line, and eyelids: a heavy upper lid over each eye
    add(ball(0.0078, 0.0022, 0.0034, 0, EYE_Y - 0.0213, HEAD_RZ * 0.955 + 0.0016, 6, 3), P.SKIN);
    add(ball(0.0070, 0.0027, 0.0036, 0, EYE_Y - 0.0257, HEAD_RZ * 0.945 + 0.0014, 6, 3), P.SKIN);
    for (const side of [1, -1]) add(ball(0.0066, 0.0021, 0.0042, side * 0.0125, EYE_Y + 0.0034, HEAD_RZ * 0.985, 5, 3), P.SKIN);
  }

  // ---- hair: stacked shells over the skull, each with its own rim ----
  {
    const rows = D >= 2 ? 5 : 2, hs = S.head;
    // base cap: the hairline high on the forehead, sideburns to the ear, down to the nape behind
    const baseRim = (a: number): number => -0.3 + 0.78 * Math.pow(Math.max(0, Math.sin(a)), 2.2) - 0.28 * Math.pow(Math.max(0, -Math.sin(a)), 1.5);
    add(hairShell(1.085, baseRim, 0.985, hs, rows), P.HAIR);
    if (!far) {
      // fringe: a second shell over the front, its rim low on the brow and ragged at the ends (shown for some hair, not for buzz cuts)
      const fr = (a: number): number => 0.5 - 0.2 * Math.pow(Math.cos((a - Math.PI / 2) * 1.55), 2) + 0.1 * Math.sin(a * 11 + 0.6) + 0.07 * Math.cos(a);
      add(hairShell(1.125, fr, 0.8, D >= 2 ? 8 : 4, D >= 2 ? 3 : 2, Math.PI / 2 - 1.0, Math.PI / 2 + 1.0, false), P.FRINGE);
      // thin hair: only a band round the sides and back, the crown bare
      const hr = (a: number): number => -0.34 + 0.12 * Math.pow(Math.max(0, Math.sin(a)), 3) - 0.2 * Math.pow(Math.max(0, -Math.sin(a)), 1.4);
      add(hairShell(1.07, hr, -0.02, hs, D >= 2 ? 2 : 1, 0, Math.PI * 2, false), P.HORSE);
    }
  }
  if (!far) {
    // long hair: a fall over the back and shoulders, wider at the crown, ends a little apart
    const fall: Ring[] = [
      { y: SHOULDER_Y + 0.055, rx: 0.0345, rz: 0.019, cz: -0.024 }, { y: SHOULDER_Y + 0.02, rx: 0.036, rz: 0.017, cz: -0.036 },
      { y: SHOULDER_Y - 0.02, rx: 0.036, rz: 0.0145, cz: -0.041 }, { y: SHOULDER_Y - 0.06, rx: 0.031, rz: 0.012, cz: -0.043 }, { y: SHOULDER_Y - 0.082, rx: 0.02, rz: 0.009, cz: -0.043 },
    ];
    add(loft(pick(fall, [[], [0, 2, 4], [0, 1, 2, 3, 4]]), bs, 'bottom'), P.LONGHAIR);
    add(ball(0.0145, 0.0125, 0.0135, 0, HEAD_C + 0.032, -0.034, near ? 6 : 4, near ? 3 : 2), P.BUN);
    add(tubeBetween(new THREE.Vector3(0, HEAD_C + 0.014, -0.037), new THREE.Vector3(0, HEAD_C - 0.052, -0.05), 0.0125, 0.0055, near ? 6 : 4, 'bottom', near ? 1.18 : undefined), P.TAIL);
    add(loft(skullRings(1.07, -1, -0.12, 0.005, near ? undefined : [0, 3], headTable), near ? 9 : 5, 'bottom', false, [Math.PI * 0.0, Math.PI * 1.0]), P.BEARD);
    if (near) add(ball(0.0125, 0.0042, 0.006, 0, EYE_Y - 0.0215, HEAD_RZ * 0.95, 5, 3), P.BEARD);
    // headwear brim / visor
    add(box(0.05, 0.005, 0.034, 0, HEAD_C + 0.026, 0.04), P.BRIM);
  }

  // ---- clothing and gear ----
  if (!far) {
    add(rbox(0.098, 0.19, 0.01, 0.004, 0, 0.3, 0.042), P.APRON);
    add(D >= 2
      ? mergeGeometries([roundBox(0.118, 0.115, 0.074, 0.012, 0, SHOULDER_Y - 0.075, 0).toNonIndexed(), roundBox(0.09, 0.03, 0.02, 0.006, 0, SHOULDER_Y - 0.12, 0.045).toNonIndexed()])!
      : mergeGeometries([box(0.118, 0.115, 0.074, 0, SHOULDER_Y - 0.075, 0).toNonIndexed(), box(0.09, 0.03, 0.02, 0, SHOULDER_Y - 0.12, 0.045).toNonIndexed()])!, P.VEST);
    if (near) add(box(0.026, 0.05, 0.016, -0.04, SHOULDER_Y - 0.045, 0.052), P.RADIO);
    add(loft([{ y: SHOULDER_Y - 0.004, rx: 0.036, rz: 0.03 }, { y: SHOULDER_Y + 0.026, rx: 0.0225, rz: 0.021 }], near ? 8 : 6, 'none'), P.SCARF);
    add(rbox(0.1, 0.17, 0.07, 0.014, 0, SHOULDER_Y - 0.09, -0.06), P.RUCK);
  }
  add(rbox(0.086, 0.12, 0.044, 0.01, 0, SHOULDER_Y - 0.075, -0.054), P.PACK);

  // umbrella held in the raised +x hand (collapsed unless it rains): a slanted shaft and an 8 panel canopy over the head
  const UMB_ARM = -0.75, UMB_EL = 0.45;
  const hand = new THREE.Vector3();
  {
    // elbow after the shoulder swings by UMB_ARM, hand after the forearm folds a further UMB_EL
    const sA = UMB_ARM, eA = UMB_ARM - UMB_EL;
    const el = new THREE.Vector3(SH_X, SHOULDER_Y - UPPER_ARM * Math.cos(sA), -UPPER_ARM * Math.sin(sA));
    hand.set(SH_X, el.y - (FOREARM + 0.03) * Math.cos(eA), el.z - (FOREARM + 0.03) * Math.sin(eA));
  }
  const top = new THREE.Vector3(0.035, 0.665, 0.055);
  const shaftDir = top.clone().sub(hand);
  const shaft = new THREE.CylinderGeometry(0.006, 0.006, shaftDir.length() + 0.05, 4);
  shaft.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), shaftDir.clone().normalize()));
  shaft.translate((hand.x + top.x) / 2, (hand.y + top.y) / 2, (hand.z + top.z) / 2);
  if (near) add(shaft, P.UMB_SHAFT);
  const canopy = new THREE.ConeGeometry(0.17, 0.075, far ? 6 : 8, 1, false);
  canopy.translate(top.x, top.y - 0.03, top.z);
  add(canopy, P.UMB_CANOPY);
  if (!far) {
    // mortarboard: a 24 cm square board on top of the cap, turned a little
    const board = new THREE.BoxGeometry(0.1, 0.008, 0.1); board.rotateY(0.2); board.translate(0, HEAD_C + 0.05, -0.004); add(board, P.BOARD);
    // cardboard box (or an armload of logs) held at the chest
    add(rbox(0.12, 0.085, 0.09, 0.008, 0, SHOULDER_Y - 0.13, 0.105), P.BOX);
  }

  // ---- tools, authored with the arm hanging (hand at HAND_Y), carried by the forearm so they follow the elbow ----
  if (!far) {
    const rod = (r: number, len: number, x: number, y0: number, y1: number): THREE.BufferGeometry => { const g = new THREE.CylinderGeometry(r, r, len, near ? 5 : 4); g.translate(x, (y0 + y1) / 2, 0); return g; };
    const hx = SH_X, hy = HAND_Y;
    // the handles are held in a fist: they run along the forearm a little inward of the wrist line and forward of it (figureDims GRIP_DX, GRIP_DZ)
    const held = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.translate(GRIP_DX, 0, GRIP_DZ);
    add(held(rod(0.008, 0.26, hx, hy + 0.025, hy - 0.235)), P.AXE, L.FORE);
    add(held(box(0.012, 0.035, 0.055, hx, hy - 0.215, -0.012)), P.AXE, L.FORE, true);
    add(held(rod(0.007, 0.5, hx, hy + 0.05, hy - 0.45)), P.HOE, L.FORE);
    add(held(box(0.06, 0.035, 0.008, hx, hy - 0.45, 0.012)), P.HOE, L.FORE, true);
    const rifle = new THREE.BoxGeometry(0.016, 0.42, 0.024);
    rifle.rotateZ(0.95); rifle.translate(0, SHOULDER_Y - 0.1, 0.1);
    add(rifle, P.RIFLE, L.NONE, true);
    const stock = new THREE.BoxGeometry(0.02, 0.1, 0.032);
    stock.rotateZ(0.95); stock.translate(0.11, SHOULDER_Y - 0.175, 0.1);
    add(stock, P.RIFLE, L.NONE);
    for (const side of [1, -1]) {
      const b = new THREE.CylinderGeometry(0.032, 0.026, 0.055, near ? 8 : 5);
      b.translate(side * hx, hy - 0.055, 0);
      add(b, P.BUCKET, side * L.FORE, true);
    }
    add(held(rod(0.006, 0.13, hx, hy + 0.025, hy - 0.105)), P.HAMMER, L.FORE);
    add(held(box(0.018, 0.018, 0.045, hx, hy - 0.1, 0)), P.HAMMER, L.FORE, true);
  }

  const g = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  g.computeBoundingSphere();
  return { geometry: g, triangles: g.attributes.position.count / 3, byPart };
}

/** The shared immutable base geometry of each LOD (positions, normals, aPL); layers reference these attributes and add their own instance attributes. */
const BASE: Partial<Record<FigureLod, FigureBuild>> = {};
export function baseFigure(lod: FigureLod): FigureBuild { return (BASE[lod] ??= buildFigure(lod)); }
