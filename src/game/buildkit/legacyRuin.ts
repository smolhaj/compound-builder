/**
 * A legacy work after a fire (sim/construction.ts `burnStructure`): laid stone stands, everything else is gone. Until somebody starts the repair the building is a
 * black shell: soot licking up from every opening and down from the wall tops, the reveals and the inner faces charred, the roof timbers fallen in across a heap of
 * slate, ash and plaster, stubs of rafters on the wall plate. No scaffold and no new lumber stands there (`stoneLayers`). Once the repair has begun the heap is
 * carted out and the scaffold comes back (sim/legacyWorks.ts); the soot stays on the stone until the building is finished again.
 * Two meshes, made only for a burned building and dropped with the repair.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { isLegacyKind } from '../../sim/legacyDefs';
import { mulberry32 } from '../../sim/rng';
import type { Structure } from '../../sim/state';

/** One opening in an outside wall: its middle on the outer face, the way out, its foot, width and height (the building's own frame). */
export interface RuinHole { x: number; z: number; nx: number; nz: number; y: number; w: number; h: number }
/** What the builder tells of its shell (`group.userData.ruin`). */
export interface RuinPlan {
  /** Outer faces of the walls, floor, eave and wall thickness. */
  x0: number; x1: number; z0: number; z1: number; floorY: number; eaveY: number; t: number;
  holes: readonly RuinHole[];
  /** The gables' peak over the front and back walls. */
  ridgeY: number;
  /** Inside walls that stood, as blackened faces: middle, the way the face looks, length and height from `y`. */
  inner?: ReadonlyArray<{ x: number; z: number; nz: number; y: number; w: number; h: number }>;
  /** A round tower beside it: center, radius, wall thickness, wall top. */
  drum?: { x: number; z: number; r: number; t: number; top: number };
}
export type RuinState = '' | 'gutted' | 'mending';

/** Gutted until the first hour of repair, then a building site with sooty walls. */
export const ruinState = (st: Pick<Structure, 'kind' | 'roofLost' | 'done'>, finished: boolean): RuinState => (finished || !st.roofLost || !isLegacyKind(st.kind) ? '' : st.done > 0 ? 'mending' : 'gutted');

/** A wall foot (two ends in the building's own frame, the outside on the right hand walking from one to the other) in world space, with its outward normal: the contact shadow's strip. */
export function footOf(group: THREE.Object3D, q: readonly [number, number, number, number]): [number, number, number, number, number, number] {
  group.updateMatrixWorld(true);
  const a = new THREE.Vector3(q[0], 0, q[1]).applyMatrix4(group.matrixWorld), b = new THREE.Vector3(q[2], 0, q[3]).applyMatrix4(group.matrixWorld);
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [a.x, a.z, b.x, b.z, -(b.z - a.z) / l, (b.x - a.x) / l];
}

let _solid: THREE.MeshStandardMaterial | null = null, _soot: THREE.MeshStandardMaterial | null = null;
const solidMat = () => (_solid ??= Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), { name: 'legacy_char' }));
const sootMat = () => (_soot ??= Object.assign(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { name: 'legacy_soot' }));

const CHAR = [0x241d18, 0x2e2620, 0x1c1714], ASH = [0x77726c, 0x8d8780, 0x5c5650], SLATE = [0x5a6166, 0x484e52, 0x6c7173], PLASTER = [0xb0a898, 0x958d7f];
function solid(g: THREE.BufferGeometry, hex: number, m: THREE.Matrix4): THREE.BufferGeometry {
  const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); o.applyMatrix4(m); o.computeVertexNormals();
  const c = new THREE.Color(hex), n = o.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  o.setAttribute('color', new THREE.BufferAttribute(a, 3)); return o;
}
const M4 = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
/** A charred timber from one point to another. */
function beam(ax: number, ay: number, az: number, bx: number, by: number, bz: number, s: number, hex: number, tall = s * 1.3): THREE.BufferGeometry {
  const d = new THREE.Vector3(bx - ax, by - ay, bz - az), l = d.length();
  return solid(new THREE.BoxGeometry(s, tall, l), hex, new THREE.Matrix4().compose(new THREE.Vector3((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()), new THREE.Vector3(1, 1, 1)));
}
/** A patch of soot on a wall face: a grid in the face's own plane whose darkness is `f(u, v)` (u across 0 to 1, v up 0 to 1). */
function smear(x: number, z: number, nx: number, nz: number, y0: number, w: number, h: number, nu: number, nv: number, out: number, f: (u: number, v: number) => number, flare = 0): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, nu, nv).translate(0, h / 2, out), p = g.getAttribute('position'), a = new Float32Array(p.count * 4), c = new THREE.Color(0x0d0a08);
  for (let i = 0; i < p.count; i++) {
    const u = Math.max(0, Math.min(1, p.getX(i) / w + 0.5)), v = Math.max(0, Math.min(1, p.getY(i) / h));
    a[i * 4] = c.r; a[i * 4 + 1] = c.g; a[i * 4 + 2] = c.b; a[i * 4 + 3] = Math.max(0, Math.min(1, f(u, v)));
    p.setX(i, p.getX(i) * (1 + flare * v));
  }
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 4));
  return g.rotateY(Math.atan2(nx, nz)).translate(x, y0, z);
}

/** The burned shell's geometry: what lies and leans in it (`solid`), and the soot on the stone. */
export function ruinGeometry(p: RuinPlan, seed = 1): { solid: THREE.BufferGeometry; soot: THREE.BufferGeometry } {
  const r = mulberry32(seed + 71), S: THREE.BufferGeometry[] = [], K: THREE.BufferGeometry[] = [], pick = (a: readonly number[]) => a[Math.floor(r() * a.length)];
  const { x0, x1, z0, z1, floorY: y0, eaveY: yE, t } = p, W = x1 - x0, D = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = yE - y0;
  const wob = (u: number, k: number) => 0.5 + 0.5 * Math.sin(u * 17.3 * k + k * 5.1) * Math.cos(u * 7.7 + k);
  // soot: a plume up from every opening, the reveal charred
  for (const [i, o] of p.holes.entries()) {
    // (on a side wall the plume stops at the eave, and near a corner it does not flare: soot lies on stone, never on the air)
    const onSide = Math.abs(o.nx) > 0.5 && (Math.abs(o.x - x0) < 0.01 || Math.abs(o.x - x1) < 0.01), room = onSide ? yE - o.y - o.h : 1;
    const edge = (o.nx !== 0 ? Math.min(o.z - z0, z1 - o.z) : Math.min(o.x - x0, x1 - o.x)) - o.w / 2;
    const lick = Math.min(room, Math.min(0.3, 0.13 + o.w * 0.6) * (0.85 + r() * 0.4)), side = 0.05, flare = edge > 0.13 || !onSide && edge < 0 ? 0.35 : 0;
    K.push(smear(o.x, o.z, o.nx, o.nz, o.y + o.h - 0.004, o.w + 2 * side, lick, 8, 6, 0.0075, (u, v) => { const e = 1 - Math.pow(Math.abs(u * 2 - 1), 2.4); return (0.97 - v * v * 0.35) * Math.pow(1 - v, 0.75) * e * (0.8 + 0.3 * wob(u + v * 0.3, i + 1)) * 1.35; }, flare));
    for (const s of [-1, 1]) { const a = Math.atan2(o.nx, o.nz), off = s * (o.w / 2 + side / 2); K.push(smear(o.x + Math.cos(a) * off, o.z - Math.sin(a) * off, o.nx, o.nz, o.y + o.h * 0.25, side, o.h * 0.75, 3, 5, 0.007, (u, v) => (s > 0 ? 1 - u : u) * v * 0.85)); }
    const a = Math.atan2(o.nx, o.nz), put = (w: number, h: number, x: number, y: number) => S.push(solid(new THREE.BoxGeometry(w, h, t - 0.004).translate(x, y, -t / 2), pick(CHAR), new THREE.Matrix4().makeRotationY(a).setPosition(o.x, o.y, o.z)));
    for (const s of [-1, 1]) put(0.005, o.h, s * (o.w / 2 - 0.0025), o.h / 2);
    put(o.w, 0.005, 0, o.h - 0.0025);
  }
  // soot down from the wall tops outside, and the whole inner faces
  const faces: Array<[number, number, number, number, number]> = [[cx, z1, 0, 1, W], [cx, z0, 0, -1, W], [x1, cz, 1, 0, D], [x0, cz, -1, 0, D]];
  faces.forEach(([x, z, nx, nz, len], i) => {
    K.push(smear(x, z, nx, nz, yE - H * 0.34, len, H * 0.34, Math.ceil(len * 14), 5, 0.0065, (u, v) => v * v * (0.45 + 0.5 * wob(u, i + 2))));
    K.push(smear(x - nx * t, z - nz * t, -nx, -nz, y0, len - 2 * t, H, Math.ceil(len * 6), 5, 0.004, (u, v) => 0.72 + 0.2 * v + 0.1 * wob(u, i + 5)));
  });
  // the gables: black inside, smoked over outside from the eave up
  for (const [z, nz, i] of [[z1, 1, 1], [z0, -1, 2]] as const) {
    const gh = p.ridgeY - yE;
    K.push(smear(cx, z - nz * t, 0, -nz, yE, W - 2 * t, gh * 0.9, 8, 6, 0.005, (u, v) => 0.95 - 0.2 * v * wob(u, i), -1));
    K.push(smear(cx, z, 0, nz, yE, W, gh, 10, 6, 0.0065, (u, v) => (1 - v) * (0.45 + 0.45 * wob(u, i + 4)), -1));
  }
  for (const q of p.inner ?? []) K.push(smear(q.x, q.z, 0, q.nz, q.y, q.w, q.h, Math.ceil(q.w * 6), 4, 0.003, (u, v) => 0.74 + 0.2 * v + 0.08 * wob(u, 9)));
  // the grass round it burned off: black at the wall foot, ragged, gone about 14 ft out
  const M = 0.8, gd = (x: number, z: number): number => {
    const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1), d = Math.hypot(dx, dz);
    return p.drum ? Math.min(d, Math.max(0, Math.hypot(x - p.drum.x, z - p.drum.z) - p.drum.r)) : d;
  };
  const gx0 = x0 - M, gx1 = x1 + M, gz0 = (p.drum ? Math.min(z0, p.drum.z - p.drum.r) : z0) - M, gz1 = z1 + M, gw = gx1 - gx0, gl = gz1 - gz0;
  const grass = new THREE.PlaneGeometry(gw, gl, Math.ceil(gw * 10), Math.ceil(gl * 10)).rotateX(-Math.PI / 2).translate((gx0 + gx1) / 2, 0.008, (gz0 + gz1) / 2), gp = grass.getAttribute('position'), ga = new Float32Array(gp.count * 4), gc = new THREE.Color(0x120e0a);
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i), z = gp.getZ(i), reach = M * (0.62 + 0.2 * Math.sin(x * 5.1 + z * 2.3) + 0.14 * Math.sin(z * 9.7 - x * 6.1)), k = 1 - Math.min(1, gd(x, z) / reach);
    ga[i * 4] = gc.r; ga[i * 4 + 1] = gc.g; ga[i * 4 + 2] = gc.b; ga[i * 4 + 3] = 0.9 * Math.min(1, k * 1.7);
  }
  grass.deleteAttribute('uv'); grass.setAttribute('color', new THREE.BufferAttribute(ga, 4)); K.push(grass);
  // the floor under ash, a heap of slate and plaster down the middle, the timbers across it
  const in0 = x0 + t + 0.01, in1 = x1 - t - 0.01, iz0 = z0 + t + 0.01, iz1 = z1 - t - 0.01, iw = in1 - in0, id = iz1 - iz0;
  const heap = (ax: number, az: number, rx: number, rz: number, h: number, n: number) => {
    // (a low, lumpy mound, then the broken pieces lying on it)
    const mound = new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed(), q = mound.getAttribute('position');
    for (let i = 0; i < q.count; i++) { const X = q.getX(i), Z = q.getZ(i), k = 0.82 + 0.18 * Math.sin(X * 9 + Z * 7) * Math.cos(Z * 11 - X * 3); q.setXYZ(i, X * rx, q.getY(i) * h * k, Z * rz); }
    S.push(solid(mound, 0x4d453d, M4(ax, y0 + 0.004, az)));
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, d = Math.sqrt(r()) * 0.97, y = h * Math.sqrt(Math.max(0, 1 - d * d)), s = 0.02 + r() * 0.035, kind = r();
      const g = kind < 0.45 ? new THREE.BoxGeometry(s * 2, 0.006, s * 1.6) : kind < 0.75 ? new THREE.IcosahedronGeometry(s * 0.7, 0) : new THREE.BoxGeometry(s * 1.3, s * 0.8, s);
      S.push(solid(g, pick(kind < 0.45 ? SLATE : kind < 0.75 ? PLASTER : r() < 0.5 ? CHAR : ASH), M4(ax + Math.cos(a) * d * rx, y0 + 0.006 + y * 0.92, az + Math.sin(a) * d * rz, (r() - 0.5) * 0.9, r() * 6, (r() - 0.5) * 0.9)));
    }
  };
  S.push(solid(new THREE.BoxGeometry(iw, 0.006, id), 0x46403a, M4((in0 + in1) / 2, y0 + 0.009, (iz0 + iz1) / 2)));
  heap(cx, cz + id * 0.1, iw * 0.4, id * 0.38, 0.1, Math.round(30 + W * D * 26)); heap(cx - iw * 0.12, iz0 + id * 0.2, iw * 0.32, id * 0.16, 0.13, 22);
  // the trusses came down: some lie across the heap, some still lean on the wall they stood on
  const nB = Math.max(5, Math.round(D * 4.5));
  for (let i = 0; i < nB; i++) {
    const z = iz0 + 0.06 + (id - 0.12) * (i + 0.5) / nB, s = r() < 0.5 ? -1 : 1, lean = r() < 0.55, dz = (r() - 0.5) * 0.36, zz = Math.max(iz0 + 0.03, Math.min(iz1 - 0.03, z + dz));
    if (lean) S.push(beam(cx + s * (iw / 2 - 0.012), y0 + H * (0.62 + r() * 0.3), z, cx - s * iw * (0.05 + r() * 0.3), y0 + 0.05, zz, 0.024, pick(CHAR)));
    else S.push(beam(in0 + 0.03 + r() * iw * 0.2, y0 + 0.05 + r() * 0.05, z, in1 - 0.03 - r() * iw * 0.2, y0 + 0.08 + r() * 0.07, zz, 0.024, pick(CHAR)));
  }
  S.push(beam(cx + iw * 0.05, y0 + 0.14, iz0 + id * 0.12, cx - iw * 0.12, y0 + 0.16, iz1 - id * 0.22, 0.03, CHAR[0]));   // (the ridge, broken-backed, lengthwise)
  // stubs of rafters left on the plate, and the plate itself
  for (const s of [-1, 1]) {
    const x = s > 0 ? x1 - t / 2 : x0 + t / 2, n = Math.round(D / 0.24);
    S.push(solid(new THREE.BoxGeometry(t - 0.004, 0.014, D - 0.004), CHAR[2], M4(x, yE + 0.007, cz)));
    for (let i = 0; i < n; i++) { if (r() < 0.3) continue; const l = 0.04 + r() * 0.1, z = z0 + t + 0.03 + (D - 2 * t - 0.06) * (i + 0.5) / n; S.push(beam(x + s * 0.03, yE + 0.004, z, x - s * l * 0.7, yE + 0.01 + l * 0.75, z + (r() - 0.5) * 0.02, 0.018, pick(CHAR))); }
  }
  // the barge boards burned to a black crust along both gables
  for (const z of [z1 - t / 2 - 0.013, z0 + t / 2 + 0.013]) for (const s of [-1, 1]) S.push(beam(cx + s * (W / 2 - 0.02), yE + 0.012, z, cx, p.ridgeY + 0.002, z, 0.02, CHAR[0], t + 0.022));
  if (p.drum) {
    const d = p.drum, h = d.top - y0;
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, w = 2 * d.r * Math.tan(Math.PI / 16); if (i === 0 || i === 1 || i === 15) continue; K.push(smear(d.x + Math.sin(a) * d.r, d.z + Math.cos(a) * d.r, Math.sin(a), Math.cos(a), d.top - h * 0.3, w + 0.002, h * 0.3, 3, 5, 0.0065, (u, v) => v * v * (0.5 + 0.45 * wob((i + u) / 16, 3)))); }
    for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, q = d.r - d.t, w = 2 * q * Math.tan(Math.PI / 16); K.push(smear(d.x + Math.sin(a) * q, d.z + Math.cos(a) * q, -Math.sin(a), -Math.cos(a), y0, w, h, 2, 4, 0.004, (_u, v) => 0.75 + 0.2 * v)); }
    // the observing floor and the dome fell in: charred joists on end, buckled sheets of copper gone dull
    const save = heap; save(d.x, d.z, d.r - d.t - 0.03, d.r - d.t - 0.03, 0.2, 34);
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + r() * 0.4, q = d.r - d.t - 0.03; S.push(beam(d.x + Math.sin(a) * q, y0 + h * (0.45 + r() * 0.5), d.z + Math.cos(a) * q, d.x - Math.sin(a) * q * 0.5, y0 + 0.16, d.z - Math.cos(a) * q * 0.5, 0.022, pick(CHAR))); }
    for (let i = 0; i < 4; i++) { const g = new THREE.PlaneGeometry(0.26, 0.3, 3, 3), q = g.getAttribute('position'); for (let k = 0; k < q.count; k++) q.setZ(k, 0.05 * Math.sin(q.getX(k) * 14 + i) + 0.03 * Math.cos(q.getY(k) * 11)); const back = g.clone(), ix = back.getIndex()!; for (let k = 0; k < ix.count; k += 3) { const s = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, s); } const m = M4(d.x + Math.cos(i * 1.7) * 0.17, y0 + 0.24 + i * 0.03, d.z + Math.sin(i * 1.7) * 0.17, -1.1 + r() * 0.5, i * 1.7, 0); S.push(solid(g, 0x5a3a2a, m), solid(back, 0x3a2a22, m)); }
  }
  return { solid: mergeGeometries(S)!, soot: mergeGeometries(K.map(g => g.toNonIndexed()))! };
}

/** Put the burned shell on a building's group, change it to a sooty building site, or take it off. */
export function syncRuin(group: THREE.Group, state: RuinState): void {
  if ((group.userData.ruined ?? '') === state) return;
  group.userData.ruined = state;
  const plan = group.userData.ruin as RuinPlan | undefined;
  for (const n of ['legacyRuin', 'legacySoot']) { const o = group.getObjectByName(n) as THREE.Mesh | undefined; if (o && (!state || n === 'legacyRuin')) { group.remove(o); o.geometry.dispose(); } }
  if (!state || !plan) return;
  const add = (name: string, g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean) => {
    if (group.getObjectByName(name)) { g.dispose(); return; }
    const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = shadow; o.receiveShadow = true;
    Object.assign(o.userData, { layer: 'walls', vertexCount: g.getAttribute('position').count, noSSAO: name === 'legacySoot', noBatch: true });
    group.add(o);
  };
  const g = ruinGeometry(plan, group.userData.seed as number | undefined);
  if (state === 'gutted') add('legacyRuin', g.solid, solidMat(), true); else g.solid.dispose();
  add('legacySoot', g.soot, sootMat(), false);
}
