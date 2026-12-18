/**
 * Furnishing sets in the drawing (sim/furnishSets.ts has the rules): each set is a small group of the interior kit's own
 * furniture, packed as one block against a free stretch of the shell's wall after the house's own furniture is down. The block
 * keeps clear of every piece already there, the doors and arches (a hand's breadth beyond their width, and the room's depth
 * in front), the interior partitions and their doorways, and any floor hatch. A set that finds no room is left out. The
 * pieces go to the `interior` layer, so they show in the cutaway and x-ray views like the rest of the room. Pure geometry
 * placement (no randomness): the same house always gets the same room.
 */
import { Furniture, M, type Collider } from './interior';
import * as THREE from 'three';
import { AUDIT, box } from './shell';
import { cot, examGear, gunRack } from './bunkerFurniture';
import type { FurnishCtx, WallOpening } from './shell';
import { ALL_SETS, SET_DEF, type FurnishSet } from '../../sim/furnishSetDefs';

type Wall = 'back' | 'left' | 'right' | 'front';
/** `hung`: fixed to a wall (a shelf on the studs, a tool wall, a chalkboard): the free-standing variant leaves it out. */
interface Item { x: number; z: number; rot?: number; solid?: boolean; hung?: boolean; fn: Parameters<FurnishCtx['I']>[1] }

/** The pieces of each set in the set's frame: x along the wall (centered), z out from the wall into the room, facing +z. Meters. */
const BASE_ITEMS: Partial<Record<FurnishSet, Item[]>> = {
  dining: [
    { x: -0.55, z: 0.2, fn: a => Furniture.shelfUnit(a, 1.0, 1.7, 'jars') },
    { x: 0.55, z: 0.34, fn: a => Furniture.barrel(a) },
    { x: 0, z: 1.45, fn: a => Furniture.table(a, 1.2, 0.85) },
    { x: -0.82, z: 1.45, rot: Math.PI / 2, fn: a => Furniture.chair(a) },
    { x: 0.82, z: 1.45, rot: -Math.PI / 2, fn: a => Furniture.chair(a) },
    { x: 0, z: 1.98, rot: Math.PI, fn: a => Furniture.chair(a) },
  ],
  bedroom: [
    { x: -0.9, z: 0.3, fn: a => Furniture.dresser(a, 1.0) },
    { x: -0.05, z: 0.22, fn: a => Furniture.nightstand(a) },
    { x: 0.85, z: 0.3, fn: a => Furniture.trunk(a) },
    { x: 0, z: 0.95, solid: false, fn: a => Furniture.rug(a, 1.8, 0.7) },
  ],
  sitting: [
    { x: 0, z: 1.0, solid: false, fn: a => Furniture.rug(a, 2.0, 1.3) },
    { x: -0.7, z: 1.0, rot: 0.3, fn: a => Furniture.armchair(a, 'quilt_blue') },
    { x: 0.7, z: 1.0, rot: -0.3, fn: a => Furniture.armchair(a, 'quilt_red') },
    { x: 0.95, z: 0.18, fn: a => Furniture.shelfUnit(a, 0.9, 1.8, 'books') },
    { x: -1.05, z: 0.2, fn: a => Furniture.oilLamp(a, 0, 0, 0), solid: false },
  ],
  workroom: [
    { x: 0, z: 0.38, fn: a => Furniture.workbench(a, 2.4) },
    { x: 0, z: 0.03, solid: false, hung: true, fn: a => Furniture.toolWall(a, 2.4, 1.05) },
    { x: 0.2, z: 0.95, fn: a => Furniture.stool(a) },
  ],
};

/** A school desk with its bench behind it (the sitter faces -z, toward the board). */
function schoolDesk(a: Parameters<Item['fn']>[0]): void {
  Furniture.table(a, 1.0, 0.45);
  a('wood_mid', box(1.0 * M, 0.04 * M, 0.3 * M, 0, 0.42 * M, 0.42 * M));
  for (const sx of [-1, 1]) a('wood_dark', box(0.05 * M, 0.42 * M, 0.26 * M, sx * 0.44 * M, 0, 0.42 * M));
  a('panel_dark', box(0.26 * M, 0.012 * M, 0.2 * M, -0.22 * M, 0.76 * M, 0.02 * M));
  a('books', box(0.2 * M, 0.04 * M, 0.15 * M, 0.2 * M, 0.76 * M, 0.0 * M).rotateY(0.15));
}
/** A chalkboard flat on the wall: a frame, the slate and a chalk tray. */
function chalkboard(a: Parameters<Item['fn']>[0]): void {
  a('wood_mid', box(2.0 * M, 0.95 * M, 0.03 * M, 0, 1.0 * M, 0.0));
  a('panel_dark', box(1.9 * M, 0.85 * M, 0.02 * M, 0, 1.05 * M, 0.012 * M));
  a('wood_dark', box(1.9 * M, 0.03 * M, 0.06 * M, 0, 1.0 * M, 0.05 * M));
  a('trim', new THREE.BoxGeometry(0.2 * M, 0.012 * M, 0.012 * M).translate(-0.4 * M, 1.12 * M, 0.025 * M));
}

const KIT_ITEMS: Partial<Record<FurnishSet, Item[]>> = {
  kitchen: [
    { x: -0.4, z: 0.3, fn: a => Furniture.counter(a, 2.2, 0.3, true) },
    { x: -0.4, z: 0.14, solid: false, hung: true, fn: a => Furniture.wallShelf(a, 1.4, 1.35, 2, 'jars') },
    { x: 1.2, z: 0.36, fn: a => Furniture.fridge(a) },
    { x: -0.4, z: 1.4, fn: a => Furniture.island(a, 1.4) },
    { x: 0.45, z: 1.4, fn: a => Furniture.stool(a) },
    { x: 1.1, z: 1.4, fn: a => Furniture.stool(a) },
  ],
  bunks: [
    { x: -0.65, z: 1.0, fn: a => Furniture.bunk(a, 'quilt_red', 'quilt_blue') },
    { x: 0.65, z: 1.0, fn: a => Furniture.bunk(a, 'quilt_blue', 'quilt_red') },
    { x: 0, z: 0.28, fn: a => Furniture.trunk(a) },
    { x: 0, z: 1.6, solid: false, fn: a => Furniture.rug(a, 0.6, 1.2) },
  ],
  shop: [
    { x: 0, z: 0.03, solid: false, hung: true, fn: a => Furniture.toolWall(a, 2.9, 1.05) },
    { x: -0.5, z: 0.4, fn: a => Furniture.workbench(a, 2.0) },
    { x: -0.5, z: 1.1, fn: a => Furniture.stool(a) },
    { x: 1.0, z: 0.95, fn: a => Furniture.tableSaw(a) },
  ],
  clinic: [
    { x: -1.05, z: 1.0, fn: cot },
    { x: -0.25, z: 1.0, fn: cot },
    { x: 0.55, z: 0.25, fn: a => Furniture.washstand(a) },
    { x: 1.4, z: 0.2, fn: a => Furniture.shelfUnit(a, 0.8, 1.7, 'jars') },
    { x: 0.5, z: 1.25, fn: examGear },
  ],
  armory: [
    { x: -1.1, z: 0.16, fn: gunRack },
    { x: 0.0, z: 0.16, fn: gunRack },
    { x: 1.2, z: 0.28, fn: a => Furniture.rack(a, 1.0, 1.8) },
    { x: -0.55, z: 0.95, fn: a => Furniture.table(a, 1.0, 0.5) },
    { x: -0.55, z: 1.2, rot: Math.PI, fn: a => Furniture.stool(a) },
  ],
  school: [
    { x: 0, z: 0.02, solid: false, hung: true, fn: chalkboard },
    { x: 0.8, z: 0.45, fn: a => Furniture.table(a, 0.9, 0.5) },
    { x: -0.55, z: 1.15, fn: schoolDesk },
    { x: 0.55, z: 1.15, fn: schoolDesk },
  ],
};


/**
 * Compact variants (a kitchenette, a bunk run along the wall, one desk): the same kit in the least floor it can do with, for a home whose
 * free walls and floor have no room for the full block. Same two-line meaning as the full one (same price, same comfort, no new number).
 */
const COMPACT_ITEMS: Partial<Record<FurnishSet, Item[]>> = {
  kitchen: [
    { x: -0.3, z: 0.3, fn: a => Furniture.counter(a, 1.2, 0.2, true) },
    { x: -0.3, z: 0.14, solid: false, hung: true, fn: a => Furniture.wallShelf(a, 1.1, 1.35, 2, 'jars') },
    { x: 0.8, z: 0.36, fn: a => Furniture.fridge(a) },
  ],
  bunks: [
    { x: -0.97, z: 0.5, rot: Math.PI / 2, fn: a => Furniture.bunk(a, 'quilt_red', 'quilt_blue') },
    { x: 0.97, z: 0.5, rot: Math.PI / 2, fn: a => Furniture.bunk(a, 'quilt_blue', 'quilt_red') },
  ],
  shop: [
    { x: -0.2, z: 0.03, solid: false, hung: true, fn: a => Furniture.toolWall(a, 2.0, 1.05) },
    { x: -0.2, z: 0.4, fn: a => Furniture.workbench(a, 1.8) },
    { x: 0.95, z: 0.5, fn: a => Furniture.stool(a) },
  ],
  clinic: [
    { x: -0.5, z: 1.0, fn: cot },
    { x: 0.5, z: 1.0, fn: cot },
    { x: 1.3, z: 0.25, fn: a => Furniture.washstand(a) },
  ],
  armory: [
    { x: -0.65, z: 0.16, fn: gunRack },
    { x: 0.65, z: 0.16, fn: gunRack },
    { x: 1.85, z: 0.28, fn: a => Furniture.rack(a, 1.0, 1.8) },
  ],
  school: [
    { x: 0, z: 0.02, solid: false, hung: true, fn: chalkboard },
    { x: 0.7, z: 0.45, fn: a => Furniture.table(a, 0.9, 0.5) },
    { x: -0.5, z: 1.15, fn: schoolDesk },
  ],
  dining: [
    { x: 0, z: 0.75, fn: a => Furniture.table(a, 1.2, 0.85) },
    { x: -0.82, z: 0.75, rot: Math.PI / 2, fn: a => Furniture.chair(a) },
    { x: 0.82, z: 0.75, rot: -Math.PI / 2, fn: a => Furniture.chair(a) },
  ],
  bedroom: [
    { x: -0.5, z: 0.3, fn: a => Furniture.dresser(a, 1.0) },
    { x: 0.4, z: 0.22, fn: a => Furniture.nightstand(a) },
  ],
  sitting: [
    { x: -0.55, z: 0.7, rot: 0.3, fn: a => Furniture.armchair(a, 'quilt_blue') },
    { x: 0.55, z: 0.7, rot: -0.3, fn: a => Furniture.armchair(a, 'quilt_red') },
    { x: 0, z: 0.2, fn: a => Furniture.oilLamp(a, 0, 0, 0), solid: false },
  ],
  workroom: [
    { x: 0, z: 0.03, solid: false, hung: true, fn: a => Furniture.toolWall(a, 2.0, 1.05) },
    { x: 0, z: 0.38, fn: a => Furniture.workbench(a, 2.0) },
  ],
};


/** A sleeping nook built into the wall: a boarded platform with a mattress, a headboard shelf and a curtain rail (one single bed's floor, 0.9 x 1.9 m; the long side runs along the wall once turned). */
function sleepNook(a: Parameters<Item['fn']>[0], quilt: 'quilt_red' | 'quilt_blue' = 'quilt_blue'): void {
  const w = 0.92 * M, l = 1.9 * M;
  a('wood_dark', box(w, 0.28 * M, l, 0, 0, 0));
  a('wood_mid', box(w + 0.02 * M, 0.04 * M, l + 0.02 * M, 0, 0.28 * M, 0));
  a('linen', box(w - 0.06 * M, 0.14 * M, l - 0.08 * M, 0, 0.32 * M, 0));
  a(quilt, box(w - 0.02 * M, 0.04 * M, l * 0.62, 0, 0.44 * M, l * 0.16));
  a('linen', box(0.55 * M, 0.1 * M, 0.34 * M, 0, 0.44 * M, -l / 2 + 0.26 * M));
  a('wood_dark', box(w, 0.5 * M, 0.04 * M, 0, 0.28 * M, -l / 2 - 0.02 * M));              // headboard
  a('wood_dark', box(0.03 * M, 0.03 * M, l * 0.9, w / 2 + 0.02 * M, 1.3 * M, 0));              // the curtain rail along the open side
}
/** A built-in bench seat with a lift-lid chest under it and a back rail (a window seat or breakfast nook). */
function builtInSeat(a: Parameters<Item['fn']>[0], lm = 1.4): void {
  const l = lm * M;
  a('wood_dark', box(l, 0.4 * M, 0.42 * M, 0, 0, 0));
  a('wood_mid', box(l + 0.02 * M, 0.04 * M, 0.44 * M, 0, 0.4 * M, 0));
  a('quilt_blue', box(l - 0.08 * M, 0.06 * M, 0.38 * M, 0, 0.44 * M, 0));
  a('wood_mid', box(l, 0.5 * M, 0.04 * M, 0, 0.46 * M, -0.2 * M));                         // back board
}
/** The cabinets over a kitchenette's counter: a hung box with two doors. */
function upperCabinet(a: Parameters<Item['fn']>[0], lm = 1.0): void {
  const l = lm * M;
  a('wood_mid', box(l, 0.6 * M, 0.3 * M, 0, 1.4 * M, 0));
  for (const sx of [-1, 1]) a('wood_dark', box(l / 2 - 0.04 * M, 0.52 * M, 0.015 * M, sx * l / 4, 1.44 * M, 0.15 * M));
}

/**
 * Built-in plans for a small home: when a whole kit, its free-standing block and its compact variant all find no floor (a cottage, a guest
 * house, a trailer), the kit is built into the plan instead: a kitchenette along one wall, a sleeping nook, a built-in bench, a tool board
 * over a short bench. Everything is shallow, fixed to the wall and hugs it with a hand's breadth of floor in front of a door, so a small
 * home still reads as lived in. Same two-line meaning as the full kit (same price, same comfort, no new number; beds stay as they are).
 */
const BUILTIN_ITEMS: Partial<Record<FurnishSet, Item[]>> = {
  kitchen: [
    { x: 0, z: 0.3, fn: a => Furniture.counter(a, 1.1, 0.3, true) },
    { x: 0, z: 0.15, solid: false, hung: true, fn: a => upperCabinet(a, 1.1) },
  ],
  bunks: [
    { x: 0, z: 0.5, rot: Math.PI / 2, fn: a => sleepNook(a, 'quilt_red') },
  ],
  shop: [
    { x: 0, z: 0.03, solid: false, hung: true, fn: a => Furniture.toolWall(a, 1.4, 1.05) },
    { x: 0, z: 0.38, fn: a => Furniture.workbench(a, 1.3) },
  ],
  clinic: [
    { x: -0.5, z: 0.5, rot: Math.PI / 2, fn: cot },
    { x: 0.5, z: 0.25, fn: a => Furniture.washstand(a) },
  ],
  armory: [
    { x: -0.4, z: 0.16, fn: gunRack },
    { x: 0.55, z: 0.28, fn: a => Furniture.rack(a, 0.8, 1.8) },
  ],
  school: [
    { x: 0, z: 0.02, solid: false, hung: true, fn: chalkboard },
    { x: 0, z: 0.45, fn: a => Furniture.table(a, 0.9, 0.5) },
  ],
  dining: [
    { x: 0, z: 0.22, fn: a => builtInSeat(a, 1.3) },
    { x: 0, z: 0.8, fn: a => Furniture.table(a, 0.9, 0.5) },
  ],
  sitting: [
    { x: 0, z: 0.22, fn: a => builtInSeat(a, 1.5) },
    { x: 0, z: 0.12, solid: false, hung: true, fn: a => Furniture.wallShelf(a, 1.2, 1.35, 2, 'books') },
  ],
};

const ITEMS: Record<FurnishSet, Item[]> = { ...BASE_ITEMS, ...KIT_ITEMS } as Record<FurnishSet, Item[]>;

const rot2 = (x: number, z: number, th: number): [number, number] => [x * Math.cos(th) + z * Math.sin(th), -x * Math.sin(th) + z * Math.cos(th)];
const WALL_TURN: Record<Wall, number> = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI };

const WALL_OF_TURN = (th: number): Wall => (Object.keys(WALL_TURN) as Wall[]).find(w => Math.abs(WALL_TURN[w] - th) < 1e-6) ?? 'back';
const hit = (a: Collider, b: Collider): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const grow = (c: Collider, m: number): Collider => ({ x0: c.x0 - m, z0: c.z0 - m, x1: c.x1 + m, z1: c.z1 + m });

/** Distance from a point to a segment. */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** The clear zones in front of a shell's doors, arches and bays (the room's own frame). */
export function doorZones(c: Pick<FurnishCtx, 'spec' | 'left' | 'right' | 'front' | 'back'>, D = 0.42, pad = 0.08): Collider[] {
  const { spec: s, left, right, front, back } = c, out: Collider[] = [];
  const wid = (o: WallOpening): number => o.w ?? (o.kind === 'bay' ? 0.5 : 0.16);
  const pass = (o: WallOpening) => o.kind !== 'window';
  for (const o of (s.front ?? []).filter(pass)) out.push({ x0: o.at - wid(o) / 2 - pad, x1: o.at + wid(o) / 2 + pad, z0: front - D, z1: front });
  for (const o of (s.back ?? []).filter(pass)) out.push({ x0: o.at - wid(o) / 2 - pad, x1: o.at + wid(o) / 2 + pad, z0: back, z1: back + D });
  for (const o of (s.left ?? []).filter(pass)) out.push({ x0: left, x1: left + D, z0: o.at - wid(o) / 2 - pad, z1: o.at + wid(o) / 2 + pad });
  for (const o of (s.right ?? []).filter(pass)) out.push({ x0: right - D, x1: right, z0: o.at - wid(o) / 2 - pad, z1: o.at + wid(o) / 2 + pad });
  return out;
}

/** The floor a door needs to swing and a person to step through (0.7 m deep in front of the leaf, as wide as it): nothing solid stands here. Tighter than `doorZones` (which also leaves room for a set's block). */
export function doorClearance(c: Pick<FurnishCtx, 'spec' | 'left' | 'right' | 'front' | 'back'>): Collider[] {
  const { spec: s, left, right, front, back } = c, out: Collider[] = [];
  const D = 0.12;
  const wid = (o: WallOpening): number => o.w ?? (o.kind === 'bay' ? 0.5 : 0.16);
  const pass = (o: WallOpening) => o.kind === 'door';
  for (const o of (s.front ?? []).filter(pass)) out.push({ x0: o.at - wid(o) / 2, x1: o.at + wid(o) / 2, z0: front - D, z1: front });
  for (const o of (s.back ?? []).filter(pass)) out.push({ x0: o.at - wid(o) / 2, x1: o.at + wid(o) / 2, z0: back, z1: back + D });
  for (const o of (s.left ?? []).filter(pass)) out.push({ x0: left, x1: left + D, z0: o.at - wid(o) / 2, z1: o.at + wid(o) / 2 });
  for (const o of (s.right ?? []).filter(pass)) out.push({ x0: right - D, x1: right, z0: o.at - wid(o) / 2, z1: o.at + wid(o) / 2 });
  return out;
}

/** The openings cut in the floor (floor hatches, a stairwell): what a block must keep a hand (hatch) or a landing (stairwell) clear of. */
function floorOpenings(c: FurnishCtx): Collider[] {
  return [...(c.parts.opts.hatches ?? []).map(h => grow(h, 0.08)), ...(c.spec.floorHoles ?? []).map(h => grow(h, 0.16))];
}

/** Whether the block's rectangle `r` (center cx, cz) stands clear of what is already there: `pad` round every piece, the door zones, the openings in the floor and the interior partitions (`partGap`). */
function clearOf(r: Collider, cx: number, cz: number, pad: number, taken: readonly Collider[], zones: readonly Collider[], holes: readonly Collider[], parts: ReadonlyArray<[number, number, number, number]>, partGap = 0.3): boolean {
  if (taken.some(t => hit(grow(t, pad), r)) || zones.some(z => hit(z, r)) || holes.some(h => hit(h, r))) return false;
  return !parts.some(([ax, az, bx, bz]) => {
    // a partition within `partGap` of the block blocks it (its doorway is somewhere along it)
    const cs: Array<[number, number]> = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1], [cx, cz]];
    if (cs.some(([px, pz]) => segDist(px, pz, ax, az, bx, bz) < partGap)) return true;
    const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
    for (let i = 0; i <= n; i++) { const px = ax + (bx - ax) * i / n, pz = az + (bz - az) * i / n; if (px > r.x0 - partGap && px < r.x1 + partGap && pz > r.z0 - partGap && pz < r.z1 + partGap) return true; }
    return false;
  });
}

/** Find a free stretch of wall for a block `w` × `d` (world units). */
function findSpot(c: FurnishCtx, w: number, d: number, taken: readonly Collider[], zones: readonly Collider[], parts: ReadonlyArray<[number, number, number, number]>, start: number, partGap = 0.3, pad = 0.04): { wall: Wall; along: number } | null {
  const order: Wall[] = ['back', 'left', 'right', 'front'];
  const holes = floorOpenings(c);
  const STEP = 0.05;
  for (let wi = 0; wi < 4; wi++) {
    const wall = order[(start + wi) % 4];
    const alongX = wall === 'back' || wall === 'front';
    const lo = (alongX ? c.left : c.back) + w / 2 + 0.02, hi = (alongX ? c.right : c.front) - w / 2 - 0.02;
    if (hi < lo) continue;
    for (let a = lo; a <= hi + 1e-6; a += STEP) {
      // the block's rectangle in the room's frame
      const [ex, ez] = alongX ? [w, d] : [d, w];
      const cx = alongX ? a : wall === 'left' ? c.left + d / 2 : c.right - d / 2;
      const cz = alongX ? (wall === 'back' ? c.back + d / 2 : c.front - d / 2) : a;
      const r: Collider = { x0: cx - ex / 2, x1: cx + ex / 2, z0: cz - ez / 2, z1: cz + ez / 2 };
      if (r.x0 < c.left - 1e-6 || r.x1 > c.right + 1e-6 || r.z0 < c.back - 1e-6 || r.z1 > c.front + 1e-6) continue;
      if (!clearOf(r, cx, cz, pad, taken, zones, holes, parts, partGap)) continue;
      return { wall, along: a };
    }
  }
  return null;
}

/** A block of pieces and the box they fill in the block's own frame (x along, z out; world units), measured from the pieces themselves. */
interface Layout { items: Item[]; x0: number; x1: number; z0: number; z1: number }
const LAYOUTS = new Map<Item[], Layout>();
function layoutOf(items: Item[]): Layout {
  const known = LAYOUTS.get(items);
  if (known) return known;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const it of items) {
    it.fn((_m, g) => {
      g.rotateY(it.rot ?? 0); g.translate(it.x * M, 0, it.z * M); g.computeBoundingBox();
      const b = g.boundingBox!;
      x0 = Math.min(x0, b.min.x); x1 = Math.max(x1, b.max.x); z0 = Math.min(z0, b.min.z); z1 = Math.max(z1, b.max.z);
      g.dispose();
    });
  }
  const l = { items, x0: x0 - 0.02, x1: x1 + 0.02, z0: z0 - 0.02, z1: z1 + 0.02 };
  LAYOUTS.set(items, l);
  return l;
}
/** The pieces of a set with nothing fixed to a wall: it can stand in the middle of a room. */
const FREE = new Map<Item[], Item[]>();
const freeOf = (items: Item[]): Item[] => { let f = FREE.get(items); if (!f) { f = items.some(it => it.hung) ? items.filter(it => !it.hung) : items; FREE.set(items, f); } return f; };

/**
 * A spot for a free-standing block: no free wall run was long enough, so the block stands in the room with its back to a wall and a
 * walkway behind it (at least 0.09, a person's width and a bit; 1 unit is 20 ft), as near that wall as it can be. Returns where the
 * block's origin goes and the turn that puts its back to the chosen wall.
 */
function findFreeSpot(c: FurnishCtx, v: { x0: number; x1: number; z0: number; z1: number }, taken: readonly Collider[], zones: readonly Collider[], parts: ReadonlyArray<[number, number, number, number]>, start: number): { ox: number; oz: number; th: number } | null {
  const order: Wall[] = ['back', 'left', 'right', 'front'];
  const holes = floorOpenings(c);
  const STEP = 0.05, SIDE = 0.05;
  for (let g = 0.09; g <= 1.3; g += 0.05) {
    for (let wi = 0; wi < 4; wi++) {
      const wall = order[(start + wi) % 4], th = WALL_TURN[wall];
      // the block's box turned, relative to its origin
      const cs = ([[v.x0, v.z0], [v.x1, v.z0], [v.x0, v.z1], [v.x1, v.z1]] as const).map(([x, z]) => rot2(x, z, th));
      const dx0 = Math.min(...cs.map(p => p[0])), dx1 = Math.max(...cs.map(p => p[0])), dz0 = Math.min(...cs.map(p => p[1])), dz1 = Math.max(...cs.map(p => p[1]));
      const alongX = wall === 'back' || wall === 'front';
      const fixed = alongX ? (wall === 'back' ? c.back + g - dz0 : c.front - g - dz1) : (wall === 'left' ? c.left + g - dx0 : c.right - g - dx1);
      const lo = alongX ? c.left + SIDE - dx0 : c.back + SIDE - dz0, hi = alongX ? c.right - SIDE - dx1 : c.front - SIDE - dz1;
      for (let a = lo; a <= hi + 1e-6; a += STEP) {
        const ox = alongX ? a : fixed, oz = alongX ? fixed : a;
        const r: Collider = { x0: ox + dx0, x1: ox + dx1, z0: oz + dz0, z1: oz + dz1 };
        if (r.x0 < c.left + 0.02 || r.x1 > c.right - 0.02 || r.z0 < c.back + 0.02 || r.z1 > c.front - 0.02) continue;
        if (!clearOf(r, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 0.04, taken, zones, holes, parts, 0.08)) continue;
        return { ox, oz, th };
      }
    }
  }
  return null;
}

export interface Placement { set: FurnishSet; wall: Wall; along: number; /** Stands in the room (the second pass), not against a free wall run: `compact` is the smaller variant. */ free?: boolean; compact?: boolean; /** Built into the plan (a small home): the shallow wall-hugging variant. */ builtIn?: boolean }

/**
 * Put the sets in. Returns where each landed (the tests read it). `start` rotates the walls tried so the sets spread round the room.
 * First pass: each set whole, against a free stretch of wall. A set that found none then gets a second pass: whole but free-standing in
 * the room with a walkway behind it; then its compact variant against a wall; then the compact variant free-standing. A set with no room
 * even so is left out.
 */
export function dressSets(c: FurnishCtx, sets: readonly FurnishSet[], partLines: ReadonlyArray<[number, number, number, number]> = []): Placement[] {
  const taken: Collider[] = [...c.parts.furniture];
  const zones = doorZones(c);
  const tight = zones;
  const snug = doorZones(c, 0.2, 0.04);   // the built-in tier: the swing of the door and a step through it, no more
  const out: Placement[] = [];
  const rect = (l: { x0: number; x1: number; z0: number; z1: number }, ox: number, oz: number, th: number): Collider => {
    const cs = ([[l.x0, l.z0], [l.x1, l.z0], [l.x0, l.z1], [l.x1, l.z1]] as const).map(([x, z]) => rot2(x, z, th));
    return { x0: ox + Math.min(...cs.map(q => q[0])), x1: ox + Math.max(...cs.map(q => q[0])), z0: oz + Math.min(...cs.map(q => q[1])), z1: oz + Math.max(...cs.map(q => q[1])) };
  };
  const putItems = (items: readonly Item[], ox: number, oz: number, th: number): void => {
    for (const it of items) {
      const [wx, wz] = rot2(it.x * M, it.z * M, th);
      c.I({ x: ox + wx, z: oz + wz, rot: th + (it.rot ?? 0) }, it.fn, it.solid ?? true);
    }
  };
  /** Against a free wall run: `w` × `d` is the block (world units), centered on its anchor. */
  const onWall = (set: FurnishSet, items: readonly Item[], w: number, d: number, k: number, compact: boolean, builtIn = false): boolean => {
    const spot = builtIn ? findSpot(c, w, d, taken, snug, partLines, k % 4, 0.08, 0.015) : compact ? findSpot(c, w, d, taken, tight, partLines, k % 4, 0.14) : findSpot(c, w, d, taken, zones, partLines, k % 4);
    if (!spot) return false;
    const th = WALL_TURN[spot.wall];
    const alongX = spot.wall === 'back' || spot.wall === 'front';
    const ax = alongX ? spot.along : spot.wall === 'left' ? c.left : c.right;
    const az = alongX ? (spot.wall === 'back' ? c.back : c.front) : spot.along;
    // the block's rectangle, remembered so the next set keeps off it
    const [ex, ez] = alongX ? [w, d] : [d, w];
    const cx = alongX ? ax : spot.wall === 'left' ? c.left + d / 2 : c.right - d / 2, cz = alongX ? (spot.wall === 'back' ? c.back + d / 2 : c.front - d / 2) : az;
    taken.push({ x0: cx - ex / 2, x1: cx + ex / 2, z0: cz - ez / 2, z1: cz + ez / 2 });
    const n0 = AUDIT.furniture.length;
    putItems(items, ax, az, th);
    if (builtIn && AUDIT.on) for (const e of AUDIT.furniture.slice(n0)) e.builtIn = true;
    out.push({ set, wall: spot.wall, along: spot.along, ...(compact ? { compact } : {}), ...(builtIn ? { builtIn } : {}) });
    return true;
  };
  /** In the room with its back to a wall and a walkway behind it. */
  const inRoom = (set: FurnishSet, items: Item[], k: number, compact: boolean): boolean => {
    const l = layoutOf(items);
    const spot = findFreeSpot(c, l, taken, tight, partLines, k % 4);
    if (!spot) return false;
    taken.push(rect(l, spot.ox, spot.oz, spot.th));
    putItems(items, spot.ox, spot.oz, spot.th);
    out.push({ set, wall: WALL_OF_TURN(spot.th), along: 0, free: true, ...(compact ? { compact } : {}) });
    return true;
  };
  let k = 0;
  const missed: FurnishSet[] = [];
  for (const set of ALL_SETS.filter(f => sets.includes(f))) {
    const def = SET_DEF[set], w = def.wM * M + 0.04, d = def.dM * M + 0.03;   // (a little over the block: a turned armchair or a rug's edge)
    if (!onWall(set, ITEMS[set], w, d, k++, false)) missed.push(set);
  }
  for (const set of missed) {
    if (inRoom(set, freeOf(ITEMS[set]), k++, false)) continue;
    const ci = COMPACT_ITEMS[set], l = ci ? layoutOf(ci) : null;
    if (ci && l && onWall(set, ci, 2 * Math.max(Math.abs(l.x0), Math.abs(l.x1)) + 0.02, l.z1 + 0.01, k++, true)) continue;
    if (ci && inRoom(set, freeOf(ci), k++, true)) continue;
    const bi = BUILTIN_ITEMS[set];
    if (!bi) continue;
    const lb = layoutOf(bi);
    onWall(set, bi, 2 * Math.max(Math.abs(lb.x0), Math.abs(lb.x1)) + 0.02, lb.z1 + 0.01, k++, false, true);
  }
  return out;
}
