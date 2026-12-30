/**
 * Street frontage of a suburban lot (the smallest listing, 5 acres): a concrete curb along the county road, a grass strip, a public sidewalk,
 * a concrete driveway apron where the drive meets the road, a roadside mailbox beside the apron and iron-pin lot-line markers at the corners and
 * side midpoints of the home square. Render-only: nothing here is read by the sim.
 *
 * Everything lies in the verge between the lot line and the county road (never inside the home square, so it cannot touch a building or a
 * fence the player lays inside the lot) and is merged into two meshes (concrete; a vertex-colored one for the mailbox and the pins) with no shadow
 * casters. Units: 1 u = 20 ft (curb 6 in wide, sidewalk 4.4 ft, mailbox about 4 ft tall).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial } from '../buildkit/materials';

type Pt = [number, number];
export interface Rect { x0: number; z0: number; x1: number; z1: number }

/** Road half width the county road's surface covers (ROAD_W / 2); the curb stands just outside its rolled shoulder. */
export const CURB_OFFSET = 0.58;
export const CURB_W = 0.03;
export const CURB_H = 0.02;
export const WALK_W = 0.22;
export const WALK_H = 0.012;
/** Grass strip between curb and sidewalk. */
export const STRIP_W = 0.12;
/** The frontage runs this far past the lot's front line each way. */
export const FRONT_PAD = 6;
const STEP = 0.5;

export interface FrontagePlan {
  /** Curb runs (polylines of road-side points), cut at the curb cut. */
  curbs: Pt[][];
  /** Sidewalk center lines, cut at the drive. */
  walks: Pt[][];
  /** Apron quad corners: curb side (a0, a1), then the sidewalk's lot side (b1, b0). */
  apron: [Pt, Pt, Pt, Pt] | null;
  mailbox: { x: number; z: number; rot: number } | null;
  /** Iron-pin positions on the lot line. */
  pins: Pt[];
}

export interface FrontageInput {
  roadX: (z: number) => number;
  rect: Rect;
  /** Drive center line, first point on the road. */
  drive: readonly Pt[];
  driveW: number;
  /** True where the road is not plain ground (a bridge or a culvert): no curb or walk there. */
  skipZ?: (z: number) => boolean;
}

/** Offset from the road center line to the sidewalk center. */
export const WALK_OFFSET = CURB_OFFSET + CURB_W + STRIP_W + WALK_W / 2;
/** Offset to the sidewalk's lot-side edge (must stay clear of the lot line). */
export const WALK_INNER = WALK_OFFSET + WALK_W / 2;

/** Where the drive crosses the walk line: the point and the unit heading (toward the lot). */
function driveCrossing(roadX: (z: number) => number, drive: readonly Pt[]): { x: number; z: number; hx: number; hz: number } | null {
  for (let i = 1; i < drive.length; i++) {
    const [x, z] = drive[i], d = roadX(z) - x;
    if (d >= WALK_OFFSET) {
      const [px, pz] = drive[Math.max(0, i - 1)], len = Math.hypot(x - px, z - pz) || 1;
      return { x, z, hx: (x - px) / len, hz: (z - pz) / len };
    }
  }
  return null;
}

export function planFrontage(inp: FrontageInput): FrontagePlan {
  const { roadX, rect, drive, driveW } = inp;
  const z0 = rect.z0 - FRONT_PAD, z1 = rect.z1 + FRONT_PAD;
  const cross = driveCrossing(roadX, drive);
  const cut = driveW / 2 + 0.16;   // half width of the opening in curb and walk (the apron plus its flare)
  const cutZ = cross ? [cross.z - cut - 0.2, cross.z + cut + 0.2] : null;
  const runs = (off: number, gap: number): Pt[][] => {
    const out: Pt[][] = []; let cur: Pt[] = [];
    for (let z = z0; z <= z1 + 1e-6; z += STEP) {
      const skip = inp.skipZ?.(z) || (cutZ && z > cutZ[0] - (gap - cut) && z < cutZ[1] + (gap - cut));
      if (skip) { if (cur.length > 1) out.push(cur); cur = []; continue; }
      cur.push([roadX(z) - off, z]);
    }
    if (cur.length > 1) out.push(cur);
    return out;
  };
  const curbs = runs(CURB_OFFSET + CURB_W / 2, cut), walks = runs(WALK_OFFSET, cut);
  let apron: FrontagePlan['apron'] = null, mailbox: FrontagePlan['mailbox'] = null;
  if (cross) {
    const zc = cross.z, w0 = driveW / 2 + 0.16, w1 = driveW / 2 + 0.02;
    const xa = roadX(zc - w0) - CURB_OFFSET, xb = roadX(zc + w0) - CURB_OFFSET;   // at the curb line, the flared mouth
    const xc = roadX(zc - w1) - WALK_INNER, xd = roadX(zc + w1) - WALK_INNER;     // at the sidewalk's lot edge, the drive's width
    apron = [[xa, zc - w0], [xb, zc + w0], [xd, zc + w1], [xc, zc - w1]];
    // the mailbox stands in the grass strip a yard past the apron on the near side of the drive, its door to the road
    const mz = zc - (driveW / 2 + 0.45);
    mailbox = { x: roadX(mz) - (CURB_OFFSET + CURB_W + STRIP_W / 2), z: mz, rot: Math.atan2(0, 1) };
  }
  const pins: Pt[] = [];
  const mx = (rect.x0 + rect.x1) / 2, mz2 = (rect.z0 + rect.z1) / 2;
  for (const [x, z] of [[rect.x0, rect.z0], [rect.x1, rect.z0], [rect.x0, rect.z1], [rect.x1, rect.z1], [mx, rect.z0], [mx, rect.z1], [rect.x0, mz2], [rect.x1, mz2]] as Pt[]) pins.push([x, z]);
  return { curbs, walks, apron, mailbox, pins };
}

/** Is (x, z) on any frontage piece (curb to walk, the apron, the mailbox) within `pad`? For tree and prop placement. */
export function onFrontage(plan: FrontagePlan, roadX: (z: number) => number, x: number, z: number, pad = 0): boolean {
  const z0 = Math.min(...plan.walks.flat().map(p => p[1]), Infinity), z1 = Math.max(...plan.walks.flat().map(p => p[1]), -Infinity);
  if (z < z0 - pad || z > z1 + pad) return false;
  const d = roadX(z) - x;
  return d > CURB_OFFSET - pad && d < WALK_INNER + pad;
}

// ── geometry ────────────────────────────────────────────────────────────────

/** A draped prism strip along a polyline: top at ground + h, sides down to ground - 0.02. */
function strip(pts: Pt[], halfW: number, h: number, ground: (x: number, z: number) => number, uvScale: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const [x, z] = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const nx = -tz, nz = tx;
    if (i) along += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    const lx = x + nx * halfW, lz = z + nz * halfW, rx = x - nx * halfW, rz = z - nz * halfW;
    const yl = ground(lx, lz), yr = ground(rx, rz);
    // 0 top-left, 1 top-right, 2 foot-left, 3 foot-right
    pos.push(lx, yl + h, lz, rx, yr + h, rz, lx, yl - 0.02, lz, rx, yr - 0.02, rz);
    const u = along / uvScale;
    uv.push(u, 0, u, halfW * 2 / uvScale, u, -h / uvScale, u, halfW * 2 / uvScale + h / uvScale);
  }
  for (let i = 0; i + 1 < n; i++) {
    const a = i * 4, b = a + 4;
    idx.push(a, b, a + 1, a + 1, b, b + 1);          // top
    idx.push(a, a + 2, b, b, a + 2, b + 2);          // left side
    idx.push(a + 1, b + 1, a + 3, b + 1, b + 3, a + 3); // right side
  }
  // end caps
  for (const [s, flip] of [[0, false], [(n - 1) * 4, true]] as const) { const a = s; if (!flip) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/** The apron: a flared concrete quad draped on the ground (a 6x2 patch so it follows the verge). */
function apronGeo(q: [Pt, Pt, Pt, Pt], h: number, ground: (x: number, z: number) => number): THREE.BufferGeometry {
  const [a0, a1, b1, b0] = q, NU = 6, NV = 2, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const s = i / NU, t = j / NV;   // s: curb -> walk, t: across
    const ax = a0[0] + (a1[0] - a0[0]) * t, az = a0[1] + (a1[1] - a0[1]) * t, bx = b0[0] + (b1[0] - b0[0]) * t, bz = b0[1] + (b1[1] - b0[1]) * t;
    const x = ax + (bx - ax) * s, z = az + (bz - az) * s;
    pos.push(x, ground(x, z) + h, z); uv.push(x / 0.8, z / 0.8);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // the flare's sloped sides are not drawn: the apron is flush with the verge, 1.2 cm proud
  return g.toNonIndexed();
}

const col = (g: THREE.BufferGeometry, hex: number): THREE.BufferGeometry => {
  const c = new THREE.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const prep = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(k)) n.deleteAttribute(k); return n; };

/** A roadside mailbox in its local frame (origin at the post foot, door toward +x): post, arched box, red flag. About 4 ft tall. */
function mailboxGeo(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  const post = new THREE.BoxGeometry(0.014, 0.17, 0.014).translate(0, 0.085 - 0.01, 0); out.push(col(prep(post), 0x6b5236));
  const arm = new THREE.BoxGeometry(0.05, 0.008, 0.01).translate(-0.02, 0.15, 0); out.push(col(prep(arm), 0x6b5236));
  const body = new THREE.BoxGeometry(0.075, 0.022, 0.034).translate(0.0, 0.178, 0); out.push(col(prep(body), 0x2d3136));
  const arch = new THREE.CylinderGeometry(0.017, 0.017, 0.075, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(0).translate(0, 0.189, 0); out.push(col(prep(arch), 0x2d3136));
  const door = new THREE.BoxGeometry(0.003, 0.03, 0.032).translate(0.0385, 0.184, 0); out.push(col(prep(door), 0x1f2328));
  const flag = new THREE.BoxGeometry(0.004, 0.032, 0.008).translate(-0.01, 0.2, 0.021); out.push(col(prep(flag), 0xb02a22));
  return out;
}

/** An iron pin with an orange cap and a short white witness stake beside it. */
function pinGeo(): THREE.BufferGeometry[] {
  const out: THREE.BufferGeometry[] = [];
  out.push(col(prep(new THREE.CylinderGeometry(0.006, 0.006, 0.03, 6).translate(0, 0.005, 0)), 0x4a4a48));
  out.push(col(prep(new THREE.CylinderGeometry(0.011, 0.011, 0.008, 8).translate(0, 0.024, 0)), 0xe0731c));
  out.push(col(prep(new THREE.BoxGeometry(0.012, 0.06, 0.006).translate(0.035, 0.02, 0)), 0xe8e4d8));
  out.push(col(prep(new THREE.BoxGeometry(0.012, 0.014, 0.0065).translate(0.035, 0.047, 0)), 0xe0731c));
  return out;
}

/** The steepest a poured sidewalk leans across its width (rise over run): on a cut bank or the side of a fill there is none. */
const WALK_LEAN = 0.25;
/** The stretches of a walk that lie on ground level enough across to pour one: along a bank it broke up into scraps of concrete with grass through them. */
function pourable(run: Pt[], ground: (x: number, z: number) => number): Pt[][] {
  const out: Pt[][] = []; let cur: Pt[] = [];
  for (const [x, z] of run) {
    const hw = WALK_W / 2, l = ground(x - hw, z), m = ground(x, z), r = ground(x + hw, z);
    if (Math.max(Math.abs(l - r) / WALK_W, Math.abs(m - (l + r) / 2) / hw) <= WALK_LEAN) { cur.push([x, z]); continue; }
    if (cur.length > 3) out.push(cur); cur = [];
  }
  if (cur.length > 3) out.push(cur);
  return out;
}

export interface FrontageGroup extends THREE.Group { setBlocked(blocked: (x: number, z: number) => boolean): void }

export function buildFrontage(plan: FrontagePlan, ground: (x: number, z: number) => number, blocked: (x: number, z: number) => boolean = () => false): FrontageGroup {
  const group = new THREE.Group() as FrontageGroup;
  const conc: THREE.BufferGeometry[] = [];
  const strip_ = (run: Pt[], hw: number, h: number) => { const g = strip(run, hw, h, ground, 0.8); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); conc.push(g); };
  for (const r of plan.curbs) strip_(r, CURB_W / 2, CURB_H);
  for (const r of plan.walks) for (const q of pourable(r, ground)) strip_(q, WALK_W / 2, WALK_H);
  if (plan.apron) conc.push(apronGeo(plan.apron, WALK_H + 0.012, ground));
  if (conc.length) {
    const m = new THREE.Mesh(mergeGeometries(conc, false)!, kitMaterial('concrete'));
    m.castShadow = false; m.receiveShadow = true; m.name = 'frontage_concrete';
    group.add(m);
  }
  let pinMesh: THREE.Mesh | null = null, sig = '';
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.15 });
  const rebuildPins = (bl: (x: number, z: number) => boolean) => {
    const keep = plan.pins.filter(p => !bl(p[0], p[1]));
    const s = keep.map(p => p.join(',')).join(';');
    if (s === sig) return; sig = s;
    if (pinMesh) { group.remove(pinMesh); pinMesh.geometry.dispose(); pinMesh = null; }
    const parts: THREE.BufferGeometry[] = [];
    for (const [x, z] of keep) for (const g of pinGeo()) parts.push(g.translate(x, ground(x, z), z));
    if (!parts.length) return;
    pinMesh = new THREE.Mesh(mergeGeometries(parts, false)!, mat);
    pinMesh.castShadow = false; pinMesh.receiveShadow = true; pinMesh.name = 'frontage_pins';
    group.add(pinMesh);
  };
  if (plan.mailbox) {
    const { x, z, rot } = plan.mailbox;
    const parts = mailboxGeo().map(g => g.rotateY(rot).translate(x, ground(x, z), z));
    const m = new THREE.Mesh(mergeGeometries(parts, false)!, mat);
    m.castShadow = false; m.receiveShadow = true; m.name = 'frontage_mailbox';
    group.add(m);
  }
  rebuildPins(blocked);
  group.setBlocked = rebuildPins;
  group.userData = { type: 'frontage' };
  return group;
}

export function disposeFrontage(g: THREE.Group): void {
  g.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); });
  g.traverse(o => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && (m as THREE.MeshStandardMaterial).vertexColors) m.dispose(); });
}
