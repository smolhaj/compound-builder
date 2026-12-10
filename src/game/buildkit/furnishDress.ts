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
import { box } from './shell';
import { cot, examGear, gunRack } from './bunkerFurniture';
import type { FurnishCtx, WallOpening } from './shell';
import { ALL_SETS, SET_DEF, type FurnishSet } from '../../sim/furnishSetDefs';

type Wall = 'back' | 'left' | 'right' | 'front';
interface Item { x: number; z: number; rot?: number; solid?: boolean; fn: Parameters<FurnishCtx['I']>[1] }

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
    { x: 0, z: 0.03, solid: false, fn: a => Furniture.toolWall(a, 2.4, 1.05) },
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
    { x: -0.4, z: 0.14, solid: false, fn: a => Furniture.wallShelf(a, 1.4, 1.35, 2, 'jars') },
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
    { x: 0, z: 0.03, solid: false, fn: a => Furniture.toolWall(a, 2.9, 1.05) },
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
    { x: 0, z: 0.02, solid: false, fn: chalkboard },
    { x: 0.8, z: 0.45, fn: a => Furniture.table(a, 0.9, 0.5) },
    { x: -0.55, z: 1.15, fn: schoolDesk },
    { x: 0.55, z: 1.15, fn: schoolDesk },
  ],
};

const ITEMS: Record<FurnishSet, Item[]> = { ...BASE_ITEMS, ...KIT_ITEMS } as Record<FurnishSet, Item[]>;

const rot2 = (x: number, z: number, th: number): [number, number] => [x * Math.cos(th) + z * Math.sin(th), -x * Math.sin(th) + z * Math.cos(th)];
const WALL_TURN: Record<Wall, number> = { back: 0, left: Math.PI / 2, right: -Math.PI / 2, front: Math.PI };

const hit = (a: Collider, b: Collider): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const grow = (c: Collider, m: number): Collider => ({ x0: c.x0 - m, z0: c.z0 - m, x1: c.x1 + m, z1: c.z1 + m });

/** Distance from a point to a segment. */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0;
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

/** The clear zones in front of a shell's doors, arches and bays (the room's own frame). */
export function doorZones(c: Pick<FurnishCtx, 'spec' | 'left' | 'right' | 'front' | 'back'>): Collider[] {
  const { spec: s, left, right, front, back } = c, out: Collider[] = [];
  const D = 0.42, pad = 0.08;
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

export interface Placement { set: FurnishSet; wall: Wall; along: number }

/** Find a free stretch of wall for a block `w` × `d` (world units). */
function findSpot(c: FurnishCtx, w: number, d: number, taken: readonly Collider[], zones: readonly Collider[], parts: ReadonlyArray<[number, number, number, number]>, start: number): { wall: Wall; along: number } | null {
  const order: Wall[] = ['back', 'left', 'right', 'front'];
  const hatches = c.parts.opts.hatches ?? [];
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
      if (taken.some(t => hit(grow(t, 0.04), r)) || zones.some(z => hit(z, r)) || hatches.some(h => hit(grow(h, 0.08), r))) continue;
      if (parts.some(([ax, az, bx, bz]) => {
        // a partition within 0.3 of the block blocks it (its doorway is somewhere along it)
        const cs: Array<[number, number]> = [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1], [cx, cz]];
        if (cs.some(([px, pz]) => segDist(px, pz, ax, az, bx, bz) < 0.3)) return true;
        const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.05));
        for (let i = 0; i <= n; i++) { const px = ax + (bx - ax) * i / n, pz = az + (bz - az) * i / n; if (px > r.x0 - 0.3 && px < r.x1 + 0.3 && pz > r.z0 - 0.3 && pz < r.z1 + 0.3) return true; }
        return false;
      })) continue;
      return { wall, along: a };
    }
  }
  return null;
}

/**
 * Put the sets in. Returns where each landed (the tests read it). `start` rotates the walls tried so the sets spread round the room.
 */
export function dressSets(c: FurnishCtx, sets: readonly FurnishSet[], partLines: ReadonlyArray<[number, number, number, number]> = []): Placement[] {
  const taken: Collider[] = [...c.parts.furniture];
  const zones = doorZones(c);
  const out: Placement[] = [];
  let k = 0;
  for (const set of ALL_SETS.filter(f => sets.includes(f))) {
    const def = SET_DEF[set], w = def.wM * M + 0.04, d = def.dM * M + 0.03;   // (a little over the block: a turned armchair or a rug's edge)
    const spot = findSpot(c, w, d, taken, zones, partLines, k++ % 4);
    if (!spot) continue;
    const th = WALL_TURN[spot.wall];
    const alongX = spot.wall === 'back' || spot.wall === 'front';
    const ax = alongX ? spot.along : spot.wall === 'left' ? c.left : c.right;
    const az = alongX ? (spot.wall === 'back' ? c.back : c.front) : spot.along;
    // the block's rectangle, remembered so the next set keeps off it
    const [ex, ez] = alongX ? [w, d] : [d, w];
    const cx = alongX ? ax : spot.wall === 'left' ? c.left + d / 2 : c.right - d / 2, cz = alongX ? (spot.wall === 'back' ? c.back + d / 2 : c.front - d / 2) : az;
    taken.push({ x0: cx - ex / 2, x1: cx + ex / 2, z0: cz - ez / 2, z1: cz + ez / 2 });
    for (const it of ITEMS[set]) {
      const [wx, wz] = rot2(it.x * M, it.z * M, th);
      const p = { x: ax + wx, z: az + wz, rot: th + (it.rot ?? 0) };
      c.I(p, it.fn, it.solid ?? true);
    }
    out.push({ set, wall: spot.wall, along: spot.along });
  }
  return out;
}
