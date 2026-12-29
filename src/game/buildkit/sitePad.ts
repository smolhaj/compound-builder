/**
 * The graded pad (and retaining wall) a placed structure gets: the decision HomesteadWorld.addStructure makes, pulled out so the headless scene audit
 * (src/sim/sceneAudit.ts) grades a compound the way the world does and not by a copy that can drift. Pure: it reads the natural ground and the pads
 * already graded, and returns the pad rectangle, its level and skirt, the wall plan (or null) and the stair/ramp it climbs (or null).
 */
import { CELL, climbOf, footprint, type KitPieceDef, type Placed } from './kit';
import { isEntry, isUnderground } from './underground';
import { RW, WALLLESS, planPad, wallStretches, type Natural, type PadPlan, type Rect } from '../../sim/retainPlan';
import { YARD_SITE, yardPadHalf } from './yardSite';
import { bankedGround, type Pad } from '../parcel/parcelTerrain';
import { isGradedTier } from '../../sim/dome/grading';
import { TIER, cellsOfKind, shellFt, tierOfKind } from '../../sim/dome/tiers';
import { yardGeometry } from '../../sim/dome/plantYard';

/** A drive or the county road within this margin (u) of a walled pad leaves it with the old gentle skirt: no retaining wall may stand across a way in. */
export const RW_ACCESS_MARGIN = 0.5;

/** The gentle skirt a pad gets where no retaining wall stands (u), and the widest a big cut or fill may open it to. */
export const GENTLE_SKIRT = 0.9;
export const GENTLE_SKIRT_MAX = 3.6;
/** Margin (u) the level pad of a glass or arcology dome keeps around its plant yard's wall ring: the yard stands on the flat, the bank starts beyond it. */
export const YARD_PAD_MARGIN = 0.8;
/** How many units of skirt a unit of drop gets: the bank's steepest part (a smoothstep, 1.5 times the mean grade) then stays near 1 : 4, a grade the ground shader reads as meadow and not as rock. */
export const SKIRT_PER_DROP = 6;
/** The embankment of a wall-less glass or arcology dome pad: 3 u of run per unit of rise (17 degrees), never steeper: the ground shader paints a steeper face as rock (the old bank was up to 1 : 1, 42 degrees). */
export const EMBANK_SLOPE = 0.3, EMBANK_SKIRT_MAX = 20;
/** A graded dome's wall-less pad: the old smoothstep skirt while the drop keeps it under its cap (a bank of about 1 : 4), an embankment held to `EMBANK_SLOPE` where the drop needs more than the cap (the smoothstep bank of a capped skirt reached 1 : 1). */
export function embank(pad: Pad, ground: Natural): Pad {
  const sk = skirtFor(pad, pad.y, ground);
  return sk < GENTLE_SKIRT_MAX - 1e-9 ? { ...pad, skirt: sk } : { ...pad, skirt: embankSkirt(pad, pad.y, ground), slope: EMBANK_SLOPE };
}
/** The skirt of an embankment pad: it runs until the ramp meets the natural ground, found from the drop at its outer edge (three passes settle it). */
export function embankSkirt(r: Rect, level: number, ground: Natural): number {
  // the smallest distance at which the cone (grade EMBANK_SLOPE from the pad's edge) has reached the natural ground all round, kept for a further 2 u so a hill that keeps falling is met before the skirt ends
  const ring = (s: number): number => {
    let m = 0;
    for (let i = 0; i <= 32; i++) {
      const x = r.x0 - s + (r.x1 - r.x0 + 2 * s) * i / 32, z = r.z0 - s + (r.z1 - r.z0 + 2 * s) * i / 32;
      m = Math.max(m, Math.abs(ground(x, r.z0 - s) - level), Math.abs(ground(x, r.z1 + s) - level), Math.abs(ground(r.x0 - s, z) - level), Math.abs(ground(r.x1 + s, z) - level));
    }
    return m;
  };
  const meets = (s: number): boolean => ring(s) <= EMBANK_SLOPE * s;
  for (let s = GENTLE_SKIRT; s <= EMBANK_SKIRT_MAX; s += 0.25) if (meets(s) && meets(s + 1) && meets(s + 2)) return Math.min(EMBANK_SKIRT_MAX, s * 1.2 + 1.5);
  return EMBANK_SKIRT_MAX;
}

/**
 * The skirt of a pad that has no wall: the old 0.9 u, wider when the ground around the pad differs from its level by more than that can carry.
 * A dome on a slope (a drive ran to it, so no wall may stand) was cut 0.5 u (10 ft) into a 0.9 u bank: a 35 degree face that the terrain shader painted as dark rock,
 * a square outline around the pad. `drop` is the largest |ground - pad level| around the pad's edge.
 */
export function gentleSkirt(drop: number): number {
  return Math.min(GENTLE_SKIRT_MAX, Math.max(GENTLE_SKIRT, drop * SKIRT_PER_DROP));
}

/** The skirt a pad needs on this ground: the bank ends where the skirt does, so the drop is read at its outer edge (a hill keeps falling beyond the pad); three passes settle it. */
export function skirtFor(r: Rect, level: number, ground: Natural): number {
  let s = GENTLE_SKIRT;
  for (let i = 0; i < 3; i++) s = gentleSkirt(edgeDrop({ x0: r.x0 - s, z0: r.z0 - s, x1: r.x1 + s, z1: r.z1 + s }, level, ground));
  return s;
}

/** The largest |ground - level| along the edge of a rect (nine points a side), from `ground`. */
export function edgeDrop(r: Rect, level: number, ground: Natural): number {
  let m = 0;
  for (let i = 0; i <= 8; i++) {
    const x = r.x0 + (r.x1 - r.x0) * i / 8, z = r.z0 + (r.z1 - r.z0) * i / 8;
    m = Math.max(m, Math.abs(ground(x, r.z0) - level), Math.abs(ground(x, r.z1) - level), Math.abs(ground(r.x0, z) - level), Math.abs(ground(r.x1, z) - level));
  }
  return m;
}

export interface SitePadCtx {
  /** Natural ground (no pads, no road bed). */
  natural: Natural;
  /** The ground as it stands now (earlier pads and the road bed in it). */
  seen: Natural;
  /** Mean natural height over a rect (ParcelTerrain.padHeight). */
  padHeight(x0: number, z0: number, x1: number, z1: number): number;
  /** The lot archetype ground (only a lot gets retaining walls). */
  isLot: boolean;
  /** The county road or the driveway within `m` of the rect. */
  touchesAccess(r: Rect, m: number): boolean;
  /** Where the water level is for a pier (lake, else creek at x). */
  waterLevel(x: number, z: number): number;
  /** The rects of the surface buildings already standing (their wall's rect, else their footprint with its porch). */
  near: readonly Rect[];
  /** The middle of the gate garage already graded on this place, if any: the motor court takes its level, so the two abut on one floor. */
  garage?: { x: number; z: number } | null;
}

export interface SitePad {
  pad: Pad | null;
  wall: PadPlan | null;
  /** The level the building stands on (pad level, pier on the water, stair's low end). */
  y: number;
  climb: ReturnType<typeof climbOf> | null;
}

/**
 * The earth banked against a walled dome pad's fill side (u): the wall stands this far out of the ground (8 ft), the bank falls away from its foot at this grade (grass, not rock)
 * and runs at most this far. A 60 u wall on a hillside otherwise stood 1.4 u (28 ft) high at one corner and was buried in a ragged ramp everywhere else (dome159).
 */
export const DOME_BANK = { drop: 0.4, slope: 0.45, reach: 8, n: 16 } as const;

/** How far a dome's bank may run at `4 * n` places round its pad (`Pad.bank.reach`): short of a road and of what stands near, each of which keeps its own ground. */
export function bankReach(r: Rect, near: readonly Rect[], touchesAccess: (r: Rect, m: number) => boolean): number[] {
  const { n, reach: far } = DOME_BANK, w = r.x1 - r.x0, d = r.z1 - r.z0, C: ReadonlyArray<readonly [number, number]> = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const at = (k: number): { x: number; z: number; dirs: Array<readonly [number, number]> } => {
    const s = Math.floor(k / n), t = (k % n) / n, N: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const [x, z] = s === 0 ? [r.x0 + w * t, r.z0] : s === 1 ? [r.x1, r.z0 + d * t] : s === 2 ? [r.x1 - w * t, r.z1] : [r.x0, r.z1 - d * t];
    return { x, z, dirs: t === 0 ? [N[(s + 3) % 4], [C[s][0] * 0.71, C[s][1] * 0.71], N[s]] : [N[s]] };
  };
  const clear = (x: number, z: number): boolean => !touchesAccess({ x0: x, z0: z, x1: x, z1: z }, 0.6)
    && !near.some(o => x > o.x0 - 0.5 && x < o.x1 + 0.5 && z > o.z0 - 0.5 && z < o.z1 + 0.5);
  const raw = Array.from({ length: 4 * n }, (_, k) => {
    const p = at(k);
    return Math.min(...p.dirs.map(([ux, uz]) => { let m = 0; while (m < far && clear(p.x + ux * (m + 0.3), p.z + uz * (m + 0.3))) m += 0.3; return Math.min(m, far); }));
  });
  const L = raw.length, low = raw.map((v, i) => Math.min(v, raw[(i + 1) % L], raw[(i + L - 1) % L]));
  return low.map((v, i) => Math.min(v, (low[(i + L - 1) % L] + 2 * v + low[(i + 1) % L]) / 4));
}

/** Pieces that stand across the drive by design. */
const ON_DRIVE = /^(gate_garage|motor_court)$/;
/** How far (u) the levelled lane eases into the road's bench past a garage or court: long enough that the road is no steeper than a ramp. */
const LANE_SKIRT = 1.6;

/** Wheeled rigs: drawn with no retaining wall (see sitePad). */
const RIG_PAD = /^(rv_camper|travel_trailer)$/;

export function sitePad(def: KitPieceDef, p: Placed, ctx: SitePadCtx): SitePad {
  const r = footprint(def, p.x, p.z, p.rot);
  const below = isUnderground(def);
  let y = ctx.padHeight(r.x0, r.z0, r.x1, r.z1);
  // a pier stands on the water, not on a pad (the lake bed or the bank would be graded up to it)
  if (def.waterside) y = ctx.waterLevel(p.x, p.z) + 0.02;
  // the gate garage and the motor court stand across the drive, and the road's bench is cut after the pads: the floor takes the level of the lane under its middle, so the lane and the floor are one surface (fortress sweep place108: the garage hovered up to 12 ft over its own lane)
  if (ON_DRIVE.test(p.kind) && ctx.seen) { const a = p.kind === 'motor_court' && ctx.garage ? ctx.garage : p; y = ctx.seen(a.x, a.z); }
  // a house on piles: the floor clears the highest ground under it (the piles run down to the low side); no pad is graded, no wall is built
  if (def.stilts) { let hi = -Infinity; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) hi = Math.max(hi, ctx.natural(r.x0 + (r.x1 - r.x0) * i / 4, r.z0 + (r.z1 - r.z0) * j / 4)); y = hi + 0.03; }
  // bunker rooms take no pad (the yard above stays as it is); an entrance's hatch or headhouse gets a small one
  let pad: Pad | null = (!below || (isEntry(def) && p.kind !== 'bunker_floorhatch')) && !def.waterside && !def.stilts && (def.level !== 'cover' || isGradedTier(tierOfKind(p.kind))) ? { x0: r.x0 - 0.05, z0: r.z0 - 0.05, x1: r.x1 + 0.05, z1: r.z1 + 0.05, y, skirt: below ? 0.4 : p.kind === 'vehicle_yard' ? YARD_SITE.skirt : 0.9 } : null;
  if (pad && ON_DRIVE.test(p.kind)) pad = { ...pad, lane: true, skirt: LANE_SKIRT };
  // a yard turned to a diagonal drive is graded on a pad between its own size and the box around it (game/buildkit/yardSite), so the road's bed is left alone
  if (pad && p.kind === 'vehicle_yard' && !Number.isInteger(p.rot)) { const hp = yardPadHalf(p.rot, def.cellsX * CELL / 2) + 0.05; pad = { ...pad, x0: p.x - hp, z0: p.z - hp, x1: p.x + hp, z1: p.z + hp }; }
  // a glass or arcology dome's plant yard stands partly outside the square footprint: the level pad takes in the yard's wall ring and tower slab (and a margin), so the yard's wall is seated on flat ground and the bank falls away beyond it, never under it
  if (pad && def.level === 'cover' && isGradedTier(tierOfKind(p.kind))) {
    const tier = tierOfKind(p.kind), yg = tier ? yardGeometry(tier, shellFt(tier, cellsOfKind(p.kind) ?? TIER[tier].cells) / 40, p.rot) : null;
    if (yg) for (const [cx, cz] of [...yg.corners, yg.towerSlot]) pad = { ...pad, x0: Math.min(pad.x0, p.x + cx - YARD_PAD_MARGIN), z0: Math.min(pad.z0, p.z + cz - YARD_PAD_MARGIN), x1: Math.max(pad.x1, p.x + cx + YARD_PAD_MARGIN), z1: Math.max(pad.z1, p.z + cz + YARD_PAD_MARGIN) };
  }
  // a pad cut into a slope is held by a dry-stack wall (sim/retainPlan): a flat apron around the building on the walled sides, the terrain eased only over the wall
  let wall: PadPlan | null = null;
  // (the big domes are walled like a building; the small ones and every other wall-less kind are not)
  // (a wheeled rig, the joiner's RV or travel trailer, is drawn on its gravel pad with the gentle skirt and no wall, stair or flagstone landing: they read as stray slabs around a 17 ft vehicle. Render only: sim/retaining.ts still plans and prices the wall, claude/hover63)
  if (!below && pad && ctx.isLot && !RIG_PAD.test(p.kind) && (isGradedTier(tierOfKind(p.kind)) || !WALLLESS.test(p.kind))) {
    // the ground as it is now (earlier pads and the road bed included), so a wall never floats over or sinks into what they graded
    wall = planPad(r, ctx.natural, ctx.near, ctx.seen);
    // a drive or the county road crossing the pad leaves it with the old gentle skirt: no wall may stand across a way in
    if (wall.runs.length && ctx.touchesAccess(wall.rect, RW_ACCESS_MARGIN)) wall = null;
    if (wall && wall.runs.length) pad = { x0: wall.rect.x0, z0: wall.rect.z0, x1: wall.rect.x1, z1: wall.rect.z1, y: wall.y, skirt: wall.skirt };
    else wall = null;
    if (wall && pad && isGradedTier(tierOfKind(p.kind))) {
      const banked: Pad = { ...pad, bank: { drop: DOME_BANK.drop, slope: DOME_BANK.slope, n: DOME_BANK.n, reach: bankReach(wall.rect, ctx.near, ctx.touchesAccess) } }, w = wall;
      pad = banked;
      // (the courses the bank covers are not laid)
      const runs = w.runs.map(q => { const [nx, nz] = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[q.side]; return { ...q, h: q.h.map((v, i) => (v < -RW.MIN_H ? Math.min(-RW.MIN_H, bankedGround(banked, q.pts[i][0] + nx * RW.SKIRT, q.pts[i][1] + nz * RW.SKIRT, w.y + v) - w.y) : v)) }; });
      wall = { ...w, runs, maxH: Math.max(0, ...runs.flatMap(q => wallStretches(q).flatMap(([a, b]) => q.h.slice(a, b + 1).map(Math.abs)))) };
    }
  }
  // a glass or arcology dome's plant yard stands partly outside the square footprint: with no retaining wall the level pad takes in the yard's wall ring and tower slab (and a margin), so the yard's wall is seated on flat ground and the bank falls away beyond it, never under it
  if (pad && !wall && def.level === 'cover' && isGradedTier(tierOfKind(p.kind))) {
    const tier = tierOfKind(p.kind), yg = tier ? yardGeometry(tier, shellFt(tier, cellsOfKind(p.kind) ?? TIER[tier].cells) / 40, p.rot) : null;
    if (yg) for (const [cx, cz] of [...yg.corners, yg.towerSlot]) pad = { ...pad, x0: Math.min(pad.x0, p.x + cx - YARD_PAD_MARGIN), z0: Math.min(pad.z0, p.z + cz - YARD_PAD_MARGIN), x1: Math.max(pad.x1, p.x + cx + YARD_PAD_MARGIN), z1: Math.max(pad.z1, p.z + cz + YARD_PAD_MARGIN) };
  }
  // a dome with no wall (a way in reaches it) is cut or filled as deep as the hill needs: the bank widens with the drop, so it never stands as a steep dark face
  if (pad && !wall && def.level === 'cover') pad = isGradedTier(tierOfKind(p.kind)) ? embank(pad, ctx.natural) : { ...pad, skirt: skirtFor(pad, pad.y, ctx.natural) };
  // a stair or a ramp takes no pad: it stands on the hill from its low end and rises with it (game/buildkit/terraceProps.ts)
  const climb = def.climbs ? climbOf(def, p.x, p.z, p.rot, ctx.natural) : null;
  if (climb) { pad = null; wall = null; y = climb.low; }
  return { pad, wall, y, climb };
}
