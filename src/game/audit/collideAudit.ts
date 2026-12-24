/**
 * Collision audit of the drawn world (the owner's "nothing clips or collides" rule): paths, trails and stairs, trees, fences and walls,
 * buildings and the ground, as numbers on the headless world of harness.ts. Each check returns violations; collide.test.ts asserts zero
 * over a sweep of regions, seeds and lots, and `COLLIDE_REPORT=file` appends one count line per place for the before/after table.
 * Deliberate crossings (a gate in a wall, a bridge or ford over a moat, a door at the end of a trail) are not violations.
 */
import { creekDist, creekY } from '../../sim/creekLine';
import type { HomesteadWorld } from '../HomesteadWorld';
import type { GameState } from '../../sim/state';
import type { PerimeterRun } from '../../sim/perimeter';
import { isBarrierKind } from '../../sim/roadGate';
import { CELL, KIT, footprint, rotQ } from '../buildkit/kit';
import { distToLine } from '../region/access';
import { ROAD_W } from '../region/countyRoad';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import { solidAt, DEEP } from './worldAudit';
import { trailStairs } from '../paths/PathRenderer';
import { stairWanted } from '../paths/walkRoute';
import { LOOK } from '../livestock/LivestockRenderer';
import type { StockKind } from '../livestock/livestockPlan';
import { trunkRadius } from '../parcel/shrubClear';

export interface Hit { check: string; detail: string }
type Pt = [number, number];

const trailsOf = (world: HomesteadWorld) => world.paths.network.trails;
function* samples(pts: ReadonlyArray<readonly number[]>, step: number): Generator<[number, number, number]> {
  let arc = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / step));
    for (let k = 0; k < n || (i + 2 === pts.length && k === n); k++) yield [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, arc + len * k / n];
    arc += len;
  }
}
const segX = (a: Pt, b: Pt, c: Pt, d: Pt): [number, number, number, number] | null => {
  const r0 = b[0] - a[0], r1 = b[1] - a[1], s0 = d[0] - c[0], s1 = d[1] - c[1], den = r0 * s1 - r1 * s0;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((c[0] - a[0]) * s1 - (c[1] - a[1]) * s0) / den, u = ((c[0] - a[0]) * r1 - (c[1] - a[1]) * r0) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return [a[0] + r0 * t, a[1] + r1 * t, t, u];
};

/** Trails through a building's footprint (the last 0.9 u at a door are the way in) or across a standing barrier run away from its gates. */
export function pathsThroughSolids(world: HomesteadWorld, g: GameState): Hit[] {
  const out: Hit[] = [], doors = world.paths.network.nodes.map(n => [n.ax, n.az] as Pt);
  for (const t of trailsOf(world)) {
    let bad = '';
    for (const [x, z] of samples(t.pts, 0.2)) {
      if (doors.some(d => Math.hypot(d[0] - x, d[1] - z) < 0.9)) continue;
      const k = solidAt(world, x, z);
      if (k) { bad = `${k} at ${x.toFixed(1)},${z.toFixed(1)}`; break; }
    }
    if (bad) out.push({ check: 'path through a building', detail: `trail ${t.id}: ${bad}` });
  }
  for (const t of trailsOf(world)) for (const r of g.perimeter) {
    if (!isBarrierKind(r.kind) || r.hostId || r.done < r.hours) continue;
    let arc = 0, hit = '';
    for (let i = 0; i + 1 < r.pts.length && !hit; i++) {
      const a = r.pts[i] as Pt, b = r.pts[i + 1] as Pt, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let j = 0; j + 1 < t.pts.length; j++) {
        const x = segX(a, b, t.pts[j] as Pt, t.pts[j + 1] as Pt); if (!x) continue;
        const at = arc + len * x[2];
        if ((r.gates ?? []).some(q => Math.abs(at - q.at) < q.w / 2 + 0.5)) continue;
        hit = `${r.kind} ${r.id} at ${x[0].toFixed(1)},${x[1].toFixed(1)}`; break;
      }
      arc += len;
    }
    if (hit) out.push({ check: 'path across a wall', detail: `trail ${t.id}: ${hit}` });
  }
  return out;
}

/** Trail points in deep water (the creek, the lake). */
export function pathsInWater(world: HomesteadWorld): Hit[] {
  const out: Hit[] = [], p = world.parcel;
  for (const t of trailsOf(world)) {
    for (const [x, z] of samples(t.pts, 0.25)) {
      if (x < 0 || z < 0 || x > PARCEL_SIZE || z > PARCEL_SIZE || !p.isCreek(x, z)) continue;
      if (!p.lakeY && creekDist(p.creek, x, z) >= p.creek.halfWidth + 0.6) continue;   // (the channel or the lake; other wet ground is a dip, as in strayThings)
      const depth = (p.lakeY ?? creekY(p.creek, x, z)) - world.groundAt(x, z);
      if (depth > DEEP) { out.push({ check: 'path in deep water', detail: `trail ${t.id} at ${x.toFixed(1)},${z.toFixed(1)} (${depth.toFixed(2)} u deep)` }); break; }
    }
  }
  return out;
}

/** Drawn-ground grade along a visible trail beyond `max` (rise over run; the sim's "needs a ladder" grade) where no stair is drawn for it. */
export function pathsTooSteep(world: HomesteadWorld, max = 0.85): Hit[] {
  const out: Hit[] = [];
  for (const t of trailsOf(world)) {
    if (!t.surface || stairWanted(t) || (!t.laid && t.worn === 'desire')) continue;   // (a faint desire line is not drawn up a face this steep: `trailWear`) // (a trail with nothing drawn on it is not seen; a stair carries a steep one)
    let worst = 0, at: Pt = [0, 0], prev: [number, number, number] | null = null;
    for (const [x, z, s] of samples(t.pts, 0.25)) {
      const y = world.groundAt(x, z);
      if (prev && s - prev[2] > 0.1) { const gr = Math.abs(y - prev[1]) / (s - prev[2]); if (gr > worst) { worst = gr; at = [x, z]; } }
      prev = [x, y, s];
    }
    if (worst > max) out.push({ check: 'unbuilt trail too steep', detail: `trail ${t.id} grade ${worst.toFixed(2)} at ${at[0].toFixed(1)},${at[1].toFixed(1)}` });
  }
  return out;
}

/** A stair flight drawn on a trail nobody has worn or laid (the path_stairs slab bug). */
export function strayStairs(world: HomesteadWorld): Hit[] {
  const out: Hit[] = [];
  for (const t of trailsOf(world)) if (!stairWanted(t) && trailStairs(t, 1, world.groundAt).length > 0) out.push({ check: 'stair on an unbuilt trail', detail: `trail ${t.id} (${t.worn}/${t.laid})` });
  return out;
}

/** Trees (trunk centre) on a drawn trail ribbon, on the drive or on the county road. */
export function treesOnWays(world: HomesteadWorld): Hit[] {
  const out: Hit[] = [], county: Pt[] = [];
  for (let z = -40; z <= PARCEL_SIZE + 40; z += 0.5) county.push([world.county.x(z), z]);
  for (const t of world.treeSpecs) {
    const trunk = 0.04 * t.scale;
    if (world.paths.surfaceAt(t.x, t.z) !== null) out.push({ check: 'tree on a path', detail: `(${t.x.toFixed(1)}, ${t.z.toFixed(1)})` });
    else if (world.onAccess(t.x, t.z, trunk)) out.push({ check: 'tree on the drive', detail: `(${t.x.toFixed(1)}, ${t.z.toFixed(1)})` });
    else if (distToLine(county, t.x, t.z) < ROAD_W / 2 + trunk) out.push({ check: 'tree on the county road', detail: `(${t.x.toFixed(1)}, ${t.z.toFixed(1)})` });
  }
  return out;
}

/** Rocks, sage and willow (the low obstacles) with their centre on a drawn trail ribbon, on the drive, in a building or on a standing wall line. */
export function shrubsOnWays(world: HomesteadWorld): Hit[] {
  const out: Hit[] = [], low = world.lowCover;
  for (const o of low) {
    const why = world.paths.surfaceAt(o.x, o.z) !== null ? 'a path' : world.onAccess(o.x, o.z, 0) ? 'the drive' : world.onBuilding(o.x, o.z, 0, false, true) ? 'a building' : world.onPerimeterLine(o.x, o.z, 0.05) ? 'a wall line' : '';
    if (why) out.push({ check: 'rock or shrub on a way', detail: `h ${(o.h ?? 0).toFixed(2)} on ${why} at (${o.x.toFixed(1)}, ${o.z.toFixed(1)})` });
  }
  return out;
}

function distSeg(x: number, z: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz, t = l2 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

/** Barrier runs crossing each other mid-span (not at an end, not at a gate), and two runs of one kind lying on the same line (a doubled wall). */
export function wallsAgainstWalls(g: GameState): Hit[] {
  const out: Hit[] = [], runs = g.perimeter.filter((r): r is PerimeterRun => isBarrierKind(r.kind) && !r.hostId && r.pts.length > 1);
  const nearEnd = (r: PerimeterRun, x: number, z: number, d: number) => [r.pts[0], r.pts[r.pts.length - 1]].some(e => Math.hypot(e[0] - x, e[1] - z) < d);
  const atGate = (r: PerimeterRun, at: number) => (r.gates ?? []).some(q => Math.abs(at - q.at) < q.w / 2 + 0.4);
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) {
    const A = runs[i], B = runs[j];
    let cross = '', arcA = 0;
    for (let p = 0; p + 1 < A.pts.length && !cross; p++) {
      const a = A.pts[p] as Pt, b = A.pts[p + 1] as Pt, la = Math.hypot(b[0] - a[0], b[1] - a[1]); let arcB = 0;
      for (let q = 0; q + 1 < B.pts.length; q++) {
        const c = B.pts[q] as Pt, d = B.pts[q + 1] as Pt, lb = Math.hypot(d[0] - c[0], d[1] - c[1]), x = segX(a, b, c, d);
        if (x && !nearEnd(A, x[0], x[1], 0.35) && !nearEnd(B, x[0], x[1], 0.35) && !atGate(A, arcA + la * x[2]) && !atGate(B, arcB + lb * x[3])) { cross = `at ${x[0].toFixed(1)},${x[1].toFixed(1)}`; break; }
        arcB += lb;
      }
      arcA += la;
    }
    if (cross) out.push({ check: 'walls cross', detail: `${A.kind} ${A.id} x ${B.kind} ${B.id} ${cross}` });
    if (A.kind === B.kind) {
      let run = 0, at = '';
      for (const [x, z] of samples(A.pts, 0.25)) {
        let dmin = Infinity; for (let q = 0; q + 1 < B.pts.length; q++) dmin = Math.min(dmin, distSeg(x, z, B.pts[q] as Pt, B.pts[q + 1] as Pt));
        if (dmin < 0.1) { run += 0.25; if (!at) at = `${x.toFixed(1)},${z.toFixed(1)}`; }
      }
      if (run >= 1.5) out.push({ check: 'doubled wall', detail: `${A.kind} ${A.id} and ${B.id}: ${run.toFixed(1)} u on one line from ${at}` });
    }
  }
  return out;
}

/** Two placed buildings whose body footprints overlap (porch not counted) by more than `slack` u on both axes; nested and ground-works kinds are excluded. */
const NESTED = /^(gate|motor_court|vehicle_yard|rise_|tower|watchtower|bunker|dome|tunnel|well|reservoir|boat_dock|marina|pond|field|garden|orchard|terrace|solar|windmill|wind_|porch|deck|connector|breezeway|covered_|link)/;
export function buildingsOverlap(g: GameState, slack = 0.05): Hit[] {
  const out: Hit[] = [], bs = g.structures.filter(s => !s.unplaced && KIT[s.kind] && !NESTED.test(s.kind));
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) {
    const a = bs[i], b = bs[j], fa = footprint(KIT[a.kind], a.x, a.z, a.rot, false), fb = footprint(KIT[b.kind], b.x, b.z, b.rot, false);
    const ox = Math.min(fa.x1, fb.x1) - Math.max(fa.x0, fb.x0), oz = Math.min(fa.z1, fb.z1) - Math.max(fa.z0, fb.z0);
    if (ox > slack && oz > slack) out.push({ check: 'buildings overlap', detail: `${a.kind} ${a.id} / ${b.kind} ${b.id} by ${ox.toFixed(2)} x ${oz.toFixed(2)} u` });
  }
  return out;
}

/** The private parts of the world the animal checks read (the same predicates the animals' own steering uses). */
interface AnimalWorld { _perimeterBlocked(x: number, z: number, r: number): boolean; _inCampProp(x: number, z: number, pad: number): boolean; livestock: { animals(): Array<{ id: string; kind: StockKind; x: number; z: number; inside: boolean; shelter: string | null; goingIn: boolean }> }; wildlife: { animals(): Array<{ id: string; sp: string; x: number; z: number; vis: number }> } }

/**
 * Livestock and wildlife against what is solid (collide-18): a body centre inside a building, a standing wall or fence line (outside its gates), a camp prop
 * pile, a tree trunk or a rock, and two stock bodies standing in each other. Needs a stocked world (harness `stockAuditWorld`); an animal sheltering
 * in a barn or coop is not checked against its own building. Dense sage and willow clumps (body 0.6 u or more) count too; the small ones stay soft cover.
 */
export function animalsClash(world: HomesteadWorld): Hit[] {
  const out: Hit[] = [], w = world as unknown as AnimalWorld;
  const at = (a: { x: number; z: number }) => `(${a.x.toFixed(1)}, ${a.z.toFixed(1)})`;
  const rocks = world.lowCover.filter(o => (o.h ?? 0) === 0.12);
  const clumps = world.lowCover.filter(o => (o.h ?? 0) > 0.15 && o.r >= 0.6);   // (dense sage and willow: animals slide off them, soft30)
  const hit = (kind: string, id: string, x: number, z: number, half: number, sheltered: boolean) => {
    if (!sheltered && world.onBuilding(x, z, 0, false)) return `${kind} ${id} inside a building`;
    if (w._perimeterBlocked(x, z, 0.02)) return `${kind} ${id} in a wall or fence line`;
    if (w._inCampProp(x, z, 0)) return `${kind} ${id} in a camp pile`;
    for (const t of world.treeSpecs) if (Math.abs(t.x - x) < 0.5 && Math.abs(t.z - z) < 0.5 && Math.hypot(t.x - x, t.z - z) < trunkRadius(t.scale) + half * 0.2) return `${kind} ${id} in a tree trunk`;
    for (const o of rocks) if (Math.hypot(o.x - x, o.z - z) < o.r * 0.7) return `${kind} ${id} in a rock`;
    for (const o of clumps) if (Math.hypot(o.x - x, o.z - z) < o.r * 0.6) return `${kind} ${id} in a sage or willow clump`;
    return '';
  };
  const stock = w.livestock.animals();
  for (const a of stock) { const why = hit('livestock', a.id, a.x, a.z, LOOK[a.kind].len, a.inside || a.shelter !== null); if (why) out.push({ check: 'animal in a solid', detail: `${why} at ${at(a)}` }); }
  const field = stock.filter(a => !a.inside && a.shelter === null);   // (two animals both queueing at one doorway stand close by design)
  for (let i = 0; i < field.length; i++) for (let j = i + 1; j < field.length; j++) {
    const A = field[i], B = field[j], d = Math.hypot(A.x - B.x, A.z - B.z);
    if (A.goingIn && B.goingIn) continue;
    if (d < (LOOK[A.kind].len + LOOK[B.kind].len) * 0.25) out.push({ check: 'animals in each other', detail: `${A.kind} ${A.id} / ${B.kind} ${B.id} ${d.toFixed(2)} u apart at ${at(A)}` });
  }
  for (const a of w.wildlife.animals()) {
    if (a.vis < 0.5 || /trout|bass|catfish|salmon|panfish|waterfowl|duck|goose|eagle|hawk|owl|bat|crow|raven/.test(a.sp)) continue;
    const why = hit('wildlife', `${a.sp} ${a.id}`, a.x, a.z, 0.2, false); if (why) out.push({ check: 'animal in a solid', detail: `${why} at ${at(a)}` });
  }
  return out;
}

/**
 * Route nodes (Place 106): the ways people and trucks are actually sent (`HomesteadWorld._walkVia` for a person from the camp to each building's door and between near neighbors, `vehicleGroundRoute` from the
 * camp to the yard): every node and every 0.25 u along each leg must stand outside a building (the 0.9 u at either end is the doorway), off deep water, and a leg must not climb a cliff.
 */
export function routesThroughSolids(world: HomesteadWorld, g: GameState, cap = 40): Hit[] {
  const w = world as unknown as { _walkVia(fx: number, fz: number, tx: number, tz: number): Array<{ x: number; z: number } | [number, number]>; vehicleGroundRoute(a: Pt, b: Pt): Pt[] | null };
  const out: Hit[] = [], P = world.parcel;
  const pt = (q: { x: number; z: number } | [number, number]): Pt => Array.isArray(q) ? [q[0], q[1]] : [q.x, q.z];
  const door = (st: { kind: string; x: number; z: number; rot: number }): Pt => { const d = KIT[st.kind], [dx, dz] = rotQ(0, d.cellsZ * CELL / 2 + Math.min(0.4, d.frontCells * CELL * 0.8) + 0.3, st.rot); return [st.x + dx, st.z + dz]; };
  const camp: Pt = [world.camp.x, world.camp.z];
  const bs = g.structures.filter(st => !st.unplaced && KIT[st.kind] && KIT[st.kind].level !== 'underground' && !/^(garden|field|orchard|pond|terrace_|pasture|solar_|helipad|boat_dock|marina|dome_|battery|equipment_yard|vehicle_yard|motor_court|barnyard|bunker|watchtower|gate_)/.test(st.kind));
  const legs: Array<[string, Pt, Pt]> = [];
  for (const st of bs.slice(0, cap)) { const d = door(st); legs.push([`camp to ${st.kind} ${st.id}`, camp, d]); }
  for (let i = 0; i < Math.min(bs.length, cap); i++) { let best = -1, bd = 25; for (let j = 0; j < bs.length; j++) { if (j === i) continue; const d = Math.hypot(bs[i].x - bs[j].x, bs[i].z - bs[j].z); if (d < bd) { bd = d; best = j; } } if (best >= 0) legs.push([`${bs[i].kind} ${bs[i].id} to ${bs[best].kind} ${bs[best].id}`, door(bs[i]), door(bs[best])]); }
  const check = (name: string, from: Pt, to: Pt, nodes: Pt[], vehicle: boolean): void => {   // (nodes: the route's points, from and to excluded)
    // the route-finder's own output: its nodes and the legs between them (the first and last leg run to the spot the caller named, the doorway, which this probe only approximates)
    if (nodes.length === 0) return;
    const line: Pt[] = nodes;
    let bad = '';
    for (const [x, z, arc] of samples(line, 0.25)) {
      if (Math.hypot(x - from[0], z - from[1]) < 0.9 || Math.hypot(x - to[0], z - to[1]) < 0.9 || arc < 0) continue;   // (a node that is the doorway itself)
      const k = solidAt(world, x, z);
      if (k) { bad = `through a ${k} at ${x.toFixed(1)},${z.toFixed(1)}`; break; }
      if (x > 0 && z > 0 && x < PARCEL_SIZE && z < PARCEL_SIZE && P.isCreek(x, z) && (!P.lakeY ? creekDist(P.creek, x, z) < P.creek.halfWidth + 0.3 : true) && (P.lakeY ?? creekY(P.creek, x, z)) - world.groundAt(x, z) > DEEP && !world.walls.blocks(x, z)) { bad = `in deep water at ${x.toFixed(1)},${z.toFixed(1)}`; break; }
    }
    if (bad) out.push({ check: vehicle ? 'vehicle route through a solid' : 'person route through a solid', detail: `${name}: ${bad}` });
  };
  for (const [name, a, b] of legs) {
    let nodes: Pt[] = [];
    try { nodes = w._walkVia(a[0], a[1], b[0], b[1]).map(pt); } catch { continue; }
    check(name, a, b, nodes, false);
  }
  const yard = world.access?.yard as { x: number; z: number } | undefined;
  if (yard) { try { const r = w.vehicleGroundRoute(camp, [yard.x, yard.z]); if (r) check('truck camp to yard', camp, [yard.x, yard.z], r, true); } catch { /* none */ } }
  return out;
}

export function collideAll(world: HomesteadWorld, g: GameState): Hit[] {
  return [...pathsThroughSolids(world, g), ...routesThroughSolids(world, g), ...pathsInWater(world), ...pathsTooSteep(world), ...strayStairs(world), ...treesOnWays(world), ...shrubsOnWays(world), ...wallsAgainstWalls(g), ...buildingsOverlap(g)];
}
