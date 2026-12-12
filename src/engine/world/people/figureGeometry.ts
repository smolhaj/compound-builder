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
  ANKLE_Y, ELBOW_Y, EYE_Y, FOREARM, HAND_LEN, HAND_Y, HEAD_C, HEAD_RX, HEAD_RY, HEAD_RZ, HIP_X, HIP_Y, KNEE_Y, L, PL_K, PL_LIMB0, PL_METAL, P,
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

/** An ellipsoid (UV sphere) with radii (rx, ry, rz) at (x, y, z). */
function ball(rx: number, ry: number, rz: number, x: number, y: number, z: number, seg = 6, rows = 3): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, seg, rows);
  g.scale(rx, ry, rz);
  g.translate(x, y, z);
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

/** Scale a geometry about a point. */
function grow(g: THREE.BufferGeometry, k: number, cx: number, cy: number, cz: number): THREE.BufferGeometry {
  g.translate(-cx, -cy, -cz); g.scale(k, k, k); g.translate(cx, cy, cz);
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

/** The skull profile: ring height (-1 chin to +1 crown), width and depth factors, forward shift (figure units). */
const SKULL: ReadonlyArray<readonly [number, number, number, number]> = [
  [-1.0, 0.24, 0.3, 0.014], [-0.86, 0.6, 0.68, 0.012], [-0.6, 0.82, 0.88, 0.004], [-0.25, 0.97, 0.99, 0.0],
  [0.1, 1.0, 1.0, 0.0], [0.45, 0.94, 0.95, -0.002], [0.75, 0.74, 0.78, -0.003], [0.93, 0.43, 0.47, -0.003], [1.0, 0.06, 0.06, -0.003],
];
function skullRings(grow = 1, from = -1, to = 1, forward = 0, keep?: readonly number[]): Ring[] {
  return SKULL.filter((s, i) => s[0] >= from - 1e-6 && s[0] <= to + 1e-6 && (!keep || keep.includes(i))).map(s => ({
    y: HEAD_C + s[0] * HEAD_RY * grow, rx: HEAD_RX * s[1] * grow, rz: HEAD_RZ * s[2] * grow, cz: 0.002 + s[3] + forward,
  }));
}

const SEG: Record<FigureLod, { body: number; head: number; fine: number }> = {
  near: { body: 8, head: 10, fine: 5 },
  mid: { body: 6, head: 7, fine: 4 },
  far: { body: 4, head: 5, fine: 3 },
};

export interface FigureBuild { geometry: THREE.BufferGeometry; triangles: number }

/** Build the merged figure geometry of one LOD with the aPL (part + limb) vertex attribute. */
export function buildFigure(lod: FigureLod): FigureBuild {
  const parts: THREE.BufferGeometry[] = [];
  const S = SEG[lod], near = lod === 'near', far = lod === 'far';
  const add = (g: THREE.BufferGeometry, part: number, limb: number = L.NONE, metal = false): void => {
    const ng = g.index ? g.toNonIndexed() : g;
    if (ng !== g) g.dispose();
    ng.deleteAttribute('uv');
    if (!ng.attributes.normal) ng.computeVertexNormals();
    const n = ng.attributes.position.count;
    ng.setAttribute('aPL', new THREE.BufferAttribute(new Float32Array(n).fill(part + (limb + PL_LIMB0) * PL_K + (metal ? PL_METAL : 0)), 1));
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
  const torso: Ring[] = [
    { y: HIP_Y - 0.016, rx: 0.0455, rz: 0.03 }, { y: 0.318, rx: 0.0335, rz: 0.0235 }, { y: 0.375, rx: 0.047, rz: 0.0315 },
    { y: SHOULDER_Y - 0.035, rx: 0.0525, rz: 0.0325 }, { y: SHOULDER_Y - 0.016, rx: 0.0545, rz: 0.03 }, { y: SHOULDER_Y - 0.005, rx: 0.049, rz: 0.027 },
    { y: SHOULDER_Y + 0.004, rx: 0.037, rz: 0.024 }, { y: SHOULDER_Y + 0.012, rx: 0.021, rz: 0.019 },
  ];
  add(loft(pick(torso, [[0, 3, 6], [0, 2, 3, 5, 7], [0, 1, 2, 3, 4, 5, 6, 7]]), bs, D === 1 ? 'top' : 'both'), P.SHIRT);
  // pelvis block: the trousers' seat and the tops of both thighs
  if (!far) add(loft([{ y: HIP_Y - 0.052, rx: 0.037, rz: 0.027 }, { y: HIP_Y - 0.01, rx: 0.042, rz: 0.03 }, { y: HIP_Y + 0.03, rx: 0.039, rz: 0.028 }], bs, D === 1 ? 'bottom' : 'both'), P.PANTS);
  // belt: a dark band at the waist (near and mid)
  if (!far) add(loft([{ y: 0.293, rx: 0.0375, rz: 0.0262 }, { y: 0.2995, rx: 0.0392, rz: 0.0275 }, { y: 0.306, rx: 0.0372, rz: 0.0262 }].filter((_, i) => near || i !== 0), bs), P.BELT);
  // collar (the shirt's neckline)
  if (near) add(loft([{ y: SHOULDER_Y + 0.0, rx: 0.0225, rz: 0.021 }, { y: SHOULDER_Y + 0.017, rx: 0.0185, rz: 0.017 }], bs, 'none'), P.SHIRT);

  // ---- legs ----
  const thigh: Ring[] = [
    { y: HIP_Y + 0.006, rx: 0.0278, rz: 0.03, cx: HIP_X }, { y: (HIP_Y + KNEE_Y) / 2, rx: 0.0225, rz: 0.0255, cx: HIP_X }, { y: KNEE_Y + 0.004, rx: 0.0162, rz: 0.0182, cx: HIP_X + 0.0005 },
  ];
  both(side => mirror(loft(pick(thigh, [[0, 2], [0, 2], [0, 1, 2]]), bs), side), P.PANTS, L.THIGH);
  const shin: Ring[] = [
    { y: KNEE_Y + 0.002, rx: 0.0162, rz: 0.0182, cx: 0.0255 }, { y: KNEE_Y - 0.034, rx: 0.0205, rz: 0.0232, cx: 0.0255, cz: -0.005 }, { y: ANKLE_Y + 0.036, rx: 0.0132, rz: 0.0142, cx: 0.0255 },
    { y: ANKLE_Y + 0.012, rx: 0.0128, rz: 0.0132, cx: 0.0255 }, { y: ANKLE_Y + 0.004, rx: 0.0152, rz: 0.016, cx: 0.0255 },
  ];
  both(side => mirror(loft(pick(shin, [[0, 4], [0, 1, 4], [0, 1, 2, 3, 4]]), bs, D === 1 ? 'bottom' : 'both'), side), P.PANTS, L.SHIN);
  if (!far) both(side => mirror(ball(0.0188, 0.0188, 0.0205, HIP_X + 0.0005, KNEE_Y, 0.001, near ? 6 : 4, near ? 3 : 2), side), P.PANTS, L.THIGH);
  // shoes: a rounded low shoe, heel behind the ankle, toe forward (boots are the same shape drawn taller by the shader); lofted along z (the ring `y` is the
  // forward position, `rz` the height radius and `cz` the height of the center)
  const shoe: Ring[] = [
    { y: -0.027, rx: 0.011, rz: 0.012, cx: 0.0255, cz: 0.014 }, { y: -0.016, rx: 0.0125, rz: 0.0185, cx: 0.0255, cz: 0.019 }, { y: 0.004, rx: 0.0138, rz: 0.021, cx: 0.0255, cz: 0.02 },
    { y: 0.026, rx: 0.0148, rz: 0.0165, cx: 0.0255, cz: 0.0155 }, { y: 0.045, rx: 0.0125, rz: 0.0108, cx: 0.0255, cz: 0.0098 }, { y: 0.055, rx: 0.007, rz: 0.005, cx: 0.0255, cz: 0.005 },
  ];
  if (!far) both(side => mirror(loft(pick(shoe, [[], [0, 2, 4, 5], [0, 1, 2, 3, 4, 5]]), bs, 'both', true), side), P.SHOE, L.SHIN);

  // boot shaft (collapsed unless boots are worn): a leather tube from the ankle up the shin
  if (!far) both(side => mirror(loft([{ y: ANKLE_Y + 0.002, rx: 0.0158, rz: 0.0165, cx: 0.0255 }, { y: 0.075, rx: 0.0185, rz: 0.0195, cx: 0.0255 }, { y: 0.105, rx: 0.0198, rz: 0.0208, cx: 0.0255, cz: -0.002 }].filter((_, i) => near || i !== 1), bs, near ? 'both' : 'none'), side), P.BOOT, L.SHIN);

  // ---- arms ----
  // upper arm: a rounded deltoid cap (rings narrowing to the top, leaning in to the neck line), then a taper to the elbow
  const upper: Ring[] = [
    { y: SHOULDER_Y + 0.008, rx: 0.0095, rz: 0.011, cx: SH_X - 0.006 }, { y: SHOULDER_Y + 0.001, rx: 0.0165, rz: 0.0178, cx: SH_X - 0.003 },
    { y: SHOULDER_Y - 0.014, rx: 0.0205, rz: 0.0218, cx: SH_X }, { y: SHOULDER_Y - 0.05, rx: 0.0168, rz: 0.0182, cx: SH_X }, { y: ELBOW_Y + 0.004, rx: 0.0124, rz: 0.0132, cx: SH_X },
  ];
  const cuffY = ELBOW_Y - FOREARM * 0.82, wristY = ELBOW_Y - FOREARM;
  if (far) {
    // one tube per arm: at this distance the elbow cannot be seen to bend
    both(side => mirror(loft([{ y: SHOULDER_Y - 0.012, rx: 0.0175, cx: SH_X }, { y: wristY - HAND_LEN * 0.8, rx: 0.0115, cx: SH_X }], bs), side), P.SHIRT, L.UPPER);
  } else {
    both(side => mirror(loft(pick(upper, [[], [0, 1, 4], [0, 1, 2, 3, 4]]), bs), side), P.SHIRT, L.UPPER);
    both(side => mirror(ball(0.0132, 0.0132, 0.0132, SH_X, ELBOW_Y, 0, near ? 5 : 4, near ? 3 : 2), side), P.SHIRT, L.UPPER);
    // forearm: the sleeve to the cuff, bare skin and hand below
    const fore: Ring[] = [{ y: ELBOW_Y + 0.002, rx: 0.0128, rz: 0.0135, cx: SH_X }, { y: ELBOW_Y - FOREARM * 0.45, rx: 0.0118, rz: 0.0124, cx: SH_X }, { y: cuffY + 0.007, rx: 0.0098, rz: 0.0104, cx: SH_X }, { y: cuffY + 0.005, rx: 0.0122, rz: 0.0126, cx: SH_X }, { y: cuffY, rx: 0.0124, rz: 0.0128, cx: SH_X }];
    both(side => mirror(loft(pick(fore, [[], [0, 4], [0, 1, 2, 3, 4]]), bs), side), P.SHIRT, L.FORE);
    both(side => mirror(loft([{ y: cuffY + 0.002, rx: 0.0092, rz: 0.0098, cx: SH_X }, { y: wristY, rx: 0.0082, rz: 0.009, cx: SH_X }], bs, 'none'), side), P.SKIN, L.FORE);
    if (near) {
      // hand: a flat palm, a thumb forward-inward, four curled fingers
      const hk = (m: THREE.BufferGeometry): THREE.BufferGeometry => grow(m, 1.4, SH_X, wristY + 0.004, 0);
      both(side => mirror(hk(loft([{ y: wristY + 0.004, rx: 0.0092, rz: 0.0078, cx: SH_X }, { y: wristY - 0.014, rx: 0.0128, rz: 0.0075, cx: SH_X }, { y: wristY - 0.034, rx: 0.0122, rz: 0.0068, cx: SH_X, cz: 0.002 }], 6, 'bottom')), side), P.SKIN, L.FORE);
      both(side => mirror(hk(tubeBetween(new THREE.Vector3(SH_X - 0.009, wristY - 0.01, 0.0045), new THREE.Vector3(SH_X - 0.0105, wristY - 0.04, 0.014), 0.0052, 0.0036, 5, 'both', 1.05)), side), P.SKIN, L.FORE);
      for (let f = 0; f < 4; f++) {
        const fx = SH_X - 0.0086 + f * 0.0058, len = [0.033, 0.039, 0.036, 0.029][f];
        both(side => mirror(hk(tubeBetween(new THREE.Vector3(fx, wristY - 0.034, 0.002), new THREE.Vector3(fx - 0.0004, wristY - 0.034 - len, 0.007 + 0.005 * (f === 0 ? 0 : 1)), 0.0038, 0.003, 5, 'both', 1)), side), P.SKIN, L.FORE);
      }
    } else {
      both(side => mirror(grow(loft([{ y: wristY + 0.003, rx: 0.0098, rz: 0.0078, cx: SH_X }, { y: wristY - HAND_LEN * 0.95, rx: 0.0082, rz: 0.0055, cx: SH_X, cz: 0.003 }], 4, 'both'), 1.35, SH_X, wristY + 0.003, 0), side), P.SKIN, L.FORE);
    }
  }

  // ---- neck and head ----
  const skullKeep = D >= 2 ? undefined : D === 1 ? [0, 2, 4, 6, 8] : [0, 3, 6, 8];
  if (!far) add(loft([{ y: SHOULDER_Y - 0.008, rx: 0.0155, rz: 0.0155, cz: 0.0 }, { y: SHOULDER_Y + 0.02, rx: 0.0128, rz: 0.0132, cz: 0.003 }, { y: HEAD_C - HEAD_RY + 0.012, rx: 0.0125, rz: 0.0128, cz: 0.005 }].filter((_, i) => near || i !== 1), near ? 8 : 5, 'none'), P.SKIN);
  add(loft(skullRings(1, -1, 1, 0, skullKeep), S.head, 'both'), P.SKIN);
  if (near) {
    // ears, nose, brow ridge and chin: a slight relief so the face is not an egg
    for (const side of [1, -1]) add(ball(0.0042, 0.0098, 0.0075, side * (HEAD_RX * 0.99), EYE_Y - 0.006, -0.003, 5, 3), P.SKIN);
    add(ball(0.0042, 0.0072, 0.0068, 0, EYE_Y - 0.0092, HEAD_RZ * 0.96 + 0.0015, 6, 4), P.SKIN);
    add(ball(0.0028, 0.0028, 0.0034, 0, EYE_Y - 0.0148, HEAD_RZ * 0.97 + 0.0055, 5, 3), P.SKIN);
    add(ball(0.0215, 0.0045, 0.008, 0, EYE_Y + 0.011, HEAD_RZ * 0.9 + 0.003, 6, 3), P.SKIN);
  }

  // ---- hair ----
  {
    const hr = 1.11;
    const hair = new THREE.SphereGeometry(1, S.head, D >= 2 ? 6 : D === 1 ? 3 : 2, 0, Math.PI * 2, 0, Math.PI * 0.54);
    hair.scale(HEAD_RX * hr, HEAD_RY * 1.06, HEAD_RZ * hr);
    hair.rotateX(-0.5);
    hair.translate(0, HEAD_C + 0.004, -0.003);
    add(hair, P.HAIR);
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
    add(loft(skullRings(1.07, -1, -0.12, 0.005, near ? undefined : [0, 3]), near ? 9 : 5, 'bottom', false, [Math.PI * 0.0, Math.PI * 1.0]), P.BEARD);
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
    if (near) add(rbox(0.026, 0.05, 0.016, 0.004, -0.04, SHOULDER_Y - 0.045, 0.052), P.RADIO);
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
    add(rod(0.008, 0.25, hx, hy + 0.02, hy - 0.23), P.AXE, L.FORE);
    add(box(0.012, 0.035, 0.055, hx, hy - 0.215, -0.012), P.AXE, L.FORE, true);
    add(rod(0.007, 0.5, hx, hy + 0.05, hy - 0.45), P.HOE, L.FORE);
    add(box(0.06, 0.035, 0.008, hx, hy - 0.45, 0.012), P.HOE, L.FORE, true);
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
    add(rod(0.006, 0.11, hx, hy + 0.01, hy - 0.1), P.HAMMER, L.FORE);
    add(box(0.018, 0.018, 0.045, hx, hy - 0.1, 0), P.HAMMER, L.FORE, true);
  }

  const g = mergeGeometries(parts)!;
  parts.forEach(p => p.dispose());
  g.computeBoundingSphere();
  return { geometry: g, triangles: g.attributes.position.count / 3 };
}

/** The shared immutable base geometry of each LOD (positions, normals, aPL); layers reference these attributes and add their own instance attributes. */
const BASE: Partial<Record<FigureLod, FigureBuild>> = {};
export function baseFigure(lod: FigureLod): FigureBuild { return (BASE[lod] ??= buildFigure(lod)); }
