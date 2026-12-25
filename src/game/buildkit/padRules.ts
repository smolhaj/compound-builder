/**
 * Pad-aware placement (docs/DECISIONS.md, "Pad-aware placement"): a building on a slope is built on a flat pad, with a flat apron on the sides that
 * carry a retaining wall (sim/retainPlan.ts). Two buildings a few metres apart on a hillside therefore want pads that overlap at different levels:
 * one pad would bury or float the other's wall. This module finds that before the stakes go in, and suggests the nearest spot where the pads clear
 * each other or share a level. Pure: it plans each pad from the natural ground, as the world does when it grades them.
 */
import { KIT, footprint, type KitPieceDef, type Placed } from './kit';
import { isUnderground } from './underground';
import { RW_ACCESS_MARGIN, edgeDrop } from './sitePad';
import { RW, WALLLESS, planPad, wallAt, type Natural, type PadPlan, type Rect } from '../../sim/retainPlan';
import { lengthText } from '../../sim/units';

/** Pads that stand at levels this far apart (u, 45 cm) cannot share ground. */
export const LEVEL_APART = RW.MIN_H;

export interface PadClash {
  /** The building whose pad is in the way (absent when the pad would run onto the road's bank, the drive or the camp: `road`). */
  other: Placed;
  /** The graded pad (with the apron a neighbor can widen it by) would stand on the road's cut or fill, the drive or the camp. */
  road?: boolean;
  /** Level of the other pad minus ours (u; positive: it stands higher). */
  dy: number;
  /** The overlap (u^2). */
  overlap: number;
  /** The pad would flatten the retaining wall of the other (its slab stands inside our pad), whatever the two levels are. */
  wall?: boolean;
}

const overlapArea = (a: Rect, b: Rect): number => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));

/** Kinds that take no graded pad of their own (below ground, or laid with the wall or the drive). */
/** An earthen dome is an ordinary building on its own pad (no wall, the gentle skirt): its pad is judged like a cabin's (a glass or geodesic shell covers ground and grades its own embankment: sitePad). */
const EARTHEN_DOME = /^dome_earthen/;
const noPad = (d: KitPieceDef): boolean => isUnderground(d) || (WALLLESS.test(d.id) && !EARTHEN_DOME.test(d.id));

/** The pad (rectangle with its apron, and its level) a piece would get on the natural ground `h`. */
export function padOf(def: KitPieceDef, x: number, z: number, rot: number, h: Natural, lot = true, near: readonly Rect[] = [], blocked?: (x: number, z: number) => boolean): { rect: Rect; y: number; plan: PadPlan } | null {
  if (noPad(def)) return null;
  const fp = footprint(def, x, z, rot);
  // (off a lot no wall is drawn: the pad is the footprint with its edge, eased out over the gentle 0.9 u skirt: sitePad)
  if (!lot || WALLLESS.test(def.id)) { const e = RW.EDGE, rect = { x0: fp.x0 - e, z0: fp.z0 - e, x1: fp.x1 + e, z1: fp.z1 + e }; return { rect, y: planPad(fp, h).y, plan: { rect, y: planPad(fp, h).y, skirt: 0.9, runs: [], stairs: [], maxH: 0, lenU: 0, faceM2: 0, tall: false, barrier: false, bbox: rect } }; }
  const plan = planPad(fp, h, near);
  // a drive, the road or the camp within RW_ACCESS_MARGIN of the walled pad leaves it the gentle skirt and no wall (sitePad); `blocked` is the nearest the pure query knows of that
  if (plan.runs.length && blocked && padOnBlocked(plan.rect, blocked, RW_ACCESS_MARGIN - 0.1)) return padOf(def, x, z, rot, h, false);
  return { rect: plan.rect, y: plan.y, plan };
}

/** Does the slab of this plan's retaining wall stand anywhere inside the rect? A pad graded over it would leave the wall (drawn from the old ground) buried or hovering. */
function wallInside(plan: PadPlan, r: Rect): boolean {
  if (!plan.runs.length) return false;
  const nx = Math.max(2, Math.min(24, Math.ceil((r.x1 - r.x0) / 0.1))), nz = Math.max(2, Math.min(24, Math.ceil((r.z1 - r.z0) / 0.1)));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (wallAt(plan, r.x0 + (r.x1 - r.x0) * i / nx, r.z0 + (r.z1 - r.z0) * j / nz, 0.08) >= RW.MIN_H) return true;
  return false;
}

/** A skirt may leave a neighbor's floor this far off its level (u): under the wall height, so the world's own blend of several pads (not modeled here) stays inside the audit's tolerance. */
const SKIRT_TOL = LEVEL_APART * 0.55;
const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** The ground a graded pad leaves at (x, z): its level inside the rect, then eased to the natural ground over its skirt (the world's own blend, ParcelTerrain pads). */
function blended(rect: Rect, y: number, skirt: number, h: Natural, x: number, z: number): number {
  // (the terrain's foot line wobbles and only ever widens, by up to 28 percent: the widest reading is the safe one)
  const dx = Math.max(rect.x0 - x, 0, x - rect.x1), dz = Math.max(rect.z0 - z, 0, z - rect.z1), d = Math.hypot(dx, dz) / 1.28;
  if (d <= 0) return y;
  if (d >= skirt) return h(x, z);
  return y + (h(x, z) - y) * smooth(d / skirt);
}
/**
 * One pad's skirt reaching the other's body: the ground the first pad leaves under the second's rect, at the second's own level, differs by a wall's height
 * somewhere in it. The two rects may not touch (a gentle skirt runs 0.9 u past its pad, about 18 ft), yet the neighbor's floor is then buried in, or hangs over,
 * the first one's bank: found by the placement sweep (`game/audit/placementSweepCases.ts`) on dense hamlets, 18 in to 3 ft of ground over or under a floor.
 */
function skirtReaches(from: { rect: Rect; y: number; plan: PadPlan }, onto: { rect: Rect; y: number }, h: Natural): boolean {
  const r = onto.rect, sk = from.plan.skirt;
  const reach = sk * 1.28;
  if (r.x1 < from.rect.x0 - reach || r.x0 > from.rect.x1 + reach || r.z1 < from.rect.z0 - reach || r.z0 > from.rect.z1 + reach) return false;
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const x = r.x0 + (r.x1 - r.x0) * i / 4, z = r.z0 + (r.z1 - r.z0) * j / 4;
    if (Math.abs(blended(from.rect, from.y, sk, h, x, z) - onto.y) >= SKIRT_TOL) return true;
  }
  return false;
}

/** Does any sample of a graded pad (and the 0.7 u its neighbors' widening can add) stand on ground the site keeps clear (the road bed and its banks, the drive, the camp)? */
export function padOnBlocked(r0: Rect, blocked: (x: number, z: number) => boolean, m = 0.7): boolean {
  const r = { x0: r0.x0 - m, z0: r0.z0 - m, x1: r0.x1 + m, z1: r0.z1 + m };
  const nx = Math.min(24, Math.ceil((r.x1 - r.x0) / 0.25)), nz = Math.min(24, Math.ceil((r.z1 - r.z0) / 0.25));
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) if (blocked(r.x0 + (r.x1 - r.x0) * i / nx, r.z0 + (r.z1 - r.z0) * j / nz)) return true;
  return false;
}

/** The gentle pad a wall-less surface piece (a tower, the gate garage, the motor court, a yard) is graded on: its footprint and a 0.05 u edge at the level of the mean ground, eased out over a 0.9 u skirt (sitePad). */
function gentlePadOf(def: KitPieceDef, x: number, z: number, rot: number, h: Natural, yAt?: number, skirt = 0.9): { rect: Rect; y: number; plan: PadPlan } | null {
  if (isUnderground(def)) return null;
  const fp = footprint(def, x, z, rot), e = 0.05, rect = { x0: fp.x0 - e, z0: fp.z0 - e, x1: fp.x1 + e, z1: fp.z1 + e }, y = yAt ?? planPad(fp, h).y;
  return { rect, y, plan: { rect, y, skirt, runs: [], stairs: [], maxH: 0, lenU: 0, faceM2: 0, tall: false, barrier: false, bbox: rect } };
}

/** Pads of wall-less pieces stand at different levels where they meet: the same test the sweep's scene audit applies (0.04 u apart on overlapping pads). */
const GENTLE_APART = 0.04;
const LANE_KIND = /^(gate_garage|motor_court)$/;

/**
 * Does the gentle pad of a wall-less piece (tower, gate garage, motor court) clash with the pads of the pieces standing (their own pad, wall-less or walled)? `padClash` skips these
 * kinds on both sides, so a tower graded beside a forge buried its floor and a court beside a garage cut a step into it (fortress sweep, place108). Used by the fortress planner.
 */
export function gentlePadClash(def: KitPieceDef, x: number, z: number, rot: number, h: Natural, placed: readonly Placed[], lot = true, yAt?: number): Placed | null {
  const mine = gentlePadOf(def, x, z, rot, h, yAt, 0.9);
  if (!mine) return null;
  const before: Rect[] = [];
  for (const p of placed) {
    const od = KIT[p.kind];
    if (!od) continue;
    const near = before.slice();
    if (!isUnderground(od)) before.push(footprint(od, p.x, p.z, p.rot));
    // (the gate garage and the motor court share one floor: sitePad)
    if (yAt !== undefined && LANE_KIND.test(p.kind)) continue;
    const theirs = noPad(od) ? gentlePadOf(od, p.x, p.z, p.rot, h) : padOf(od, p.x, p.z, p.rot, h, lot, near);
    if (!theirs) continue;
    const dy = theirs.y - mine.y;
    if (overlapArea(mine.rect, theirs.rect) > 1e-4 && Math.abs(dy) >= GENTLE_APART) return p;
    // (a lane pad is graded after every other pad and the road's bench: inside its rect the ground is its level whatever a neighbor's skirt does, so only its own skirt can reach a neighbor)
    if ((yAt === undefined && skirtReaches(theirs, mine, h)) || skirtReaches(mine, theirs, h)) return p;
  }
  return null;
}

const PAD_MEMO = new WeakMap<Natural, Map<string, ReturnType<typeof padOf>>>();
/** A small number for each list of footprints met so far (a list is the one before it plus a rect), so a pad's key can name the whole list without spelling it out. Starts again when it grows past a session's worth. */
let NEAR_IDS = new Map<string, number>(), nearNext = 1;
const nearId = (prev: number, r: Rect): number => {
  const k = `${prev}|${r.x0},${r.z0},${r.x1},${r.z1}`;
  let id = NEAR_IDS.get(k);
  if (id === undefined) { if (NEAR_IDS.size > 20_000) NEAR_IDS = new Map(); id = nearNext++; NEAR_IDS.set(k, id); }   // (numbers are never used twice, so an old key cannot come to mean another list)
  return id;
};

/** The graded pad of a piece we are about to stake against the pads of those already standing, or null when they leave each other alone. */
export function padClash(def: KitPieceDef, x: number, z: number, rot: number, h: Natural, placed: readonly Placed[], blocked?: (x: number, z: number) => boolean, lot = true): PadClash | null {
  const mine = padOf(def, x, z, rot, h, lot, [], blocked);
  if (!mine) return null;
  // (the walled pad's apron reaches past the footprint the plain rules test: it must not run onto the road's cut or fill, nor the drive or the camp)
  // (the road's bank is cut or filled from the ground it finds: a pad raised or cut at its edge hands the bank a different ground, and the bank then reaches about two units further per unit of
  // that difference into the pad's edge; found by the sweep, a field's low corner 23 in off its floor, new_england#9.1)
  if (blocked && padOnBlocked(mine.rect, blocked, 0.1 + Math.min(1.5, 2.5 * edgeDrop(mine.rect, mine.y, h)))) return { other: { id: '', kind: def.id, x, z, rot }, dy: 0, overlap: 0, road: true };
  let worst: PadClash | null = null;
  // (the world plans each pad's wall with the buildings standing before it in view, so the apron stops short of them: the same list order here)
  const before: Rect[] = [];
  let beforeId = 0;
  for (const p of placed) {
    const od = KIT[p.kind];
    if (!od) continue;
    const near = before.slice(), standing = beforeId;
    if (!isUnderground(od)) { const r = footprint(od, p.x, p.z, p.rot); before.push(r); beforeId = nearId(beforeId, r); }
    // (a placed piece's pad is asked again for every candidate spot: remembered per ground function, piece and the footprints standing before it, which its apron stops short of; the ground and the site's keep-clear never change under one function)
    let memo = PAD_MEMO.get(h); if (!memo) { memo = new Map(); PAD_MEMO.set(h, memo); }
    const key = `${p.id}|${p.kind}|${p.x}|${p.z}|${p.rot}|${lot ? 1 : 0}|${standing}`;
    let theirs = memo.get(key);
    if (theirs === undefined) { theirs = padOf(od, p.x, p.z, p.rot, h, lot, near, blocked); memo.set(key, theirs); }
    if (!theirs) continue;
    const dy = theirs.y - mine.y, area = overlapArea(mine.rect, theirs.rect);
    if (area > 1e-4 && Math.abs(dy) >= LEVEL_APART && (!worst || area > worst.overlap)) worst = { other: p, dy, overlap: area };
    // a neighbour's retaining wall stands where our pad would be graded flat (even at the same level): the wall would be buried in our floor or stand on nothing
    else if (!worst && wallInside(theirs.plan, mine.rect)) worst = { other: p, dy, overlap: 0, wall: true };
    else if (!worst && (skirtReaches(theirs, mine, h) || skirtReaches(mine, theirs, h))) worst = { other: p, dy, overlap: 0 };
  }
  return worst;
}

/** The sentence the placement tool shows. `snapM` is how far the suggested spot is (null: none found nearby). */
export function clashText(c: PadClash, snapM: number | null): string {
  if (c.road) return `Its graded pad would run onto the road's bank, the drive or the camp.${snapM === null ? ' Move it clear.' : ` Press S to snap to the nearest clear spot (${lengthText(snapM)} away).`}`;
  const name = (KIT[c.other.kind]?.name ?? c.other.kind).toLowerCase();
  if (c.wall) return `Its graded pad would run over the retaining wall of the ${name}.${snapM === null ? ' Move it clear of the wall.' : ` Press S to snap to the nearest clear spot (${lengthText(snapM)} away).`}`;
  const m = Math.round(Math.abs(c.dy) * RW.M * 10) / 10;
  return `Its graded pad would cut into the pad of the ${name}, which stands ${lengthText(m)} ${c.dy > 0 ? 'higher' : 'lower'}.${snapM === null ? ' Move it clear, up or down the slope.' : ` Press S to snap to the nearest clear spot (${lengthText(snapM)} away).`}`;
}

/**
 * The nearest spot to (x, z), on the build grid, where the pad clears every other pad (or stands at its level) and nothing else is wrong with the
 * spot (`otherwise` returns a problem or null). Searched in growing rings out to `maxR` units.
 */
export function padSnap(def: KitPieceDef, x: number, z: number, rot: number, h: Natural, placed: readonly Placed[], snap: (x: number, z: number) => [number, number], otherwise: (x: number, z: number) => boolean, maxR = 5, blocked?: (x: number, z: number) => boolean, lot = true): [number, number] | null {
  for (let r = 0.5; r <= maxR; r += 0.5) {
    const n = Math.max(8, Math.ceil(2 * Math.PI * r / 0.5));
    let best: [number, number] | null = null, bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const [sx, sz] = snap(x + Math.cos(a) * r, z + Math.sin(a) * r);
      const d = Math.hypot(sx - x, sz - z);
      if (d >= bestD || !otherwise(sx, sz)) continue;
      if (!padClash(def, sx, sz, rot, h, placed, blocked, lot)) { best = [sx, sz]; bestD = d; }
    }
    if (best) return best;
  }
  return null;
}
