/**
 * "Fortify my ring" (docs/DECISIONS.md, "Fortress ring"): one plan for the
 * signature compound look. Like Wall my property (sim/propertyWall.ts) it
 * plans first (cost, hours, what it does) and lays out only on confirm:
 *
 *  - the whole property line in container wall, with a gap at the road gate
 *    for a gatehouse garage (sim/garage.ts), and creek bars where the creek
 *    crosses (propertyWall does the tracing);
 *  - a patrol walkway on top of every container wall run (sim/walkway.ts);
 *  - the gatehouse garage itself, across the gate gap;
 *  - up to five towers on the corners and mid-spans (sim/towers.ts; they
 *    upgrade in place like any tower);
 *  - an underground passage from the garage to the nearest house, when there
 *    is one (sim/compounds.ts).
 *
 * Whatever the line already has is kept: a stretch already held is skipped,
 * a wall that can take a deck gets one. Pure (tested).
 */
import { layRings, planRings, type RingGates, type RingPlan, type TowerFit } from './rings';
import { MATERIALS, type MaterialId, type Stock } from './materials';
import { BLUEPRINTS, isHome, totalBill, totalHours } from './blueprints';
import { log, orderCost } from './economy';
import { isFinished, planStructure } from './construction';
import { applyForPermit, countyWorks, needsPermit, permitFee } from './paperwork';
import { PERIMETER, planRun, runBill, runHours, wallLength, type ContainerLook, type PerimeterKind, type PerimeterRun, type Pt } from './perimeter';
import { COURT_CELLS_X, MOTOR_COURT, courtSpot } from './motorCourt';
import { GATE_GARAGE, GARAGE_CELLS_Z, GARAGE_W, garageRotFor } from './garage';
import { canHostWalkway, layWalkway, walkOn, walkwayBill } from './walkway';
import { TOWERS, stampHighGround, type TowerKind } from './towers';
import { ownedRects } from './enclosure';
import { buildingRects } from './obstacles';
import { planPropertyWall, regionFromRects, type GateSpot, type PropertyGeometry, type WallPlan } from './propertyWall';
import { cornersOf, outlineCuts, regionFromPolygon, ringPolygon, type Region, type RingShape } from './ringShape';
import { CELL } from '../game/buildkit/cell';
import { KIT, footprint, type Placed, type SiteQuery } from '../game/buildkit/kit';
import { DRIVE_W, distToLine } from '../game/region/access';
import { siteProblem } from '../game/buildkit/underground';
import { gentlePadClash, padClash } from '../game/buildkit/padRules';
import type { Rect } from './land';
import type { GameState } from './state';
import { lengthText } from './units';

/** How many towers a ring carries: up to five (the user's description: "five observation towers"). */
export const MAX_TOWERS = 5;
/** The first tiers a ring can start with (the rest are upgrades in place from the Defense tab). */
export const RING_TOWER_KINDS: readonly TowerKind[] = ['rise_lookout', 'watchtower_wood', 'watchtower_octagon', 'watchtower_concrete', 'watchtower_hex'];

/** The core compound's side: ≈ 144 m, about five acres (a 12 × 12 block of 12 m tiles). */
export const CORE_SIDE = 24;

/** Where the ring goes: a core compound around the family's buildings (the default), or the whole property line. */
export type FortressScope = 'core' | 'full';

export interface FortressOptions {
  /** Ground reserved for what a scene stakes next inside the rings (the mountain showcase's solar array): ring towers keep 3.2 u clear of these points. */
  keepClear?: readonly Pt[];
  scope: FortressScope;
  towers: number;
  towerKind: TowerKind;
  /** Plan an underground passage from the garage to the nearest house. */
  passage: boolean;
  /** The outline of the core ring (sim/ringShape.ts); the whole-property line follows the land, so a shape applies to the core only. */
  shape: RingShape;
  /** What the wall is made of (any solid wall that takes a patrol deck) and, for containers, how they are painted. */
  wall: PerimeterKind;
  look: ContainerLook;
  /** Rings in all, the outer ring included (sim/rings.ts): 1 is the plain ring; 2-4 add inner rings, each with its own wall, gate and towers. */
  rings: number;
  ringWall: PerimeterKind;
  ringGates: RingGates;
  /** A sally port in each inner ring (sim/rings.ts SALLY). */
  ringSally: boolean;
  /** A motor court in front of the gate garage (sim/motorCourt.ts). */
  motorCourt: boolean;
  /** A road gate (and its gate garage and court) on the road side. Off: a wall with no gate, for a compound whose way in is elsewhere (a rock tunnel). */
  gate: boolean;
}
/** The walls a ring can be built in (each takes a patrol walkway). */
export const RING_WALLS: readonly PerimeterKind[] = ['container_wall', 'container_stack', 'stone_wall', 'concrete_wall'];
export const DEFAULT_FORTRESS: FortressOptions = { scope: 'core', towers: MAX_TOWERS, towerKind: 'watchtower_wood', passage: true, shape: 'square', wall: 'container_wall', look: 'black', rings: 1, ringWall: 'stone_wall', ringGates: 'alternate', ringSally: false, motorCourt: false, gate: true };

export interface PlannedStructure { kind: string; x: number; z: number; rot: number }

export interface FortressPlan {
  options: FortressOptions;
  /** The land the ring encloses (the core square, or the owned rectangles). */
  rects: Rect[];
  /** The area the wall encloses, in whatever shape. */
  region: Region;
  /** The core compound is the whole home block already (a small lot): the two scopes are the same ring. */
  coreIsFull: boolean;
  wall: WallPlan;
  garage: PlannedStructure | null;
  /** The motor court outside the gate, or null. */
  court: PlannedStructure | null;
  towers: PlannedStructure[];
  /** The inner rings (sim/rings.ts), or null with one ring. */
  ringPlan: RingPlan | null;
  /** Underground passage points (garage to house), or null. */
  passage: Pt[] | null;
  /** Walkway length planned (world units) and how many wall runs get one. */
  walkwayLen: number;
  walkwayRuns: number;
  /** Why something was left out (no gate, no house yet, a site taken). */
  notes: string[];
  bill: Partial<Stock>;
  cost: number;
  own: Array<{ material: MaterialId; qty: number }>;
  permits: number;
  hours: number;
}

const GARAGE_D = GARAGE_CELLS_Z * CELL;

/** The area a ring of this shape encloses in the core compound (or in `rect`): the outline is cut flat at the gate. */
export function compoundRegion(s: GameState, geo: PropertyGeometry, shape: RingShape, gateW: number, rect: Rect = coreRect(s, geo)): Region {
  const avoid = buildingRects(s, { domes: true }).filter(b => b.x1 > rect.x0 - 1 && b.x0 < rect.x1 + 1 && b.z1 > rect.z0 - 1 && b.z0 < rect.z1 + 1);
  // a square wall stays the plain rectangle (the fast path) unless it would cut a building: then it is an outline that bends around it
  if (shape === 'square') {
    const poly = ringPolygon('square', rect, { gateW, seed: s.seed, avoid });
    return poly.length === 4 ? regionFromRects([rect]) : regionFromPolygon(poly);
  }
  return regionFromPolygon(ringPolygon(shape, rect, { drive: geo.drive, roadGate: geo.roadGate, gateW, seed: s.seed, ground: geo.ground, avoid }));
}

/**
 * The core compound: a square of `CORE_SIDE` centered on the family's buildings (the camp, else the middle of the staked buildings, else the middle of the
 * home block), slid to stay inside the home block. A small lot is all core.
 */
export function coreRect(s: GameState, geo: PropertyGeometry = {}): Rect {
  const h = s.site.home;
  const live = s.structures.filter(st => !st.unplaced && !st.kind.startsWith('bunker_') && st.x >= h.x0 && st.x <= h.x1 && st.z >= h.z0 && st.z <= h.z1);
  const c: Pt = geo.center ?? (live.length ? [live.reduce((a, st) => a + st.x, 0) / live.length, live.reduce((a, st) => a + st.z, 0) / live.length] : [(h.x0 + h.x1) / 2, (h.z0 + h.z1) / 2]);
  const w = Math.min(CORE_SIDE, h.x1 - h.x0), d = Math.min(CORE_SIDE, h.z1 - h.z0);
  const x0 = Math.min(h.x1 - w, Math.max(h.x0, c[0] - w / 2)), z0 = Math.min(h.z1 - d, Math.max(h.z0, c[1] - d / 2));
  return { x0, z0, x1: x0 + w, z1: z0 + d };
}

/** The tier-1 and up tower's half footprint, plus half a container wall and a gap: how far inside the wall its center stands. */
const towerInset = (kind: TowerKind) => TOWERS[kind].cells * CELL / 2 + 0.2 + 0.06;

/** Is a tower or garage footprint at (x, z) clear of what is already standing or staked (surface structures)? */
function clearOf(s: GameState, x: number, z: number, half: number): boolean {
  // on a lot with relief every building stands on its own graded pad (a flat apron and a skirt around it, up to 1.2 u): a piece set closer than that
  // lands half on the neighbour's pad at a different level
  const m = s.site.lot ? 1.5 : 0.8;
  return s.structures.every(o => {
    if (o.unplaced || o.kind.startsWith('bunker_')) return true;
    // a big building (the lodge is 15 x 18 m with its deck) is its footprint, not the point at its middle
    const def = KIT[o.kind];
    if (def && def.level !== 'underground') { const r = footprint(def, o.x, o.z, o.rot); return x + half + m < r.x0 || x - half - m > r.x1 || z + half + m < r.z0 || z - half - m > r.z1; }
    return Math.abs(o.x - x) > half + m || Math.abs(o.z - z) > half + m;
  });
}

/** Is the whole footprint of a tower at (x, z) inside the region (its four corners), with a little room? */
const footprintInside = (region: Pick<Region, 'contains'>, x: number, z: number, half: number, pad = 0.12): boolean =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sz]) => region.contains(x + sx * (half + pad), z + sz * (half + pad)));

/** Candidate tower sites on a ring of any shape: the real corners, and a point every few units of wall, each pushed in until the footprint is inside. */
function polygonCandidates(loop: readonly Pt[], region: Region, kind: TowerKind, every = 6): Array<{ line: Pt; site: Pt }> {
  const half = TOWERS[kind].cells * CELL / 2, inset = towerInset(kind), cand: Array<{ line: Pt; site: Pt }> = [];
  const push = (line: Pt, inward: Pt, scale: number) => {
    for (let k = 0; k < 8; k++) {
      const d = inset * scale + k * 0.25, x = line[0] + inward[0] * d, z = line[1] + inward[1] * d;
      if (footprintInside(region, x, z, half)) { cand.push({ line, site: [x, z] }); return; }
    }
  };
  for (const c of cornersOf(loop, region)) push(c.at, c.inward, 1.2);
  // along the wall: every ~6 units of its length, the inward normal of the stretch there
  const n = loop.length;
  let carry = 3;
  for (let i = 0; i < n; i++) {
    const a = loop[i], b = loop[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) continue;
    const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l;
    for (let d = carry; d < l; d += every) {
      const q: Pt = [a[0] + dx * d, a[1] + dz * d];
      const nrm: Pt = region.contains(q[0] - dz * 0.1, q[1] + dx * 0.1) ? [-dz, dx] : [dz, -dx];
      push(q, nrm, 1);
      carry = d + every - l;
    }
    if (l <= carry) carry -= l;
  }
  return cand;
}

/** Sites for `n` towers just inside the wall: corners first, then the middle of the longest sides, spread out and clear of the gate. */
export function towerSites(s: GameState, kind: TowerKind, n: number, gate: GateSpot | null, taken: ReadonlyArray<{ x: number; z: number }> = [], area: readonly Rect[] | Region = ownedRects(s), wet?: (x: number, z: number) => boolean, fits?: TowerFit): Pt[] {
  const region: Region = 'loops' in area ? area : regionFromRects(area);
  const loops = region.loops.slice().sort((a, b) => b.length - a.length);
  if (!loops.length || n <= 0) return [];
  const loop = loops[0], inset = towerInset(kind);
  const owned = region.contains;
  const rects = region.rects;
  const cand: Array<{ line: Pt; site: Pt }> = [];
  // (with the ground's rules on, every few units of wall are tried as well, the corners and mid-spans alone are too few where the ground is broken)
  if (!rects || fits) cand.push(...polygonCandidates(loop, region, kind, fits ? 3 : 6));
  const m = loop.length;
  for (let i = 0; rects && i < m; i++) {
    const a = loop[i], b = loop[(i + 1) % m], pa = loop[(i + m - 1) % m];
    // a corner: step diagonally inside
    const dxs = [Math.sign(b[0] - a[0]), Math.sign(pa[0] - a[0])].find(v => v !== 0) ?? 0, dzs = [Math.sign(b[1] - a[1]), Math.sign(pa[1] - a[1])].find(v => v !== 0) ?? 0;
    for (const [sx, sz] of [[dxs, dzs], [-dxs, dzs], [dxs, -dzs], [-dxs, -dzs]]) {
      const x = a[0] + sx * inset, z = a[1] + sz * inset;
      if (owned(x, z) && owned(a[0] + sx * 0.05, a[1] + sz * 0.05)) { cand.push({ line: a, site: [x, z] }); break; }
    }
    // the middle of a long side: step straight in
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len >= 8) {
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
      const n1: Pt = owned(mx - dz * 0.1, mz + dx * 0.1) ? [-dz, dx] : [dz, -dx];
      cand.push({ line: [mx, mz], site: [mx + n1[0] * inset, mz + n1[1] * inset] });
    }
  }
  const half = TOWERS[kind].cells * CELL / 2;
  // (no tower stands in the creek: its four corners and middle stay dry)
  const dry = (x: number, z: number) => !wet || [[0, 0], [-half, -half], [half, -half], [half, half], [-half, half]].every(([dx, dz]) => !wet(x + dx, z + dz));
  const ok = cand.filter(c => clearOf(s, c.site[0], c.site[1], half) && dry(c.site[0], c.site[1])
    && (!gate || Math.hypot(c.line[0] - gate.x, c.line[1] - gate.z) > GARAGE_W / 2 + 1.0)
    && taken.every(t => Math.abs(t.x - c.site[0]) > half + 0.8 || Math.abs(t.z - c.site[1]) > half + 0.8));
  // farthest-point picks: start far from the gate (the garage already watches it), then keep spreading
  const out: Pt[] = [];
  const ref: Pt[] = gate ? [[gate.x, gate.z]] : [];
  const pool = [...ok];
  while (out.length < n && pool.length) {
    let best = 0, bd = -1;
    pool.forEach((c, i) => {
      const d = [...ref, ...out].reduce((a, p) => Math.min(a, Math.hypot(p[0] - c.line[0], p[1] - c.line[1])), Infinity);
      const dd = d === Infinity ? 1 : d;
      if (dd > bd) { bd = dd; best = i; }
    });
    const [c] = pool.splice(best, 1);
    // on stable ground only (the pad, water, slope and road-bank rules a hand placement meets): a site that fails is slid further in off the wall, a few steps, before it is dropped
    let site: Pt | null = c.site;
    if (fits && !fits(site[0], site[1], out)) {
      site = null;
      const dl = Math.hypot(c.site[0] - c.line[0], c.site[1] - c.line[1]) || 1, ux = (c.site[0] - c.line[0]) / dl, uz = (c.site[1] - c.line[1]) / dl;
      // inward in 0.4 u steps, and along the wall (both ways) a little further out each time: the nearest spot that fits
      const offs: Array<[number, number]> = [];
      for (let k = 0; k <= 8; k++) for (const t of [0, 0.6, -0.6, 1.2, -1.2, 2.4, -2.4]) if (k > 0 || t !== 0) offs.push([k * 0.4, t]);
      offs.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
      for (const [k, t] of offs) {
        const x = c.site[0] + ux * k - uz * t, z = c.site[1] + uz * k + ux * t;
        if (footprintInside(region, x, z, half) && clearOf(s, x, z, half) && dry(x, z) && taken.every(q => Math.abs(q.x - x) > half + 0.8 || Math.abs(q.z - z) > half + 0.8) && out.every(o => Math.abs(o[0] - x) > half + 0.8 || Math.abs(o[1] - z) > half + 0.8) && fits(x, z, out)) { site = [x, z]; break; }
      }
    }
    if (!site) continue;
    out.push(site);
    ref.push(c.line);
  }
  return out;
}

/** The deepest cut or fill (u, 10 ft) a levelled lane may take under the garage or the court. */
const LANE_CUT = 1.1;

/** Is `kind` allowed at (x, z, rot) by the ground's rules (`geo.site`: water, slope, off the lot, the road's bank, graded pads against every other pad) with `extra` already planned beside what stands? True when the world gave no ground rules. */
export function siteFit(s: GameState, geo: PropertyGeometry, kind: string, x: number, z: number, rot: number, extra: readonly Placed[] = []): boolean {
  return siteWhy(s, geo, kind, x, z, rot, extra) === null;
}

/** Why `siteFit` says no (a short reason for the plan's notes), or null when the piece fits. */
export function siteWhy(s: GameState, geo: PropertyGeometry, kind: string, x: number, z: number, rot: number, extra: readonly Placed[] = []): string | null {
  const q0 = geo.site, def = KIT[kind];
  if (!q0 || !def) return null;
  // the gate garage and the motor court stand across the drive by design: the drive's own lane (and a margin for the apron) is not 'blocked' for them, the road's bank and the camp beyond it still are
  const drive = geo.drive, onDriveKind = kind === GATE_GARAGE || kind === MOTOR_COURT;
  // (the drive is graded at its own grade, and where it cuts into a rise or runs on a fill the bench moves the ground a floor would stand on: the garage hovered up to 12 ft over its own lane. The pad cannot fix that, the site must.)
  let laneY: number | undefined;
  if (geo.ground && onDriveKind) {
    // the lane is levelled under the garage and the court (sitePad, ParcelTerrain `lane`): the floor takes the level of the drive under the middle, and the natural hill around it is cut or filled to it, so only a very deep cut or fill (22 ft) is refused
    const f = footprint(def, x, z, rot), cx = (f.x0 + f.x1) / 2, cz = (f.z0 + f.z1) / 2;
    laneY = geo.ground(cx, cz) - (geo.bedDelta?.(cx, cz) ?? 0);
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (Math.abs(geo.ground(f.x0 + (f.x1 - f.x0) * i / 4, f.z0 + (f.z1 - f.z0) * j / 4) - laneY) > LANE_CUT) return 'road_bench';
  }
  const q: SiteQuery = onDriveKind && q0.blocked && drive && drive.length > 1 ? { ...q0, blocked: (x, z) => q0.blocked!(x, z) && distToLine(drive, x, z) > DRIVE_W / 2 + 0.9 } : q0;
  const placed: Placed[] = [...s.structures.filter(st => !st.unplaced).map(st => ({ id: st.id, kind: st.kind, x: st.x, z: st.z, rot: st.rot })), ...extra];
  const pr = siteProblem(def, x, z, rot, q, placed), pc = pr === null || (onDriveKind && (pr === 'too_steep' || pr === 'cross_slope')) ? padClash(def, x, z, rot, q.height, placed, q.blocked, q.lot) : null;
  // (the lane pad levels the ground under the garage and the court, so the slope rules that guard a floor on a hill do not apply to them: the cut is bounded above by LANE_CUT)
  if (pr !== null && !(onDriveKind && (pr === 'too_steep' || pr === 'cross_slope'))) return String(pr);
  if (pc) return 'pad_clash';
  // (a wall-less piece is skipped by `padClash` on both sides: its gentle pad gets the same level and skirt test)
  return gentlePadClash(def, x, z, rot, q.height, placed, q.lot, laneY) ? 'gentle_pad' : null;
}

/** The tower rule for a kind: stable ground, and clear of the pads of the garage, court and towers already planned (`extra`). */
export function towerFitFor(s: GameState, geo: PropertyGeometry, kind: TowerKind, extra: readonly Placed[] = []): TowerFit | undefined {
  if (!geo.site) return undefined;
  const half = TOWERS[kind].cells * CELL / 2;
  // (the same room from every other building as the outer ring's towers keep: a graded tower pad and its skirt never reach a neighbor's floor)
  return (x, z, taken) => clearOf(s, x, z, half) && siteFit(s, geo, kind, x, z, 0, [...extra, ...taken.map((t, i): Placed => ({ id: `tw${i}`, kind, x: t[0], z: t[1], rot: 0 }))]);
}

const addBill = (into: Partial<Stock>, bill: Partial<Stock>): void => { for (const [k, q] of Object.entries(bill) as Array<[MaterialId, number]>) into[k] = (into[k] ?? 0) + q; };

/** Samples of a wall's runs (every 0.25 u) on ground steeper than 200 percent: a cliff, not a riser (the same test the scene audit holds a wall to). */
const CLIFF_SAMPLES = 8;
/** Is the ground at (x, z) a cliff, not a riser (steeper than 200 percent)? */
const cliffAt = (ground: (x: number, z: number) => number, x: number, z: number): boolean => (Math.abs(ground(x + 0.25, z) - ground(x - 0.25, z)) + Math.abs(ground(x, z + 0.25) - ground(x, z - 0.25))) / 0.5 > 2.0;
export function wallOnCliff(wall: WallPlan, ground: (x: number, z: number) => number): number {
  let n = 0;
  for (const r of wall.runs) {
    if (r.kind === 'creek_bars') continue;
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / 0.25));
      for (let q = 0; q <= k; q++) { const x = a[0] + (b[0] - a[0]) * q / k, z = a[1] + (b[1] - a[1]) * q / k; if (cliffAt(ground, x, z)) n++; }
    }
  }
  return n;
}

/** Plan the ring: nothing is laid out yet. */
export function planFortress(s: GameState, geo: PropertyGeometry = {}, opts: Partial<FortressOptions> = {}): FortressPlan {
  const options: FortressOptions = { ...DEFAULT_FORTRESS, ...opts, towers: Math.max(0, Math.min(MAX_TOWERS, opts.towers ?? DEFAULT_FORTRESS.towers)) };
  const notes: string[] = [];
  const home = s.site.home, core = coreRect(s, geo);
  const coreIsFull = ownedRects(s).length === 1 && (core.x1 - core.x0) * (core.z1 - core.z0) >= 0.9 * (home.x1 - home.x0) * (home.z1 - home.z0);
  const rects: Rect[] = options.scope === 'core' && !coreIsFull ? [core] : ownedRects(s);
  // a shaped ring is cut inside the core rectangle; the whole property line follows the land, so it keeps its own outline
  // (a square ring is the plain rectangle unless it would cut a building: then it takes the same path and bends around it)
  const shaped = (options.shape !== 'square' || rects.length === 1) && (options.scope === 'core' || coreIsFull);
  const wallKind = RING_WALLS.includes(options.wall) ? options.wall : 'container_wall';
  const baseRect = coreIsFull && options.scope === 'full' ? home : core;
  const plan1 = (shape: RingShape, rect: Rect = baseRect): { region: Region; wall: WallPlan } => {
    const region: Region = shaped ? compoundRegion(s, geo, shape, GARAGE_W, rect) : regionFromRects(rects);
    return { region, wall: planPropertyWall(s, wallKind, geo, { gateW: GARAGE_W, garage: options.gate, gate: options.gate, region, look: options.look }) };
  };
  let { region, wall } = plan1(options.shape);
  if (options.shape !== 'square' && !shaped) notes.push('The whole-property wall follows the line of the land: a round or octagonal ring is for the core compound.');
  // a square ring that would stand on a rock face (the alpine bowl's rim) is drawn in from the cliff: each side that runs on one steps in 1.5 u at a time (the ring then stands on the flat inside it)
  if (shaped && options.shape === 'square' && geo.ground && wallOnCliff(wall, geo.ground) > CLIFF_SAMPLES) {
    let rect: Rect = { ...baseRect };
    for (let k = 0; k < 5; k++) {
      const next: Rect = { ...rect };
      const edge = (x0: number, z0: number, x1: number, z1: number) => { const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.25)); let c = 0; for (let q = 0; q <= n; q++) if (cliffAt(geo.ground!, x0 + (x1 - x0) * q / n, z0 + (z1 - z0) * q / n)) c++; return c > 2; };
      if (edge(rect.x0, rect.z0, rect.x0, rect.z1)) next.x0 += 1.5;
      if (edge(rect.x1, rect.z0, rect.x1, rect.z1)) next.x1 -= 1.5;
      if (edge(rect.x0, rect.z0, rect.x1, rect.z0)) next.z0 += 1.5;
      if (edge(rect.x0, rect.z1, rect.x1, rect.z1)) next.z1 -= 1.5;
      if (next.x1 - next.x0 < 10 || next.z1 - next.z0 < 10 || (next.x0 === rect.x0 && next.x1 === rect.x1 && next.z0 === rect.z0 && next.z1 === rect.z1)) break;
      rect = next;
      const alt = plan1('square', rect);
      const stands = buildingRects(s, { domes: true });
      if (wallOnCliff(alt.wall, geo.ground) <= CLIFF_SAMPLES && !alt.wall.runs.some(r => r.kind !== 'creek_bars' && outlineCuts(r.pts, stands, 0.05, false))) { region = alt.region; wall = alt.wall; notes.push('The square ring would stand on a rock face: it is drawn in to the flat ground.'); break; }
    }
  }

  // the garage: in the gate gap, door side facing in; it must have the ground to itself
  let garage: PlannedStructure | null = null, garageWhy: string | null = null;
  const gs = wall.gateSpot;
  if (gs?.noGarage) notes.push('The road comes in at a bend in the wall: an ordinary gate, with no room for a gate garage beside it.');
  if (gs && !gs.noGarage) {
    // (0.02 u inside the wall line: with the 0.04 u of back wall the garage's footprint would end just past the property line where the core ring stands on it, and the sweep read a garage off the lot)
    const x = gs.x + gs.inx * (GARAGE_D / 2 + 0.02), z = gs.z + gs.inz * (GARAGE_D / 2 + 0.02);
    const half = Math.max(GARAGE_W, GARAGE_D) / 2;
    const rot = garageRotFor([gs.inx, gs.inz]);
    if (!clearOf(s, x, z, half - 0.5)) notes.push('Something already stands where the gate garage would go: the gap is left as an ordinary gate.');
    else if ((garageWhy = siteWhy(s, geo, GATE_GARAGE, x, z, rot)) !== null) notes.push(`The ground at the gate cannot take a gate garage (water, a steep bank, the road's cut or another building's pad; ${garageWhy}): the gap is left as an ordinary gate.`);
    else garage = { kind: GATE_GARAGE, x, z, rot };
  } else if (!gs) notes.push(wall.gateNote ? `No gate garage: ${wall.gateNote}. Add a gate to the wall or stake the garage from the Build menu.` : 'No gate garage planned (no road side on the line).');
  // the motor court: outside the gate, back to the garage, on land you own and clear of other buildings
  let court: PlannedStructure | null = null;
  if (options.motorCourt) {
    if (garage && gs) {
      const sp = courtSpot(gs), hx = COURT_CELLS_X * CELL / 2, owned = ownedRects(s);
      const fits = owned.some(r => [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([sx, sz]) => sp.x + sx * hx > r.x0 && sp.x + sx * hx < r.x1 && sp.z + sz * hx > r.z0 && sp.z + sz * hx < r.z1));
      // (dry ground under all of it, by the creek as every caller gives it: the ground's own rules below hold only where the world handed them over)
      const wetAt = geo.wet, wet = !!wetAt && [-1, -0.5, 0, 0.5, 1].some(i => [-1, -0.5, 0, 0.5, 1].some(j => wetAt(sp.x + i * hx, sp.z + j * hx)));
      const courtWhy = !fits ? 'off the land' : wet ? 'water' : !clearOf(s, sp.x, sp.z, hx - 0.5) ? 'a building' : siteWhy(s, geo, MOTOR_COURT, sp.x, sp.z, sp.rot, [{ id: 'gg', kind: GATE_GARAGE, x: garage.x, z: garage.z, rot: garage.rot }]);
      if (courtWhy === null) court = { kind: MOTOR_COURT, ...sp };
      else notes.push(`No room for the motor court outside the gate: it needs 60 ft of your land across and 39 ft out, clear of other buildings (${courtWhy}).`);
    } else notes.push('No motor court: it goes in front of a gate garage, and there is none planned.');
  }
  if (!garage && gs) { wall.runs.forEach(r => r.gates.forEach(g => { delete g.garage; })); }

  const placedPlans: Placed[] = [garage, court].filter((p): p is PlannedStructure => !!p).map((p, i) => ({ id: `fp${i}`, kind: p.kind, x: p.x, z: p.z, rot: p.rot }));
  const towerFit = towerFitFor(s, geo, options.towerKind, placedPlans);
  const towers = towerSites(s, options.towerKind, options.towers, gs, garage ? [garage] : [], region, geo.wet, towerFit).map((p): PlannedStructure => ({ kind: options.towerKind, x: p[0], z: p[1], rot: 0 }));
  if (towers.length < options.towers) notes.push(`${towers.length} of ${options.towers} tower sites found clear of buildings.`);

  // the underground passage from the garage to the nearest house (staked or built)
  let passage: Pt[] | null = null;
  if (options.passage && garage) {
    const homes = s.structures.filter(st => isHome(st.kind) && !st.unplaced);
    const near = homes.sort((a, b) => Math.hypot(a.x - garage!.x, a.z - garage!.z) - Math.hypot(b.x - garage!.x, b.z - garage!.z))[0];
    if (near) passage = [[garage.x, garage.z], [near.x, near.z]];
    else notes.push('No house yet: the passage from the garage can be added once there is one (Perimeter, Underground passage).');
  }

  // walkways: on every container run planned here, and on a wall already on the place that can take one
  const planned = wall.runs.filter(r => canHostWalkway(r.kind));
  const existing = s.perimeter.filter(r => canHostWalkway(r.kind) && !walkOn(s, r.id) && !r.replaces);
  const walkLen = planned.reduce((a, r) => a + wallLength(r), 0) + existing.reduce((a, r) => a + wallLength(r), 0);

  // the inner rings: stepped in from the outer wall, following the contour on a slope, each with its own gate and towers
  let ringPlan: RingPlan | null = null;
  if (options.rings > 1 && wall.runs.length) {
    const outerRun = wall.runs.filter(r => r.kind !== 'creek_bars').sort((a, b) => b.pts.length - a.pts.length)[0];
    // (a wall cut by water or by the creek is several runs: the rings step in from the whole closed outline, not from the longest piece of it)
    const closedRun = outerRun && outerRun.pts.length > 3 && Math.hypot(outerRun.pts[0][0] - outerRun.pts[outerRun.pts.length - 1][0], outerRun.pts[0][1] - outerRun.pts[outerRun.pts.length - 1][1]) < 1e-6;
    const bigLoop = region.loops.slice().sort((a, b) => b.length - a.length)[0];
    const outerPoly = closedRun ? outerRun.pts.slice(0, -1) : bigLoop ?? region.loops[0];
    ringPlan = planRings(s, outerPoly.length >= 3 ? outerPoly : region.loops[0], gs ? [gs.x, gs.z] : null, geo, { count: options.rings, wall: options.ringWall, gates: options.ringGates, sally: options.ringSally, towers: Math.min(3, options.towers), towerKind: options.towerKind, taken: towers.map((t): Pt => [t.x, t.z]), keepClear: options.keepClear, fits: towerFitFor(s, geo, options.towerKind, placedPlans) });
    notes.push(...ringPlan.notes);
  }

  const bill: Partial<Stock> = {};
  addBill(bill, wall.bill);
  if (ringPlan) addBill(bill, ringPlan.bill);
  addBill(bill, walkwayBill(walkLen));
  let hours = wall.hours + runHours('wall_walk', walkLen) + (ringPlan?.hours ?? 0);
  let permits = ringPlan?.permits ?? 0;
  const addStructure = (st: PlannedStructure) => {
    addBill(bill, totalBill(BLUEPRINTS[st.kind]));
    hours += totalHours(BLUEPRINTS[st.kind]);
    if (needsPermit(st.kind) && s.paper.permits && countyWorks(s)) permits += permitFee(s, st.kind);
  };
  if (garage) addStructure(garage);
  if (court) addStructure(court);
  towers.forEach(addStructure);
  if (passage) {
    const len = Math.hypot(passage[1][0] - passage[0][0], passage[1][1] - passage[0][1]);
    addBill(bill, runBill('underground_passage', len));
    hours += runHours('underground_passage', len);
  }
  const buy = (Object.entries(bill) as Array<[MaterialId, number]>).filter(([m]) => MATERIALS[m].price !== null).map(([material, qty]) => ({ material, qty }));
  const own = (Object.entries(bill) as Array<[MaterialId, number]>).filter(([m]) => MATERIALS[m].price === null).map(([material, qty]) => ({ material, qty }));
  return {
    options, rects, region, coreIsFull, wall, ringPlan, garage, court, towers, passage, walkwayLen: walkLen, walkwayRuns: planned.length + existing.length, notes,
    bill, cost: orderCost(buy) + permits, own, permits, hours: Math.round(hours),
  };
}

/** Lay the plan out: walls, decks, the garage, the towers and the passage all go on the family's list. Returns what was laid. */
export function layFortress(s: GameState, plan: FortressPlan): { runs: number; structures: number } {
  const made: PerimeterRun[] = plan.wall.runs.map(r => { const run = planRun(s, r.kind, r.pts.map(p => [p[0], p[1]] as Pt), r.gates.map(g => ({ ...g })), 0, true); if (r.look) run.look = r.look; return run; });
  // a deck on every container wall (new and old) that does not have one
  for (const r of s.perimeter) if (canHostWalkway(r.kind) && !walkOn(s, r.id) && !r.replaces && !PERIMETER[r.kind].wallTop) layWalkway(s, r, true);
  let structures = 0;
  for (const st of [...(plan.garage ? [plan.garage] : []), ...(plan.court ? [plan.court] : []), ...plan.towers]) {
    const placed = planStructure(s, st.kind, st.x, st.z, st.rot);
    stampHighGround(placed);
    applyForPermit(s, placed);
    structures++;
  }
  let runs = made.length;
  if (plan.ringPlan) { const r = layRings(s, plan.ringPlan); runs += r.runs; structures += r.structures; }
  if (plan.passage) { planRun(s, 'underground_passage', plan.passage.map(p => [p[0], p[1]] as Pt), [], 0, true); runs++; }
  log(s, `Laid out the fortress ring: ${lengthText(plan.wall.wallM)} of ${PERIMETER[plan.wall.kind].name.toLowerCase()}${plan.walkwayLen > 0 ? ' with a patrol walkway on top' : ''}${plan.garage ? ', a gatehouse garage at the gate' : ''}${plan.towers.length ? `, ${plan.towers.length} tower${plan.towers.length > 1 ? 's' : ''}` : ''}${plan.passage ? ' and an underground passage to the house' : ''}.`);
  return { runs, structures };
}

/** What the ring has now, for the guidance card and the Defense tab. */
export function ringStatus(s: GameState): { towers: number; walkway: boolean; garage: boolean; towerGoal: number } {
  return {
    towers: s.structures.filter(st => st.kind in TOWERS && isFinished(st)).length,
    walkway: s.perimeter.some(r => PERIMETER[r.kind].wallTop && r.finishedAt !== null),
    garage: s.structures.some(st => st.kind === GATE_GARAGE && isFinished(st)),
    towerGoal: MAX_TOWERS,
  };
}
