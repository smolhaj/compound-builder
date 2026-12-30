/**
 * Damage and repair states on a standing building (GDS §8.1), look only. `sim/damageLooks.ts` says what a building shows; this measures the built
 * group (walls, roof, windows, door) and lays small vertex-colored pieces on it: soot, a burned-out roof with its rafters, a blue tarp, boarded
 * windows, a forced or boarded door, fresh pale patch boards, a flood waterline, a landslide heap at the back wall, quake cracks, a wreck. Every
 * building's pieces merge into ONE mesh (and a tiny second one for embers): at most two draw calls however many buildings are hurt.
 * Procedural, no textures; 1 unit = 20 ft (a person is 0.28).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../sim/rng';
import { type DamageLook, isDamaged, lookKey } from '../../sim/damageLooks';
import type { RoofShape } from '../felt/markPlacement';
import { burnPieces, emberGlow, rubblePieces, scorchPieces } from './RaidDamageRenderer';

/** What was measured on a built building, in world space. */
export interface Frame {
  id: string;
  cx: number; cz: number;
  /** Outer wall faces. */
  x0: number; x1: number; z0: number; z1: number;
  floorY: number; eaveY: number; ridgeY: number;
  /** The ridge runs along world z (true) or x. */
  ridgeZ: boolean;
  /** Outward normal (world) of the door face and the door's center along that face; null: no door found. */
  door: { nx: number; nz: number; at: number; w: number; h: number } | null;
  windows: Array<{ cx: number; cy: number; cz: number; nx: number; nz: number; w: number; h: number }>;
}

/** The door leaf's material: the plain door, or a house's painted one (a variant's green, red or yellow door); the glass may already be the broken-glass look a raid swapped in. */
const DOOR_MAT = /^kit_(door(_\w+)?|paint_(green|red|yellow))$/;
const GLASS_MAT = /^kit_(broken_)?glass$/;
const EXCLUDE_ROOF = /chimney|snow|pine_panel|wood_dark/;
const matName = (m: THREE.Mesh): string => ((m.userData.baseMat as THREE.Material | undefined) ?? (m.material as THREE.Material))?.name ?? '';

/** The roof of a built group in world space (no chimney, snow or ceiling boards), or null when it has none. */
export function roofOf(group: THREE.Object3D): RoofShape | null {
  group.updateWorldMatrix(true, true);
  const roof = new THREE.Box3();
  group.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && m.userData.layer === 'roof' && !EXCLUDE_ROOF.test(matName(m))) roof.union(new THREE.Box3().setFromObject(m)); });
  if (roof.isEmpty()) return null;
  // (a building with a tower or a roofed porch says which part is its main shell)
  const ms = group.userData.mainShell as { x0: number; x1: number; z0: number; z1: number; eave: number; ridge: number } | undefined;
  if (ms) roof.copy(new THREE.Box3(new THREE.Vector3(ms.x0, ms.eave - 0.02, ms.z0), new THREE.Vector3(ms.x1, ms.ridge, ms.z1)).applyMatrix4(group.matrixWorld));
  // a roof a man can throw a sheet over: up on walls (not a rack of solar panels) and no steeper than about 50 degrees (a coop's roof parts reach down its wall)
  const base = new THREE.Box3().setFromObject(group).min.y, span = Math.min(roof.max.x - roof.min.x, roof.max.z - roof.min.z) / 2;
  if (roof.min.y - base < 0.3 || roof.max.y - roof.min.y > span * 1.2) return null;
  const w = roof.max.x - roof.min.x, d = roof.max.z - roof.min.z, ridgeZ = d >= w;
  const top = group.userData.chimneyTop as THREE.Vector3 | null | undefined, pipe = top ? group.localToWorld(top.clone()) : null;
  return { cx: (roof.min.x + roof.max.x) / 2, cz: (roof.min.z + roof.max.z) / 2, across: (ridgeZ ? w : d) / 2, along: (ridgeZ ? d : w) / 2, eaveY: roof.min.y + 0.02, ridgeY: roof.max.y, ridgeZ, ...(pipe ? { pipe: [pipe.x, pipe.z] as [number, number] } : {}) };
}

/** Measure a built group (after its world matrix is current). */
export function measure(id: string, group: THREE.Object3D, isHomeKind: boolean): Frame | null {
  group.updateWorldMatrix(true, true);
  const walls = new THREE.Box3(), roof = new THREE.Box3(), door = new THREE.Box3(), glass: THREE.Mesh[] = [], doorMeshes: THREE.Mesh[] = [];
  group.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const layer = m.userData.layer as string, n = matName(m);
    if (layer === 'walls' && n !== 'kit_trim') walls.union(new THREE.Box3().setFromObject(m));
    else if (layer === 'roof' && !EXCLUDE_ROOF.test(n)) roof.union(new THREE.Box3().setFromObject(m));
    else if (layer === 'openings' && DOOR_MAT.test(n)) { door.union(new THREE.Box3().setFromObject(m)); doorMeshes.push(m); }
    else if (layer === 'openings' && GLASS_MAT.test(n)) glass.push(m);
  });
  if (walls.isEmpty()) return null;
  const cx = (walls.min.x + walls.max.x) / 2, cz = (walls.min.z + walls.max.z) / 2;
  const hasRoof = !roof.isEmpty();
  const f: Frame = {
    id, cx, cz, x0: walls.min.x, x1: walls.max.x, z0: walls.min.z, z1: walls.max.z, floorY: walls.min.y,
    eaveY: hasRoof ? roof.min.y + 0.02 : walls.max.y, ridgeY: hasRoof ? roof.max.y : walls.max.y,
    ridgeZ: hasRoof ? roof.max.z - roof.min.z >= roof.max.x - roof.min.x : walls.max.z - walls.min.z >= walls.max.x - walls.min.x,
    door: null, windows: [],
  };
  // a building with a tower says which part is its main shell (buildkit/legacyBuildings.ts): the soot, the burned hole and the boards belong on that, not on a box round tower and all
  const ms = group.userData.mainShell as { x0: number; x1: number; z0: number; z1: number; eave: number; ridge: number } | undefined;
  if (ms) {
    const b = new THREE.Box3(new THREE.Vector3(ms.x0, ms.eave, ms.z0), new THREE.Vector3(ms.x1, ms.ridge, ms.z1)).applyMatrix4(group.matrixWorld);
    Object.assign(f, { cx: (b.min.x + b.max.x) / 2, cz: (b.min.z + b.max.z) / 2, x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, eaveY: hasRoof ? b.min.y : f.eaveY, ridgeY: hasRoof ? b.max.y : f.eaveY, ridgeZ: b.max.z - b.min.z >= b.max.x - b.min.x });
  }
  // the door: the nearest face to the leaf, at the leaf's place along it shifted toward the middle by half a door
  if (!door.isEmpty()) {
    // a house with two doors has one merged door mesh: split it into its leaves and take the front one (the face seen first, +z then +x)
    const leaves = doorMeshes.flatMap(m => panes(m, f)).filter(p => p.w < 0.5);
    const lead = leaves.sort((a, b) => (b.nz * 2 + b.nx) - (a.nz * 2 + a.nx))[0];
    const dc = door.getCenter(new THREE.Vector3());
    const hx = (f.x1 - f.x0) / 2, hz = (f.z1 - f.z0) / 2;
    let nx: number, nz: number, px: number, pz: number;
    if (lead) { nx = lead.nx; nz = lead.nz; px = lead.cx; pz = lead.cz; }
    else {
      const dx = dc.x - cx, dz = dc.z - cz, alongZ = Math.abs(dz) / hz >= Math.abs(dx) / hx;
      nx = alongZ ? 0 : Math.sign(dx); nz = alongZ ? Math.sign(dz) : 0; px = dc.x; pz = dc.z;
    }
    // along the face in the face frame of `faceMatrix` (its +x runs along (cos yaw, -sin yaw) in world: mirrored on the +x and -z faces)
    const yaw = Math.atan2(nx, nz), along = (px - cx) * Math.cos(yaw) - (pz - cz) * Math.sin(yaw);
    f.door = { nx, nz, at: along - Math.sign(along || 1) * 0.08, w: 0.17, h: 0.37 };
  } else if (!isHomeKind) {
    f.door = { nx: 0, nz: 1, at: 0, w: 0.56, h: 0.56 };   // an outbuilding's big door (the barn's bay is 0.62 x 0.58)
  }
  // the windows: the merged glass mesh split into panes (triangles that touch)
  for (const m of glass) f.windows.push(...panes(m, f));
  return f;
}

/** Split a merged glass mesh into its panes: union-find over triangles whose boxes overlap. */
function panes(m: THREE.Mesh, f: Frame): Frame['windows'] {
  const pos = m.geometry.getAttribute('position'), idx = m.geometry.index;
  const nTri = (idx ? idx.count : pos.count) / 3, v = new THREE.Vector3();
  const boxes: THREE.Box3[] = [];
  for (let t = 0; t < nTri; t++) {
    const b = new THREE.Box3();
    for (let k = 0; k < 3; k++) { const i = idx ? idx.getX(t * 3 + k) : t * 3 + k; v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); b.expandByPoint(v); }
    boxes.push(b.expandByScalar(0.004));
  }
  const parent = boxes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].intersectsBox(boxes[j])) parent[find(i)] = find(j);
  const groups = new Map<number, THREE.Box3>();
  boxes.forEach((b, i) => { const r = find(i); const g = groups.get(r); if (g) g.union(b); else groups.set(r, b.clone()); });
  const out: Frame['windows'] = [];
  const hx = (f.x1 - f.x0) / 2, hz = (f.z1 - f.z0) / 2;
  for (const b of groups.values()) {
    const s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3());
    if (s.y < 0.06 || Math.max(s.x, s.z) < 0.06) continue;   // (slivers)
    const onX = s.x < s.z;   // the pane is thin in x: it lies in a wall that faces +-x
    const nx = onX ? Math.sign(c.x - f.cx) || 1 : 0, nz = onX ? 0 : Math.sign(c.z - f.cz) || 1;
    if (onX ? Math.abs(c.x - f.cx) < hx * 0.5 : Math.abs(c.z - f.cz) < hz * 0.5) continue;   // (not in an outer wall: a partition)
    out.push({ cx: c.x, cy: c.y, cz: c.z, nx, nz, w: onX ? s.z : s.x, h: s.y });
  }
  return out;
}

// ── pieces ─────────────────────────────────────────────────────────────────────────────────────────────────────────

type G = THREE.BufferGeometry;
const hashOf = (id: string): number => { let h = 0; for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
const BOX = new THREE.BoxGeometry(1, 1, 1);

function colored(geo: G, color: number, m: THREE.Matrix4): G {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv'); g.applyMatrix4(m);
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const mat = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const place = (list: G[], m: THREE.Matrix4): G[] => list.map(g => g.applyMatrix4(m));

/** Face-local frame: origin on the wall's outer plane at the building's face center, +z outward, +x to the right, y up (world y). */
function faceMatrix(f: Frame, nx: number, nz: number, along = 0): THREE.Matrix4 {
  const hx = (f.x1 - f.x0) / 2, hz = (f.z1 - f.z0) / 2;
  const yaw = Math.atan2(nx, nz);
  const px = f.cx + nx * hx, pz = f.cz + nz * hz;
  // +x of the face-local frame (after yaw) in world:
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return new THREE.Matrix4().compose(new THREE.Vector3(px + rx * along, 0, pz + rz * along), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1));
}
const faceLen = (f: Frame, nx: number): number => (nx !== 0 ? f.z1 - f.z0 : f.x1 - f.x0);
const FACES: Array<[number, number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];
/** Faces in the order a viewer in the usual camera quarter (+x, +z) sees them first; a seeded shuffle within the two halves. */
const seenFirst = (r: () => number): Array<[number, number]> => [...[FACES[0], FACES[1]].sort(() => r() - 0.5), ...[FACES[2], FACES[3]].sort(() => r() - 0.5)];

const WOOD = [0x8a6a45, 0x7a5c3a, 0x6b5a45, 0x927250], FRESH = [0xd2b27a, 0xc9a86a, 0xdcc08c];

/** Boards nailed across a rectangle in face-local space (x center, y center, w, h). */
function boardsOver(cx: number, cy: number, w: number, h: number, r: () => number, fresh: boolean, z = 0.012): G[] {
  const out: G[] = [], cols = fresh ? FRESH : WOOD, n = 3;
  for (let i = 0; i < n; i++) {
    const bh = h / n * 0.92, y = cy - h / 2 + (i + 0.5) * (h / n), rz = (r() - 0.5) * 0.05;
    out.push(colored(BOX, cols[Math.floor(r() * cols.length)], mat(cx + (r() - 0.5) * 0.01, y, z + i * 0.0006, 0, 0, rz, w * 1.1, bh, 0.012)));
    for (const sx of [-1, 1]) out.push(colored(BOX, 0x2a2622, mat(cx + sx * w * 0.46, y, z + 0.008, 0, 0, 0, 0.008, 0.008, 0.006)));   // nail heads
  }
  out.push(colored(BOX, cols[1], mat(cx, cy, z + 0.007, 0, 0, 0.55, w * 1.25, 0.022, 0.01)));   // a diagonal brace
  return out;
}

function windowBoards(f: Frame, frac: number, r: () => number): G[] {
  const out: G[] = [], list = f.windows.slice().sort((a, b) => a.cx + a.cz * 1.7 - (b.cx + b.cz * 1.7));
  const n = Math.max(frac > 0.05 ? 1 : 0, Math.round(list.length * frac));
  for (let i = 0; i < n; i++) {
    const w = list[Math.floor(((i + 0.5) / n) * list.length) % list.length];
    if (!w) continue;
    const yaw = Math.atan2(w.nx, w.nz);
    const wall = w.nx !== 0 ? (w.nx > 0 ? f.x1 : f.x0) : w.nz > 0 ? f.z1 : f.z0;
    const px = w.nx !== 0 ? wall : w.cx, pz = w.nz !== 0 ? wall : w.cz;
    out.push(...place(boardsOver(0, 0, w.w * 1.12, w.h * 1.1, r, false, 0.03), new THREE.Matrix4().compose(new THREE.Vector3(px, w.cy, pz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(1, 1, 1))));
  }
  return out;
}

function doorDamage(f: Frame, kind: 'breached' | 'boarded', r: () => number): G[] {
  const d = f.door; if (!d) return [];
  const out: G[] = [], w = d.w, h = d.h, base = f.floorY;
  const m = faceMatrix(f, d.nx, d.nz, d.at);
  const L: G[] = [];
  if (kind === 'breached') {
    const hx = w / 2;
    L.push(colored(BOX, 0x070504, mat(0, base + h / 2, 0.03, 0, 0, 0, w * 1.0, h, 0.004)));                                    // the dark gap (darker than any wall at night)
    L.push(colored(BOX, 0x020101, mat(0, base + h * 0.93, 0.036, 0, 0, 0, w * 1.0, h * 0.14, 0.004)));                          // the lintel's shadow
    L.push(colored(BOX, 0x0b0705, mat(0, base + 0.004, 0.045, 0, 0, 0, w * 0.92, 0.008, 0.07)));                               // the threshold in shade
    // the frame, split: the hinge jamb torn out in two lengths with raw pale ends, the strike jamb kicked loose, the head cracked and sagging
    L.push(colored(BOX, 0x4a3623, mat(hx + 0.012, base + h * 0.36, 0.036, 0, 0, -0.05, 0.024, h * 0.72, 0.022)));
    L.push(colored(BOX, 0xe2cc9a, mat(hx + 0.014, base + h * 0.8, 0.046, 0.05, 0.3, 0.1, 0.02, h * 0.3, 0.02)));                // the upper jamb, snapped, leaning out
    L.push(colored(BOX, 0x4a3623, mat(-hx - 0.012, base + h * 0.5, 0.036, 0, 0, 0.04, 0.024, h * 0.98, 0.022)));
    L.push(colored(BOX, 0xe9d6a6, mat(-hx + 0.002, base + h * 0.4, 0.046, 0.05, -0.2, -0.04, 0.012, h * 0.34, 0.014)));          // a long splinter of the strike jamb, bright
    L.push(colored(BOX, 0x4a3623, mat(-w * 0.12, base + h + 0.012, 0.038, 0, 0, -0.07, w * 0.78, 0.026, 0.022)));               // the cracked header
    L.push(colored(BOX, 0xe2cc9a, mat(w * 0.3, base + h - 0.004, 0.05, 0.2, 0, 0.5, w * 0.28, 0.016, 0.016)));                  // its broken half, hanging
    for (let i = 0; i < 9; i++) { const side = i % 2 ? 1 : -1; L.push(colored(BOX, i % 3 ? 0xeedcb0 : 0xcfb07a, mat(side * (hx - 0.004) + (r() - 0.5) * 0.012, base + h * (0.12 + r() * 0.8), 0.046 + r() * 0.012, 0.2 + r() * 0.5, (r() - 0.5) * 1.2, (r() - 0.5) * 0.9, 0.006, 0.03 + r() * 0.05, 0.005))); }   // splinters standing out of the jambs
    // the leaf: hinged at the top on the right, swung well out, its foot dropped and its panel stove in
    const lw = w * 0.5, th = 1.05, hy = base + h * 0.9;
    const hinge = (x: number, z: number): [number, number] => [hx - 0.004 - x * Math.cos(th), 0.03 + x * Math.sin(th) + z];
    const [lx, lz] = hinge(lw / 2, 0);
    L.push(colored(BOX, 0x6a4d30, mat(lx, hy - h * 0.4, lz, 0, th, 0.16, lw, h * 0.8, 0.016)));                                  // the leaf, darker boards
    const [px, pz] = hinge(lw * 0.5, 0.01);
    L.push(colored(BOX, 0x1a120b, mat(px, hy - h * 0.55, pz, 0, th, 0.16, lw * 0.5, h * 0.24, 0.022)));                         // the stove-in panel
    const [bx, bz] = hinge(lw * 0.5, 0.012);
    L.push(colored(BOX, 0x93754a, mat(bx, hy - h * 0.25, bz, 0, th, 0.16, lw * 0.9, h * 0.05, 0.02)));                          // a plank edge, lighter
    L.push(colored(BOX, 0xc9ac66, mat(-hx + 0.004, base + h * 0.46, 0.056, 0, 0, 0.3, 0.016, 0.012, 0.012)));                   // the torn-out lock plate
    for (let i = 0; i < 7; i++) L.push(colored(BOX, i % 2 ? 0xdbc48f : 0xcdb27f, mat((r() - 0.5) * w * 1.5, base + 0.004, 0.03 + r() * 0.14, 0, r() * 3, 0, 0.03 + r() * 0.05, 0.005, 0.012)));   // splinters on the step
  } else {
    L.push(colored(BOX, 0x15110d, mat(0, base + h / 2, 0.025, 0, 0, 0, w * 0.95, h, 0.004)));
    L.push(...boardsOver(0, base + h / 2, w, h, r, false, 0.034).map(g => g));
    L.push(colored(BOX, 0xd2b27a, mat(0, base + h * 0.5, 0.05, 0, 0, 0.9, w * 1.3, 0.024, 0.01)));                                  // two long cross-boards, fresh
    L.push(colored(BOX, 0xc9a86a, mat(0, base + h * 0.5, 0.052, 0, 0, -0.9, w * 1.3, 0.024, 0.01)));
  }
  out.push(...place(L, m));
  return out;
}

// roof frame: x across the ridge, y up, z along it; side = +-1 picks the slope; u 0 (eave) to 1 (ridge)
function roofMatrix(f: Frame): THREE.Matrix4 {
  return new THREE.Matrix4().compose(new THREE.Vector3(f.cx, 0, f.cz), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), f.ridgeZ ? 0 : Math.PI / 2), new THREE.Vector3(1, 1, 1));
}
interface Slope { hw: number; hd: number; rise: number; flat: boolean; side: number }
function slopeOf(f: Frame, side: number): Slope {
  const hw = (f.ridgeZ ? f.x1 - f.x0 : f.z1 - f.z0) / 2 + 0.05, hd = (f.ridgeZ ? f.z1 - f.z0 : f.x1 - f.x0) / 2 + 0.04, rise = Math.max(0, f.ridgeY - f.eaveY);
  return { hw, hd, rise, flat: rise < 0.12 * hw, side };
}
/** Piece on a slope: u along the fall (0 eave, 1 ridge), v along the ridge, `lift` above the surface, w x l the footprint (l down the slope), local rz about the normal. */
function onSlope(f: Frame, sl: Slope, color: number, u: number, v: number, lift: number, w: number, l: number, th: number, spin = 0): G {
  const x = sl.side * sl.hw * (1 - u), y = f.eaveY + sl.rise * u;
  if (sl.flat) return colored(BOX, color, new THREE.Matrix4().multiplyMatrices(roofMatrix(f), mat(x, f.ridgeY + lift, v, 0, spin, 0, l, th, w)));
  const phi = -sl.side * Math.atan2(sl.rise, sl.hw), nx = -Math.sin(phi), ny = Math.cos(phi);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x + nx * lift, y + ny * lift, v), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, phi)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spin)), new THREE.Vector3(1, 1, 1));
  return colored(BOX, color, new THREE.Matrix4().multiplyMatrices(roofMatrix(f), new THREE.Matrix4().multiplyMatrices(m, mat(0, 0, 0, 0, 0, 0, l, th, w))));
}
const slopeLen = (sl: Slope): number => Math.hypot(sl.rise, sl.hw);

function tarp(f: Frame, frac: number, r: () => number, side: number): G[] {
  const sl = slopeOf(f, side), L = slopeLen(sl), out: G[] = [];
  const span = sl.hd * 2 * (0.3 + 0.55 * Math.min(1, frac)), v0 = (r() - 0.5) * (sl.hd * 2 - span) * 0.8, uTop = 0.82, uBot = 0.12 + (1 - Math.min(1, frac)) * 0.25;
  const len = (uTop - uBot) * L, uMid = (uTop + uBot) / 2;
  out.push(onSlope(f, sl, 0x2c6bb4, uMid, v0, 0.012, span, len, 0.008));
  for (let i = 0; i < 4; i++) out.push(onSlope(f, sl, i % 2 ? 0x4a8ad0 : 0x1f5a9e, uBot + (uTop - uBot) * (0.2 + 0.2 * i), v0 + (r() - 0.5) * span * 0.5, 0.018, span * (0.25 + r() * 0.3), 0.012, 0.004, (r() - 0.5) * 0.8));   // folds and creases
  // ropes over the ridge side and weights along the eave edge
  for (const e of [-1, 1]) out.push(onSlope(f, sl, 0xd9d0b4, uMid, v0 + e * span * 0.48, 0.02, 0.006, len, 0.004));
  for (let i = 0; i < 4; i++) out.push(onSlope(f, sl, 0x3a3834, uBot + 0.02, v0 - span / 2 + (i + 0.5) * span / 4, 0.026, 0.02, 0.02, 0.014, r()));
  return out;
}

function burnedHole(f: Frame, side: number, r: () => number, rafters = true): G[] {
  const sl = slopeOf(f, side), L = slopeLen(sl), out: G[] = [];
  const span = sl.hd * 2 * 0.5, v0 = (r() - 0.5) * sl.hd * 0.5, uTop = 0.78, uBot = 0.2, len = (uTop - uBot) * L, uMid = (uTop + uBot) / 2;
  out.push(onSlope(f, sl, 0x191510, uMid, v0, 0.006, span * 1.28, len * 1.2, 0.005));                      // the scorched, curled edge
  out.push(onSlope(f, sl, 0x040302, uMid, v0, 0.011, span, len, 0.006));                                   // the dark hole into the attic
  if (rafters) for (let i = 0; i < 7; i++) { const v = v0 - span / 2 + (i + 0.5) * span / 7, broken = i === 2 || i === 5; out.push(onSlope(f, sl, i % 2 ? 0x1a1510 : 0x2a2218, broken ? uMid + 0.12 : uMid, v, 0.022, 0.016, broken ? len * 0.55 : len * 1.12, 0.018)); }   // charred rafters
  out.push(onSlope(f, sl, 0x2a2218, uMid + 0.05, v0, 0.03, span * 1.1, 0.014, 0.014, 0.06));              // a cross-purlin
  for (let i = 0; i < 9; i++) out.push(onSlope(f, sl, 0x191510, uBot + r() * (uTop - uBot), v0 + (r() - 0.5) * span * 1.5, 0.014, 0.03 + r() * 0.05, 0.03 + r() * 0.05, 0.006, r() * 3));   // burned, curled roofing bits
  // soot streaking down from the hole to the eave
  for (let i = 0; i < 3; i++) out.push(onSlope(f, sl, 0x1c1814, uBot * 0.45, v0 + (i - 1) * span * 0.3, 0.008, 0.03, uBot * L * 0.9, 0.003));
  return out;
}

function roofPatch(f: Frame, frac: number, r: () => number, side: number): G[] {
  const sl = slopeOf(f, side), L = slopeLen(sl), out: G[] = [];
  const n = 2 + Math.round(frac * 3), v0 = (r() - 0.5) * sl.hd;
  for (let i = 0; i < n; i++) out.push(onSlope(f, sl, FRESH[i % 3], 0.3 + i * 0.13, v0 + (r() - 0.5) * 0.12, 0.014, 0.22 + r() * 0.18, L * 0.1, 0.008, (r() - 0.5) * 0.1));   // new boards over a raw patch
  out.push(onSlope(f, sl, 0xc9ccd0, 0.5, v0, 0.01, 0.5, L * 0.5, 0.004, 0));                                     // bright new roofing under them
  return out;
}

function wallPatches(f: Frame, frac: number, r: () => number): G[] {
  const out: G[] = [], faces = seenFirst(r).slice(0, 2);
  for (const [nx, nz] of faces) {
    const len = faceLen(f, nx), m = faceMatrix(f, nx, nz, (r() - 0.5) * len * 0.4);
    const L: G[] = [];
    for (let i = 0; i < 3; i++) L.push(colored(BOX, FRESH[i % 3], mat(0.02 * i, f.floorY + 0.06 + i * 0.045, 0.006, 0, 0, (r() - 0.5) * 0.04, 0.2 + r() * 0.08, 0.04, 0.008)));
    L.push(colored(BOX, FRESH[1], mat(0.0, f.floorY + 0.13, 0.009, 0, 0, 0.5, 0.2, 0.014, 0.006)));
    out.push(...place(L, m));
  }
  void frac;
  return out;
}

function waterline(f: Frame, h: number, r: () => number): G[] {
  const out: G[] = [];
  for (const [nx, nz] of FACES) {
    const len = faceLen(f, nx), m = faceMatrix(f, nx, nz, 0), L: G[] = [];
    L.push(colored(BOX, 0xa28a62, mat(0, f.floorY + h / 2, 0.004, 0, 0, 0, len * 0.99, h, 0.004)));                        // the mud stain, up to the line
    L.push(colored(BOX, 0x4a3a28, mat(0, f.floorY + h, 0.0065, 0, 0, 0, len * 0.99, 0.016, 0.004)));                        // the dark line itself
    L.push(colored(BOX, 0x7d6745, mat(0, f.floorY + h * 0.35, 0.006, 0, 0, 0, len * 0.99, h * 0.3, 0.004)));                // heavier mud low down
    for (let i = 0; i < 5; i++) L.push(colored(BOX, 0x6a5841, mat((r() - 0.5) * len * 0.9, f.floorY + h + 0.018 + r() * 0.02, 0.0055, 0, 0, 0, 0.02 + r() * 0.04, 0.02 + r() * 0.03, 0.003)));   // drips above it
    out.push(...place(L, m));
  }
  // silt and sticks left around the foot
  const hx = (f.x1 - f.x0) / 2 + 0.12, hz = (f.z1 - f.z0) / 2 + 0.12;
  for (let i = 0; i < 12; i++) { const side = i % 4, t = r() * 2 - 1; const x = f.cx + (side === 0 ? hx : side === 1 ? -hx : t * hx), z = f.cz + (side === 2 ? hz : side === 3 ? -hz : t * hz); out.push(colored(BOX, i % 3 ? 0x5a4a38 : 0x3f3328, mat(x, f.floorY - 0.07 + 0.006, z, 0, r() * 3, 0, 0.05 + r() * 0.1, 0.008, 0.012 + r() * 0.012))); }
  return out;
}

function debris(f: Frame, r: () => number): G[] {
  const out: G[] = [], nz = f.ridgeZ ? 0 : 1, nx = f.ridgeZ ? 1 : 0;   // against a long side wall
  const m = faceMatrix(f, nx, nz, 0), L: G[] = [], len = faceLen(f, nx), ico = new THREE.IcosahedronGeometry(1, 0);
  const soil = [0x5f4d38, 0x6e5a42, 0x4e3f2e];
  for (let i = 0; i < 9; i++) { const s = 0.05 + r() * 0.07, x = (r() - 0.5) * len * 0.5; L.push(colored(ico, soil[i % 3], mat(x, f.floorY - 0.03 + s * 0.3, 0.05 + r() * 0.1, r() * 3, r() * 3, 0, s * 2.2, s * 0.9, s * 1.6))); }
  L.push(colored(ico, 0x57452f, mat(0, f.floorY + 0.02, 0.07, 0, 0, 0, 0.5, 0.12, 0.2)));                                // the heap against the wall
  L.push(colored(ico, 0x6a5841, mat(0.05, f.floorY + 0.07, 0.04, 0, 0, 0, 0.3, 0.1, 0.12)));
  for (let i = 0; i < 6; i++) { const s = 0.025 + r() * 0.03; L.push(colored(ico, [0x7b7466, 0x8a8272, 0x666054][i % 3], mat((r() - 0.5) * len * 0.6, f.floorY + s * 0.5, 0.12 + r() * 0.25, r() * 3, r() * 3, 0, s * 1.2, s, s))); }   // stones rolled out
  L.push(colored(BOX, 0x4a3b28, mat(0.12, f.floorY + 0.09, 0.14, 0.2, 0.3, 0.3, 0.28, 0.02, 0.02)));                      // a broken log
  out.push(...place(L, m));
  return out;
}

function cracks(f: Frame, r: () => number): G[] {
  const out: G[] = [], [nx, nz] = seenFirst(r)[0], L: G[] = [];
  // the crack hangs on bare wall, clear of every window and the door
  const yaw0 = Math.atan2(nx, nz), rx = Math.cos(yaw0), rz = -Math.sin(yaw0), half = (nx !== 0 ? f.z1 - f.z0 : f.x1 - f.x0) / 2;
  const spans = f.windows.filter(w => w.nx === nx && w.nz === nz).map(w => { const c = (w.cx - f.cx) * rx + (w.cz - f.cz) * rz; return [c - w.w / 2 - 0.04, c + w.w / 2 + 0.04]; });
  if (f.door && f.door.nx === nx && f.door.nz === nz) spans.push([f.door.at - f.door.w / 2 - 0.05, f.door.at + f.door.w / 2 + 0.05]);
  spans.push([-1e3, -half + 0.45], [half - 0.45, 1e3]);   // and clear of the corners (trim, porch ends)
  // scan the face for the widest bare stretch: the crack run is [a - 0.26, a + 0.2]; the best a leaves the most room to the nearest obstacle
  let along = 0, best = -Infinity;
  for (let a = -half; a <= half; a += 0.03) {
    const lo = a - 0.26, hi = a + 0.2;
    let room = Infinity;
    for (const [s0, s1] of spans) room = Math.min(room, lo >= s1 ? lo - s1 : hi <= s0 ? s0 - hi : -1);
    const score = room + r() * 0.01;
    if (score > best) { best = score; along = a; }
  }
  const m = faceMatrix(f, nx, nz, along);
  const H = Math.max(0.25, f.eaveY - f.floorY);   // the wall's own height: the crack runs from under the eave to near the ground
  let x = -0.1, y = f.floorY + H * 0.9;
  // eighteen short strokes (was nine hard ones) that taper from a wide scar under the eave to a hairline near the ground, with a faint pale halo either side: it reads as split plaster, not as a chain of boxes
  const N = 18;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), dx = (r() - 0.4) * 0.014, dy = -(H * 0.82) / N * (0.85 + r() * 0.3), a = Math.atan2(dy, dx) + Math.PI / 2, len = Math.hypot(dx, dy) * 1.28;
    const wScar = 0.032 - 0.018 * t, wCore = 0.011 - 0.007 * t, cx = x + dx / 2, cy = y + dy / 2;
    // (sat 2 cm out: the siding's battens stand proud of the wall plane and hid a 5 mm decal)
    L.push(colored(BOX, 0xcfc6b4, mat(cx, cy, 0.0195, 0, 0, a, wScar * 1.6, len, 0.003)));   // the soft halo of chipped paint
    L.push(colored(BOX, 0xe6dccb, mat(cx, cy, 0.02, 0, 0, a, wScar, len, 0.004)));            // the pale scar
    L.push(colored(BOX, 0x15110d, mat(cx, cy, 0.0225, 0, 0, a, wCore, len, 0.004)));          // the dark core
    if (i % 5 === 2) L.push(colored(BOX, 0xdcd2c0, mat(x + (r() - 0.5) * 0.07, y - 0.02, 0.021, 0, 0, r() * 3, 0.034, 0.026, 0.004)));   // a flake of plaster gone, bare wall behind
    x += dx; y += dy;
  }
  for (let i = 0; i < 7; i++) { const s = 0.012 + r() * 0.02; L.push(colored(BOX, [0xe3dac8, 0xcbc4b4, 0xb9b09e][i % 3], mat(x + (r() - 0.5) * 0.2, f.floorY + s * 0.5, 0.02 + r() * 0.05, 0, r() * 3, 0, s * 1.8, s, s))); }   // fallen plaster chips on the ground
  L.push(colored(BOX, 0xcbc4b4, mat(x, f.floorY + 0.01, 0.03, 0, 0, 0, 0.2, 0.006, 0.07)));                                 // plaster dust and chips below
  out.push(...place(L, m));
  return out;
}

function soot(f: Frame, level: number, r: () => number): G[] {
  const out: G[] = [], n = level >= 0.75 ? 4 : level >= 0.5 ? 3 : 2, faces = seenFirst(r);
  for (let i = 0; i < n; i++) {
    const [nx, nz] = faces[i], len = faceLen(f, nx), m = faceMatrix(f, nx, nz, 0);
    const parts = scorchPieces({ id: f.id + i, w: len }).slice(1).map(g => g.applyMatrix4(mat(0, f.floorY - 0.0, 0, 0, 0, 0, 1.15, 1.15 + level * 0.7, 1)));
    out.push(...place(parts, m));
    // tongues up the wall above the windows
    const L: G[] = [];
    for (let k = 0; k < 3; k++) L.push(colored(BOX, 0x16130f, mat((r() - 0.5) * len * 0.7, f.floorY + 0.3 + level * 0.12, 0.0058, 0, 0, (r() - 0.5) * 0.1, 0.03 + r() * 0.03, 0.14 + level * 0.18, 0.003)));
    out.push(...place(L, m));
  }
  return out;
}

function embers(f: Frame, r: () => number, side: number): G[] {
  const sl = slopeOf(f, side), out: G[] = [];
  for (let i = 0; i < 7; i++) out.push(onSlope(f, sl, 0xff6a1a, 0.3 + r() * 0.4, (r() - 0.5) * sl.hd * 0.9, 0.034, 0.025 + r() * 0.02, 0.025 + r() * 0.02, 0.008, r() * 3));
  return out;
}

function wreck(f: Frame, kind: 'burned' | 'rubble', r: () => number): G[] {
  const sc = Math.max(0.5, Math.min((f.x1 - f.x0), (f.z1 - f.z0)) / 1.9);
  const parts = kind === 'burned' ? burnPieces(f.id, r).map(g => g.scale(1.8, 1.8, 1.8)) : rubblePieces({ id: f.id });
  return place(parts.map(g => g.scale(sc, sc, sc)), mat(f.cx, f.floorY, f.cz));
}

export interface Built { main: G | null; embers: G | null; tris: number }

/** Build the merged geometry for every damaged building. `frames` are measured; `looks` come from the sim. */
export function buildDamage(items: ReadonlyArray<{ frame: Frame; look: DamageLook }>): Built {
  const main: G[] = [], hot: G[] = [];
  for (const { frame: f, look: l } of items) {
    const r = mulberry32(hashOf(f.id) + 17), side = hashOf(f.id) % 2 ? 1 : -1;
    if (l.wreck !== 'none') { main.push(...wreck(f, l.wreck, r)); if (l.embers > 0) hot.push(...embers({ ...f, ridgeY: f.floorY + 0.2, eaveY: f.floorY + 0.05 }, r, side)); continue; }
    if (l.soot > 0) main.push(...soot(f, l.soot, r));
    if (l.burnedRoof) { for (const sd of [side, -side]) { main.push(...burnedHole(f, sd, r)); if (l.embers > 0) hot.push(...embers(f, mulberry32(hashOf(f.id) + 17 + 3), sd)); } }
    if (l.tarp > 0) { main.push(...tarp(f, l.tarp, r, side)); main.push(...tarp(f, l.tarp * 0.6, r, -side)); }
    if (l.patchRoof > 0) { main.push(...roofPatch(f, l.patchRoof, r, -side)); main.push(...roofPatch(f, l.patchRoof * 0.7, r, side)); }
    if (l.boarded > 0) main.push(...windowBoards(f, l.boarded, r));
    if (l.door !== 'ok') main.push(...doorDamage(f, l.door, r));
    if (l.patchWall > 0) main.push(...wallPatches(f, l.patchWall, r));
    if (l.waterline > 0) main.push(...waterline(f, l.waterline, r));
    if (l.debris) main.push(...debris(f, r));
    if (l.cracks) main.push(...cracks(f, r));
  }
  const merge = (list: G[]): G | null => (list.length ? mergeGeometries(list.map(g => (g.index ? g.toNonIndexed() : g))) : null);
  const a = merge(main), b = merge(hot);
  return { main: a, embers: b, tris: ((a?.getAttribute('position').count ?? 0) + (b?.getAttribute('position').count ?? 0)) / 3 };
}

/** The layer: owns the merged mesh(es), rebuilds only when a look or a building changes. */
export class StructureDamageLayer {
  private _mesh: THREE.Mesh | null = null;
  private _hot: THREE.Mesh | null = null;
  private _key = '';
  private readonly _frames = new Map<string, { uuid: string; f: Frame | null }>();
  private readonly _mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02, emissive: 0x120e0b });
  private readonly _hotMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0 });
  private readonly _scene: THREE.Scene;
  private _visible = true;
  constructor(scene: THREE.Scene) { emberGlow(this._mat); this._scene = scene; }

  /** `buildings` are the finished and unfinished groups; `looks` the sim's looks by structure id. */
  sync(buildings: Iterable<{ id: string; group: THREE.Object3D; finished: boolean; home: boolean }>, looks: ReadonlyMap<string, DamageLook>): void {
    const items: Array<{ frame: Frame; look: DamageLook }> = [];
    const keyParts: string[] = [];
    for (const b of buildings) {
      const look = looks.get(b.id);
      if (!look || !isDamaged(look)) continue;
      let c = this._frames.get(b.id);
      if (!c || c.uuid !== b.group.uuid) { c = { uuid: b.group.uuid, f: measure(b.id, b.group, b.home) }; this._frames.set(b.id, c); }
      if (!c.f) continue;
      items.push({ frame: c.f, look });
      keyParts.push(`${b.id}:${c.uuid}:${lookKey(look)}`);
    }
    const key = keyParts.join('|');
    if (key === this._key) return;
    this._key = key;
    this._drop();
    if (!items.length) return;
    const built = buildDamage(items);
    if (built.main) { this._mesh = new THREE.Mesh(built.main, this._mat); this._mesh.name = 'structure-damage'; this._mesh.userData = { noSSAO: true }; this._mesh.castShadow = false; this._mesh.visible = this._visible; this._scene.add(this._mesh); }
    if (built.embers) { this._hot = new THREE.Mesh(built.embers, this._hotMat); this._hot.name = 'structure-damage-embers'; this._hot.userData = { noSSAO: true }; this._hot.castShadow = false; this._hot.visible = this._visible; this._scene.add(this._hot); }
  }

  /** Embers glow only after dusk. */
  setNight(night: number): void { this._hotMat.opacity = Math.min(1, 0.25 + night); }
  get meshCount(): number { return (this._mesh ? 1 : 0) + (this._hot ? 1 : 0); }
  /** Hide the decals in the cutaway and x-ray views (the walls they sit on are not drawn). */
  setVisible(v: boolean): void { this._visible = v; if (this._mesh) this._mesh.visible = v; if (this._hot) this._hot.visible = v; }

  private _drop(): void {
    for (const m of [this._mesh, this._hot]) if (m) { this._scene.remove(m); m.geometry.dispose(); }
    this._mesh = this._hot = null;
  }
  dispose(): void { this._drop(); this._mat.dispose(); this._hotMat.dispose(); }
}
