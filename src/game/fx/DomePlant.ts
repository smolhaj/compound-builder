/**
 * Draws a dome's plant (sim/dome/plant.ts `plantLayout`): the air-handling house, chiller yard, water shed and tanks, substation, battery block, pipes
 * and ducts on the ground inside the wall; roof vent hatches and rooftop units on the structure; and the warm path lamps with their pools of light.
 * Three draw calls in all: one merged mesh of the machinery and lamp posts (vertex colors), one instanced mesh of lamp heads (the kit's night-driven `lamp` material)
 * and one instanced mesh of light pools on the ground (the kit's additive `spill_electric` material): no real lights, so the light pool budget is untouched.
 * It rides in the dome's own group (local frame: the dome's center, y 0 at the shell's base). SCALE v2.
 */
import type { RoofState } from '../../sim/dome/yardRoof';
import { WORK_TILE, workTextures, worldUVs } from './portTextures';
import { DECAL_CELLS, decalAtlas, decalBox, decalCap, patchDecalMaterial, withDecalAttrs, type DecalCell, type DecalFace } from './plantDecals';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { plantLayout, type GeoLook, type AirlockLook, type PlantLine, type PlantPart } from '../../sim/dome/plant';
import { inYard, yardPoint, YARD_T, type YardGeom } from '../../sim/dome/plantYard';
import type { PlantCond, PlantKind } from '../../sim/dome/plantUnits';
import type { WaterLoop } from '../../sim/dome/waterLoop';
import type { Filtering } from '../../sim/dome/air';
import type { DomeTier } from '../../sim/dome/tiers';
import { registerNightDim } from '../buildkit/nightDim';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { worldUV } from '../buildkit/shell';
/** The material of the plant yard's armored walls and the service airlock: the dome's own armored panel steel (opaque). */
export const PLANT_STEEL: KitMaterialId = 'panel_steel';
import type { InteriorPlan } from './domeInteriorPlan';
import { interiorPieces } from './DomeInterior';
import { hydroPadTop } from './domeHydro';
import { airlockPieces } from './AirlockProps';
import { airlockDims, airlockLoc } from '../../sim/dome/plantYard';
import { detailTier } from '../buildkit/buildingDetail';

export interface DomePlantFx { group: THREE.Group; key: string; /** Show the buried lines (the underground view). */ setUnder(on: boolean): void; /** The building view: in the cutaway and x-ray views the machinery turns see-through and the sealed passage shows. */ setView(v: 'full' | 'cutaway' | 'xray'): void; dispose(): void }

/** What the renderer needs of the plant's state: the loop, the spares, the dome's turn, which units are hurt, and whether the dome is dark. */
/** A dome floor lamp's pool: its radius in pool units (the unit pool is 0.55 u across the radius) and the share of the spill strength it keeps (night frames inside the glass dome, docs/DECISIONS.md 2026-12-16). */
export const INTERIOR_LAMP_POOL = 1.3;
/** A dome lamp's head: its size against the old box, and its day albedo (a cream cube read as a bright blob under the glass; docs/BACKLOG.md dome day lamps). */
export const HEAD_SCALE = 1, HEAD_DAY_TINT = 0.45;
export const INTERIOR_POOL_TINT = 0.5;
export const WINDOW_POOL_MAX = 1.5;

export interface PlantLook { /** QA look of the yard's service airlock (plant.ts `AirlockLook`). */ airlock?: AirlockLook; /** The arcology's plant yard roof state (sim/dome/yardRoof.ts). */ roof?: RoofState; loop?: WaterLoop; spares?: readonly PlantKind[]; rot?: number; hurt?: Readonly<Record<string, PlantCond>>; dark?: boolean; /** The dome floor's dressing (paths, benches, crates, lamps; fx/domeInteriorPlan), merged into the plant's own draw calls, and its signature. */ interior?: InteriorPlan; interiorKey?: string; /** The geothermal purchases drawn in and outside the yard (plant.ts `GeoLook`). */ geo?: GeoLook; /** The arcology's control block's centre in the dome's local frame, so a struck block burns there. */ control?: { x: number; z: number } }
export const plantKey = (tier: DomeTier, r: number, filtering: Filtering, o: PlantLook = {}): string =>
  `${tier}:${o.roof ?? 'closed'}:${o.airlock ?? 's'}:${r.toFixed(2)}:${filtering}:${o.loop ?? 'none'}:${(o.spares ?? []).join(',')}:${o.rot ?? 0}:${Object.entries(o.hurt ?? {}).filter(([, c]) => c !== 'ok').map(([k, c]) => k + c).sort().join(',')}:${o.interiorKey ?? ''}:${o.dark ? 1 : 0}:${o.control ? 'c' : ''}:${o.geo ? `${o.geo.tower ? 't' : ''}${o.geo.loop ? 'l' + (o.geo.bores ?? 0) : ''}${o.geo.well ? 'w' : ''}` : ''}:${detailTier()}`;

const LINE_COLOR: Record<PlantLine['kind'], number> = { power: 0xd9822b, chill: 0x4f9bd0, water: 0x2f7fb5, feeder: 0xe0a030, passage: 0x35e0c8 };
const CHAR = 0x1c1a18;
const tint = (hex: number, cond: PlantCond | undefined): number => {
  if (!cond || cond === 'ok') return hex;
  return new THREE.Color(hex).lerp(new THREE.Color(CHAR), cond === 'down' ? 0.78 : 0.38).getHex();
};

/** Height of each tier's stem wall: the shell's base stands this far above the group's origin (game/buildkit/domeBuildings LOOK). */
const STEM: Partial<Record<DomeTier, number>> = { glass: 0.08, arcology: 0.14 };

/** The yard's level plane: the highest ground under its footprint (and a margin), so its roof and wall tops are one flat level on sloping land. */
export function yardLevel(y: YardGeom | null | undefined, ground: (x: number, z: number) => number): number {
  if (!y) return 0;
  let m = -Infinity;
  for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) { const [x, z] = yardPoint(y, -y.W / 2 - 0.2 + (y.W + 0.4) * i / 8, -0.2 + (y.D + 0.4) * j / 4); m = Math.max(m, ground(x, z)); }
  return m;
}

/** A dark footing strip round a wall run's foot (the contact cue: on a slope the downhill end read as floating, with no shade where it meets the ground). */
function footing(q: PlantPart, bot: number, color: number): THREE.BufferGeometry {   // (`bot` is the lowest ground under the run: the strip straddles it)
  let f: THREE.BufferGeometry = new THREE.BoxGeometry(q.w + 0.04, 0.15, q.d + 0.04);
  f.translate(0, 0.0, 0); f.rotateY(q.rot); f.translate(q.x, bot, q.z);
  f = f.index ? f.toNonIndexed() : f; f.deleteAttribute('uv');
  const fc = new THREE.Color(color).multiplyScalar(0.38), nf = f.attributes.position.count, colf = new Float32Array(nf * 3);
  for (let i = 0; i < nf; i++) { colf[i * 3] = fc.r; colf[i * 3 + 1] = fc.g; colf[i * 3 + 2] = fc.b; }
  f.setAttribute('color', new THREE.BufferAttribute(colf, 3));
  return f;
}


/**
 * A gravel apron and a stone kerb round the yard's three outer sides (render only, the pad and its plan are untouched): the wall's lit face stood over a shaded bank with a hard
 * straight crest and no contact cue, so it read as hanging. The apron lies on the ground just outside the wall (dark against the foot, an occlusion strip, lightening to gravel),
 * round its corners, and ends in a rounded stone kerb whose face drops to the lowest ground just past it: the crest is a built edge, not a ruled line against the grass.
 */
export function apronGeometry(y: YardGeom, ground: (x: number, z: number) => number, wallColor: number): THREE.BufferGeometry | null {
  const T = YARD_T / 2, a = y.W / 2 + T, b = y.D + T, ARC = 6, NV = Math.max(3, Math.ceil(y.D / 0.25)), NU = Math.max(3, Math.ceil(y.W / 0.25));
  // the outline offset s from the wall's outer faces: up the left side, round the corner, across the outer side, round, down the right side (local u, v)
  const line = (s: number): Array<[number, number]> => {
    const p: Array<[number, number]> = [];
    for (let i = 0; i <= NV; i++) p.push([-a - s, (b + 0) * i / NV]);
    for (let i = 1; i <= ARC; i++) { const t = Math.PI / 2 * i / ARC; p.push([-a - s * Math.cos(t), b + s * Math.sin(t)]); }
    for (let i = 1; i < NU; i++) p.push([-a + 2 * a * i / NU, b + s]);
    for (let i = 0; i <= ARC; i++) { const t = Math.PI / 2 * (1 - i / ARC); p.push([a + s * Math.cos(t), b + s * Math.sin(t)]); }
    for (let i = 1; i <= NV; i++) p.push([a + s, b * (1 - i / NV)]);
    return p;
  };
  const gravel = new THREE.Color(wallColor).multiplyScalar(0.62), stone = new THREE.Color(0x85857d);
  const rows: Array<{ s: number; lift: number; col: THREE.Color }> = [
    { s: 0.03, lift: 0.014, col: gravel.clone().multiplyScalar(0.34) },
    { s: 0.12, lift: 0.016, col: gravel.clone().multiplyScalar(0.55) },
    { s: 0.3, lift: 0.016, col: gravel.clone().multiplyScalar(0.82) },
    { s: 0.55, lift: 0.016, col: gravel.clone() },
    { s: 0.64, lift: 0.03, col: stone.clone().multiplyScalar(1.0) },         // the kerb's rounded lip (a little proud of the gravel)
    { s: 0.7, lift: 0.014, col: stone.clone().multiplyScalar(0.8) },
  ];
  const pos: number[] = [], col: number[] = [];
  const tri = (P: THREE.Vector3[], C: THREE.Color[], idx: number[]): void => { for (const i of idx) { pos.push(P[i].x, P[i].y, P[i].z); col.push(C[i].r, C[i].g, C[i].b); } };
  const pts = rows.map(r => line(r.s).map(([u, v]) => { const [x, z] = yardPoint(y, u, v); return new THREE.Vector3(x, ground(x, z) + r.lift, z); }));
  const n = pts[0].length;
  for (let k = 0; k + 1 < rows.length; k++) for (let i = 0; i + 1 < n; i++) {
    const P = [pts[k][i], pts[k][i + 1], pts[k + 1][i + 1], pts[k + 1][i]], C = [rows[k].col, rows[k].col, rows[k + 1].col, rows[k + 1].col];
    // wind so the normal points up whichever way the yard is turned
    const nrm = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
    tri(P, C, nrm.y >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]);
  }
  // the kerb's outer face: from the lip down to the lowest ground within 0.3 u past it, both windings (it is a thin lip)
  const last = pts[pts.length - 1], face: THREE.Vector3[] = [], cf = stone.clone().multiplyScalar(0.55);
  const out = line(rows[rows.length - 1].s + 0.1);
  for (let i = 0; i < n; i++) {
    const [u, v] = out[i]; let low = Infinity;
    for (const e of [0, 0.15, 0.3]) { const o = line(rows[rows.length - 1].s + 0.1 + e)[i]; const [x, z] = yardPoint(y, o[0], o[1]); low = Math.min(low, ground(x, z)); }
    const [x, z] = yardPoint(y, u, v); face.push(new THREE.Vector3(x, Math.max(last[i].y - 0.35, Math.min(last[i].y - 0.04, low - 0.06)), z));
  }
  const top = pts[pts.length - 1];
  for (let i = 0; i + 1 < n; i++) {
    const P = [top[i], top[i + 1], face[i + 1], face[i]], C = [stone.clone().multiplyScalar(0.8), stone.clone().multiplyScalar(0.8), cf, cf];
    tri(P, C, [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * The tower pad on the open bank, laid on the ground instead of standing as a slab: a 0.46 u square bed of concrete draped over the slope, its rim sunk a hair into the earth, so the
 * downhill edge never shows as a small grey wedge away from the wall (the old plinth reached down to the lowest ground under it, and on a bank that is a wedge). Pegs sit on it as before.
 */
export function towerPadGeometry(y: YardGeom, ground: (x: number, z: number) => number, color: number): THREE.BufferGeometry {
  const cs = [-0.23, -0.1, 0.1, 0.23], pos: number[] = [], col: number[] = [], base = new THREE.Color(color);
  const at = (i: number, j: number): [number, number, number, number] => {
    const du = cs[i], dv = cs[j], rim = i === 0 || i === 3 || j === 0 || j === 3, x = y.towerSlot[0] + du * y.et[0] + dv * y.er[0], z = y.towerSlot[1] + du * y.et[1] + dv * y.er[1];
    return [x, ground(x, z) + (rim ? 0.0 : 0.045), z, rim ? 0.8 : 1];
  };
  const vs = (a: number[]): void => { pos.push(a[0], a[1], a[2]); col.push(base.r * a[3], base.g * a[3], base.b * a[3]); };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1);
    const up = (B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0]) <= 0;   // (the y component of the winding's normal: wind so it points up)
    for (const v of up ? [A, B, C, A, C, D] : [A, C, B, A, D, C]) vs(v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** How far a wall run's foot reaches below the lowest ground under it: the graded pad's edge falls away faster than the sampled ground, so a shallow foot showed as a gap under the downhill corner. */
const WALL_DEEP = 0.4;

function partGeometry(q: PlantPart, ground: (x: number, z: number) => number, stem: number, color = q.color, level = 0, onFooting?: (f: THREE.BufferGeometry) => void): THREE.BufferGeometry {
  if (q.wallTop !== undefined && q.shape === 'box') {
    // a wall run: from the lowest ground under it (less the embed y0) up to the yard's level top, so wall tops are level whatever the slope does
    const c = Math.cos(q.rot), sn = -Math.sin(q.rot);
    // (the whole footprint, corners included: a centerline sample let the downhill corner hang in the air)
    const gs: number[] = []; for (const k of [-0.5, -0.25, 0, 0.25, 0.5]) for (const e of [-0.5, 0, 0.5]) gs.push(ground(q.x + c * q.w * k + Math.sin(q.rot) * (q.d * e + 0.3 * Math.sign(e)), q.z + sn * q.w * k + Math.cos(q.rot) * (q.d * e + 0.3 * Math.sign(e))));   // (0.3 u past each face too: the ground a viewer sees at the wall's foot, so the downhill corner does not read as floating)
    const gmin = Math.min(...gs) + q.y0, bot = gmin - WALL_DEEP, top = level + q.wallTop;
    const h = Math.max(0.02, top - bot);
    let g: THREE.BufferGeometry = new THREE.BoxGeometry(q.w, h, q.d);
    g.translate(0, h / 2, 0); g.rotateY(q.rot); g.translate(q.x, bot, q.z);
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    const c0 = new THREE.Color(color), n0 = g.attributes.position.count, col0 = new Float32Array(n0 * 3);
    for (let i = 0; i < n0; i++) { col0[i * 3] = c0.r; col0[i * 3 + 1] = c0.g; col0[i * 3 + 2] = c0.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col0, 3));
    const ft = footing(q, gmin + 0.02, color);
    if (onFooting) { onFooting(ft); return g; }
    return mergeGeometries([g, ft], false) ?? g;
  }
  if ((q.skirt || q.plinth) && q.shape === 'box' && !q.high && !q.onShell && !q.lie) {
    // a wall segment on a slope: its top stays where it was (the yard's level plane, else the ground at its middle), its foot reaches the lowest ground under the whole footprint (corners included)
    const c = Math.cos(q.rot), sn = -Math.sin(q.rot), sr = Math.sin(q.rot), cr = Math.cos(q.rot), gs: number[] = [], out = q.plinth ? 0.04 : 0.6;
    for (const k of [-0.5, -0.25, 0, 0.25, 0.5]) for (const e of [-0.5, 0, 0.5]) gs.push(ground(q.x + c * q.w * k + sr * (q.d * e + out * Math.sign(e)), q.z + sn * q.w * k + cr * (q.d * e + out * Math.sign(e))));      // (0.6 u past each face too: the yard sits on a graded pad whose edge falls away to the natural slope just outside the wall)
    const gmin = Math.min(...gs) + q.y0, top = (q.lvl ? level : ground(q.x, q.z)) + q.y0 + q.h, bot = gmin - WALL_DEEP, h = Math.max(q.h, top - bot);
    let g: THREE.BufferGeometry = new THREE.BoxGeometry(q.w, h, q.d);
    g.translate(0, h / 2, 0); g.rotateY(q.rot); g.translate(q.x, bot, q.z);
    g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv');
    const c0 = new THREE.Color(color), n0 = g.attributes.position.count, col0 = new Float32Array(n0 * 3);
    for (let i = 0; i < n0; i++) { col0[i * 3] = c0.r; col0[i * 3 + 1] = c0.g; col0[i * 3 + 2] = c0.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col0, 3));
    const ft = footing(q, gmin + 0.02, color);
    if (onFooting) { onFooting(ft); return g; }
    return mergeGeometries([g, ft], false) ?? g;
  }
  let g: THREE.BufferGeometry = q.shape === 'box' ? (q.soft !== undefined ? softFrame(q.w, q.h, q.d) : new THREE.BoxGeometry(q.w, q.h, q.d)) : new THREE.CylinderGeometry(q.r2 ?? q.r, q.r, q.h, q.r < 0.03 ? 6 : q.r > 0.045 ? 12 : 10);
  if (q.decal && q.shape === 'cyl' && q.decal.face === 'cap' && canvasOk()) decalCap(g as THREE.CylinderGeometry, q.decal.cell as DecalCell);
  if (q.decal && q.shape === 'box' && canvasOk() && (DECAL_CELLS as readonly string[]).includes(q.decal.cell)) decalBox(g, q.decal.cell as DecalCell, q.decal.face as DecalFace, q.decal.flip);
  if (q.topOnly && q.shape === 'box' && q.soft === undefined) { const idx = g.index!.array as Uint16Array, keep: number[] = []; for (let k = 0; k < 6; k++) keep.push(idx[2 * 6 + k]); g.setIndex(keep); }
  if (q.shape === 'cyl' && !q.onShell && !q.lie && !q.high && q.y0 <= 0.001) noBottom(g as THREE.CylinderGeometry);
  if (q.shape === 'box' && !q.topOnly && q.soft === undefined && !q.onShell && !q.lie && !q.high && (q.y0 <= 0.001 || q.noBottom)) { const idx = g.index!.array as Uint16Array, keep: number[] = []; for (let f = 0; f < 6; f++) if (f !== 3) for (let k = 0; k < 6; k++) keep.push(idx[f * 6 + k]); g.setIndex(keep); }      // (a box standing on the floor: its underside is never seen)
  if (q.onShell) {
    const { theta, phi } = q.onShell;
    g.translate(0, q.h / 2, 0); g.rotateY(q.rot);
    const n = new THREE.Vector3(Math.sin(theta) * Math.sin(phi), Math.cos(theta), Math.sin(theta) * Math.cos(phi));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
    g.translate(q.x, stem + q.y0, q.z);
  } else if (q.lie) {
    g.rotateX(Math.PI / 2); g.rotateY(q.rot);
    g.translate(q.x, (q.lvl ? level : q.gat ? ground(q.gat[0], q.gat[1]) : ground(q.x, q.z)) + q.y0, q.z);
  } else {
    g.translate(0, q.h / 2, 0); g.rotateY(q.rot);
    g.translate(q.x, q.lvl ? level + q.y0 : q.high ? stem + q.y0 : (q.gat ? ground(q.gat[0], q.gat[1]) : ground(q.x, q.z)) + q.y0, q.z);
  }
  g = g.index ? g.toNonIndexed() : g;
  if (q.selfLit && canvasOk()) g.setAttribute('aDec', new THREE.BufferAttribute(new Uint8Array(g.getAttribute('position').count).fill(3), 1));
  if (!g.getAttribute('aDec')) g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3);
  const inner = q.soft !== undefined ? new THREE.Color(q.soft) : null;
  if (inner) { for (let i = 0; i < n; i++) { const k = (g.getAttribute('aSoft') as THREE.BufferAttribute).getX(i), m = c.clone().lerp(inner, k); col[i * 3] = m.r; col[i * 3 + 1] = m.g; col[i * 3 + 2] = m.b; } g.deleteAttribute('aSoft'); }
  else {
    // a baked light so a plain box has form: tops lighter, undersides darker, and the foot of an upright face darker (ground grime and occlusion), per part
    g.computeBoundingBox(); const bb = g.boundingBox!, hy = Math.max(1e-4, bb.max.y - bb.min.y), nm = g.getAttribute('normal');
    const hh = Math.sin(q.x * 91.7 + q.z * 57.3 + q.y0 * 13.1) * 4375.85, wear = 0.95 + 0.1 * (hh - Math.floor(hh));
    for (let i = 0; i < n; i++) {
      const ny = nm ? nm.getY(i) : 0, ty = (g.attributes.position.getY(i) - bb.min.y) / hy;
      const k = wear * (ny > 0.5 ? 1.1 : ny < -0.5 ? 0.7 : (q.h > 0.12 ? 0.72 + 0.28 * Math.pow(ty, 0.6) : 0.94));
      col[i * 3] = Math.min(1, c.r * k); col[i * 3 + 1] = Math.min(1, c.g * k); col[i * 3 + 2] = Math.min(1, c.b * k);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
const canvasOk = (): boolean => typeof document !== 'undefined';
/** A footprint frame (top only): its rim vertices (flag 0) fade to the inner edge (flag 1), which `partGeometry` turns into the part's two colors. */
function softFrame(w: number, h: number, d: number): THREE.BufferGeometry {
  const hw = w / 2, hd = d / 2, m = Math.min(w, d) * 0.3, iw = hw - m, id = hd - m, y = h;
  const P: number[][] = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [-iw, -id], [iw, -id], [iw, id], [-iw, id]], pos: number[] = [], soft: number[] = [];
  const tri = (a: number, b: number, c: number): void => { for (const i of [a, c, b]) { pos.push(P[i][0], y, P[i][1]); soft.push(i >= 4 ? 1 : 0); } };
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; tri(i, j, 4 + j); tri(i, 4 + j, 4 + i); }
  tri(4, 5, 6); tri(4, 6, 7);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aSoft', new THREE.Float32BufferAttribute(soft, 1)); g.computeVertexNormals();
  g.translate(0, -h / 2, 0);   // (the caller lifts every box by half its height)
  return g;
}

/** Leave out a cylinder's bottom cap (the last index group): a post standing on the floor never shows it. */
function noBottom(g: THREE.CylinderGeometry): THREE.CylinderGeometry {
  const grp = g.groups[2]; if (!grp) return g; const idx = g.index!.array, keep: number[] = [];
  for (let i = 0; i < idx.length; i++) if (i < grp.start || i >= grp.start + grp.count) keep.push(idx[i]);
  g.setIndex(keep); return g;
}

/** `r`: shell radius (world units); `ground(lx, lz)`: terrain height in the dome's local frame. */
export function makeDomePlant(tier: DomeTier, r: number, filtering: Filtering, ground: (lx: number, lz: number) => number, look: PlantLook = {}): DomePlantFx {
  const plant = plantLayout(tier, r, filtering, { loop: look.loop, spares: look.spares, rot: look.rot, roof: look.roof, airlock: look.airlock, geo: look.geo, control: look.control }), stem = STEM[tier] ?? 0.1, hurt = look.hurt ?? {};
  const group = new THREE.Group();
  group.name = 'dome_plant';
  const owned: Array<{ dispose(): void }> = [];
  const level = yardLevel(plant.yard, ground);
  const canvas = typeof document !== 'undefined';      // (no canvas in the node tests: the armored parts then join the machinery mesh)
  const geos: THREE.BufferGeometry[] = [], steelGeos: THREE.BufferGeometry[] = [];
  for (const q of plant.parts) { if (q.plinth && plant.yard) { geos.push(towerPadGeometry(plant.yard, ground, q.color)); continue; } const st = !!(q.steel && canvas); (st ? steelGeos : geos).push(partGeometry(q, ground, stem, tint(q.color, q.unit ? hurt[q.unit] : undefined), level, st ? f => geos.push(f) : undefined)); }   // (a steel wall's dark footing joins the colored machinery mesh: in the steel mesh it lost its color and gave no contact cue)
  if (plant.yard) { const ap = apronGeometry(plant.yard, ground, 0xa6a8a4); if (ap) geos.push(ap); }   // (the apron and kerb: the contact cue under the yard wall)
  // the service airlock is fitted out (tools, PPE, spare parts for the yard machinery): colored low-poly pieces in the same merged mesh
  if (plant.yard) { const d = airlockDims(plant.yard), [cx, cz] = airlockLoc(d.fr, 0, d.cz); group.userData.airHi = detailTier(); for (const g of airlockPieces(plant.yard, ground(cx, cz) + 0.012, detailTier() === 'high')) geos.push(g); }
  // a unit that is out burns and smokes: stylized flames and a plume in the same merged mesh (no extra draw call)
  for (const u of plant.units) {
    const c = hurt[u.id]; if (!c || c === 'ok') continue;
    const s = plant.scale, fl = (dx: number, dz: number, h: number, rad: number, col: number, y0 = 0): THREE.BufferGeometry => partGeometry({ shape: 'cyl', x: u.x + dx * s, z: u.z + dz * s, y0, w: 0, h: h * s, d: 0, r: rad * s, rot: 0, color: col }, ground, stem);
    if (c === 'down') { geos.push(fl(0.1, 0, 0.3, 0.07, 0xe8601a, 0.45 * s), fl(-0.12, 0.08, 0.2, 0.05, 0xf2a21f, 0.5 * s), fl(0.02, -0.1, 0.24, 0.05, 0xd9461a, 0.45 * s)); }
    geos.push(fl(0.05, 0, c === 'down' ? 0.45 : 0.25, c === 'down' ? 0.045 : 0.03, 0x4a4643, 0.7 * s), fl(0.07, 0.03, c === 'down' ? 0.35 : 0.2, c === 'down' ? 0.07 : 0.045, 0x6a655f, 1.1 * s));
  }
  // the lamp posts ride the machinery's own merged mesh (thin cylinders, one color)
  // the dome floor's dressing rides along: its pieces in the same merged mesh, its lamps and window-light pools in the same instances (no draw call of their own)
  const lampList: Array<{ x: number; z: number; y: number; k: number; ceil?: 'lvl' | 'gnd'; interior?: boolean }> = plant.lamps.map(l => ({ x: l.x, z: l.z, y: l.y, k: l.k ?? 1, ...(l.ceil ? { ceil: l.ceil } : {}) }));
  if (look.interior) {
    for (const g of interiorPieces(look.interior, ground, !look.dark)) geos.push(g);
    for (const l of look.interior.lamps) lampList.push({ x: l.x, z: l.z, y: 0.62, k: INTERIOR_LAMP_POOL, interior: true });
  }
  const colorPart = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number): THREE.BufferGeometry => {
    const ng = g.index ? g.toNonIndexed() : g; ng.deleteAttribute('uv'); ng.translate(x, y, z);
    const c = new THREE.Color(color), col = new Float32Array(ng.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
    ng.setAttribute('color', new THREE.BufferAttribute(col, 3)); return ng;
  };
  for (const l of lampList) {
    if (l.ceil) continue;      // (a ceiling lamp is just its lit disc, below)
    const onPad = !!plant.yard && inYard(plant.yard, 0, 0, l.x, l.z);      // (a lamp on the yard's pad stands on its level plane)
    geos.push(partGeometry({ shape: 'cyl', x: l.x, z: l.z, y0: 0, w: 0, h: l.y, d: 0, r: 0.014, rot: 0, color: 0x30343a, ...(onPad ? { lvl: true } : {}) }, ground, stem, undefined, level));
    // a real fixture: a flared base collar, a lantern housing (dark frame under the lens), a hooded cap and a ring. The lower tiers draw fewer of them: a Low lamp is its pole and one housing
    // (the lit head and the pool of light are the instanced pair below); a lamp is 144 triangles whole and there are 65 of them in an arcology
    const gy = onPad ? level + 0.045 : ground(l.x, l.z), lt = detailTier(), sides = 8;
    if (lt === 'low') { geos.push(colorPart(new THREE.CylinderGeometry(0.03, 0.026, 0.07, 6), 0x23272c, l.x, gy + l.y + 0.012, l.z)); continue; }
    if (!onPad) geos.push(colorPart(new THREE.CircleGeometry(0.056, 6).rotateX(-Math.PI / 2), 0x1c2314, l.x, gy + 0.0012, l.z));   // (a dark contact patch round the base)
    geos.push(colorPart(noBottom(new THREE.CylinderGeometry(0.022, 0.03, 0.06, sides)), 0x23272c, l.x, gy + 0.03, l.z),
      colorPart(new THREE.CylinderGeometry(0.03, 0.026, 0.014, sides), 0x23272c, l.x, gy + l.y + 0.006, l.z),
      colorPart(new THREE.CylinderGeometry(0.014, 0.046, 0.026, sides), 0x2d3238, l.x, gy + l.y + 0.074, l.z));
    geos.push(colorPart(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 8), 0x23272c, l.x, gy + l.y + 0.057, l.z));
  }
  if (canvas) withDecalAttrs(geos); else geos.forEach(g => { g.deleteAttribute('aDec'); g.deleteAttribute('uv'); });
  const merged0 = geos.length ? mergeGeometries(geos, false) : null;
  geos.forEach(g => g.dispose());
  const merged = merged0 ? worldUVs(merged0, WORK_TILE, canvas) : null;
  if (merged && merged0 !== merged) merged0!.dispose();
  if (merged) {
    // heap: the mesh is flat shaded (the shader derives the normals), so the normal attribute is dead weight; the vertex colors are 8-bit normalized, not three floats
    merged.deleteAttribute('normal');
    { const uv = merged.getAttribute('uv'); if (uv && uv.array instanceof Float32Array) { const h = new THREE.Float16BufferAttribute(uv.count * 2, 2); for (let i = 0; i < uv.count; i++) h.setXY(i, uv.getX(i), uv.getY(i)); merged.setAttribute('uv', h); } }      // (half-float uvs: the tiling and cell coordinates need no more, and the mesh is big)
    const c = merged.getAttribute('color');
    if (c && !(c.array instanceof Uint8Array)) { const a = new Uint8Array(c.count * 3); for (let i = 0; i < a.length; i++) a[i] = Math.round(Math.max(0, Math.min(1, (c.array as Float32Array)[i])) * 255); merged.setAttribute('color', new THREE.BufferAttribute(a, 3, true)); }
  }
  if (merged) {
    const wt = typeof document !== 'undefined' ? workTextures() : null;      // (no canvas in the node tests)
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, ...(wt ? { map: wt.map, normalMap: wt.normalMap, normalScale: new THREE.Vector2(0.65, 0.65) } : {}), roughness: 0.78, metalness: 0.25, flatShading: true, emissive: 0x23282c });
    if (wt) patchDecalMaterial(mat, decalAtlas());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = 'plant_machinery'; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    group.add(mesh); owned.push(merged, mat);
  }
  // the yard's armored walls and the service airlock's walls and leaves: the dome's own panel steel (the shared kit material: same texture, normal map, tint and scale as the dome's
  // base ring and the sally port), opaque. One more mesh; no new material or texture.
  let steelMesh: THREE.Mesh | null = null;
  if (steelGeos.length) {
    steelGeos.forEach(g => g.deleteAttribute('color'));
    const sm0 = mergeGeometries(steelGeos, false); steelGeos.forEach(g => g.dispose());
    if (sm0) {
      const sm = worldUV(sm0); if (sm !== sm0) sm0.dispose();
      // the same painted-steel textures as the dome, a lighter neutral tint and a little self-light so the inside reads (a clone of the shared material: no new texture, still one draw call)
      const stm = (kitMaterial(PLANT_STEEL) as THREE.MeshStandardMaterial).clone(); stm.color.set(0xa4b0bc); stm.emissive.set(0x5a646b); registerNightDim(stm, 0.4, 0.75); owned.push(stm);   // (the self-light that lifts the yard by day fades at night: galvanized panels read near white beside dark ground)
      steelMesh = new THREE.Mesh(sm, stm);
      steelMesh.name = 'plant_steel'; steelMesh.matrixAutoUpdate = false; steelMesh.updateMatrix(); steelMesh.castShadow = false; steelMesh.receiveShadow = false;
      group.add(steelMesh); owned.push(sm);
    }
  }
  const glows = look.interior?.glows ?? [];
  /** A window-light pool never reaches farther than a lamp's: a log house's pool (1.5 half-widths and a bit) was 3 u across its radius, a whole yard of flat light. The grow light keeps its own size. */
  const rOf = (o: { r: number; tint?: string }) => o.tint === 'grow' ? o.r : Math.min(o.r, WINDOW_POOL_MAX);
  if (lampList.length && !look.dark) {
    const n = lampList.length, ng = glows.length;
    const headGeo = new THREE.BoxGeometry(0.06, 0.044, 0.06), heads = new THREE.InstancedMesh(headGeo, kitMaterial('lamp'), n);
    const poolGeo = new THREE.CircleGeometry(0.55, 20); poolGeo.rotateX(-Math.PI / 2);
    const pools = new THREE.InstancedMesh(poolGeo, kitMaterial('spill_electric'), n + ng);
    const m4 = new THREE.Matrix4(), sc = new THREE.Vector3(), q0 = new THREE.Quaternion(), pos = new THREE.Vector3();
    const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), plant.yard?.phi ?? 0);
    lampList.forEach((l, i) => {
      const onPad = !!plant.yard && inYard(plant.yard, 0, 0, l.x, l.z), gy = l.ceil === 'lvl' || onPad ? level + (l.ceil === 'lvl' ? 0 : 0.045) : ground(l.x, l.z);
      if (l.ceil) {      // a lit strip under the roof (or a disc in the tunnel's ceiling), its pool on the floor below
        heads.setMatrixAt(i, m4.compose(pos.set(l.x, (l.ceil === 'lvl' ? level + 0.004 : gy) + l.y, l.z), l.ceil === 'lvl' ? qy : q0, l.ceil === 'lvl' ? sc.set(0, 0, 0) : sc.set(2.6, 0.3, 2.6)));
      } else heads.setMatrixAt(i, m4.compose(pos.set(l.x, gy + l.y + 0.035, l.z), q0, sc.set(HEAD_SCALE, HEAD_SCALE, HEAD_SCALE)));      // (full size: a shrunk head hides inside the housing and goes dark at night; by day the dim albedo and lens carry it)
      pools.setMatrixAt(i, m4.compose(pos.set(l.x, (l.ceil === 'lvl' ? ground(l.x, l.z) + 0.059 : gy + 0.012), l.z), q0, sc.set(l.k, 1, l.k)));
    });
    // (the grow-light pool lies just over the bay's level pad, which stands on the highest ground under it)
    glows.forEach((o, i) => pools.setMatrixAt(n + i, m4.compose(pos.set(o.x, o.tint === 'grow' && look.interior?.hydro ? hydroPadTop(look.interior.hydro, ground) + 0.01 : ground(o.x, o.z) + (o.y ?? 0) + 0.02, o.z), q0, sc.set(rOf(o) / 0.55, 1, rOf(o) / 0.55))));
    // the hydroponic bay's grow light is a purple-white pool: a per-instance tint (the spill material multiplies its emissive by it); every other pool stays white
    // (the dome floor's own lamps throw their pools at a fraction of the strength: they overlap along a path and on the plaza, and added up at full strength they washed the ground to flat cream)
    if (glows.some(o => o.tint === 'grow') || lampList.some(l => l.interior)) {
      const white = new THREE.Color(1, 1, 1), grow = new THREE.Color(0.5, 0.18, 1.3), soft = new THREE.Color(1, 1, 1).multiplyScalar(INTERIOR_POOL_TINT);
      lampList.forEach((l, i) => pools.setColorAt(i, l.interior ? soft : white));
      glows.forEach((o, i) => pools.setColorAt(n + i, o.tint === 'grow' ? grow : soft));
    }
    { const dim = new THREE.Color(HEAD_DAY_TINT, HEAD_DAY_TINT, HEAD_DAY_TINT); for (let i = 0; i < n; i++) heads.setColorAt(i, dim); if (heads.instanceColor) heads.instanceColor.needsUpdate = true; }      // (a duller lens by day; at night the emissive carries it)
    for (const m of [heads, pools]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; group.add(m); }
    pools.renderOrder = 2;
    owned.push(headGeo, poolGeo);
  }
  // the buried lines: only in the underground view (U); each leaves the yard in a sealed sleeve through the footing. The sealed passage is its own mesh: it also
  // shows in the cutaway and x-ray views (a fat teal tube from the service airlock to the yard)
  const lineMesh = (name: string, pick: (ln: PlantLine) => boolean): THREE.Mesh | null => {
    const pieces: THREE.BufferGeometry[] = [];
    for (const ln of plant.lines.filter(pick)) for (let i = 1; i < ln.pts.length; i++) {
      const [ax, az] = ln.pts[i - 1], [bx, bz] = ln.pts[i], len = Math.hypot(bx - ax, bz - az); if (len < 1e-3) continue;
      const rad = ln.kind === 'passage' ? 0.14 : ln.kind === 'feeder' ? 0.035 : 0.025;
      const g = new THREE.CylinderGeometry(rad, rad, len, 8);
      g.rotateZ(Math.PI / 2); g.rotateY(Math.atan2(-(bz - az), bx - ax));
      const mx = (ax + bx) / 2, mz = (az + bz) / 2; g.translate(mx, ground(mx, mz) - ln.depth, mz);
      g.deleteAttribute('uv'); const ng = g.toNonIndexed(), col = new THREE.Color(LINE_COLOR[ln.kind]), arr = new Float32Array(ng.attributes.position.count * 3);
      for (let k = 0; k < ng.attributes.position.count; k++) { arr[k * 3] = col.r; arr[k * 3 + 1] = col.g; arr[k * 3 + 2] = col.b; }
      ng.setAttribute('color', new THREE.BufferAttribute(arr, 3)); pieces.push(ng); g.dispose();
    }
    if (!pieces.length) return null;
    const geo = mergeGeometries(pieces, false); pieces.forEach(g => g.dispose());
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2, emissive: 0x201408, transparent: true, opacity: 0.85 });
    const m = new THREE.Mesh(geo, mat); m.name = name; m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); m.castShadow = false; m.receiveShadow = false;
    group.add(m); owned.push(geo, mat);
    return m;
  };
  const lines = lineMesh('plant_lines', ln => ln.kind !== 'passage'), passage = lineMesh('plant_passage', ln => ln.kind === 'passage');
  let under = false, view: 'full' | 'cutaway' | 'xray' = 'full';
  const machMat = group.getObjectByName('plant_machinery') ? ((group.getObjectByName('plant_machinery') as THREE.Mesh).material as THREE.MeshStandardMaterial) : null;
  const apply = (): void => {
    if (lines) lines.visible = under;
    if (passage) passage.visible = under || view !== 'full';
    if (steelMesh) steelMesh.visible = !(view !== 'full' || under);      // (the armored walls hide in the cutaway, x-ray and underground views, as the building's walls do)
    if (machMat) { const see = view !== 'full' || under; machMat.transparent = see; machMat.opacity = see ? 0.5 : 1; machMat.depthWrite = !see; machMat.needsUpdate = true; }
  };
  group.traverse(o => { if ((o as THREE.Mesh).isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return { group, key: plantKey(tier, r, filtering, look), setUnder: on => { under = on; apply(); }, setView: v => { view = v; apply(); }, dispose: () => { for (const o of owned) o.dispose(); } };
}
