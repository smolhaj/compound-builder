/**
 * Placement sweep checks (claude/place100): physical sense of a whole place, on real geometry (footprints, polylines, the drawn ground), as pure logic
 * over a `Scene` (sim/sceneAudit.ts: the real parcel, road plan, camp and a laid compound; no meshes). sceneProblems already covers a structure in water or off the
 * lot, a drive through a body, hovering or buried floors, doors, livestock spots and a pad graded across the road. This adds what it does not:
 *   R  roads: the drive and the county road over water outside a crossing structure, a crossing whose ends are not on ground, a grade past the style's limit
 *   B  buildings: the porch or the eaves reaching a neighbor, a footprint on a cliff, on the shore margin, within the road's own width
 *   W  walls, moats and fences through bodies, a moat across a road
 *   T  trees (the scene's own plan) in a field, a bed, an orchard, water, on the road
 *   RW retaining walls (the pad plans the world draws) on a road, in water; D docks and piers against the shore; DM domes' pads against water, roads, buildings
 *   TP tunnel portals (the two ends of a bore) in water, in a building, on a road; N neighbors' farmsteads against the player's lot and the county road
 * `sweepScene` returns rows (check, what, detail); a row is a defect unless `SWEEP_OK` names it with a reason.
 */
import { creekDist, creekY } from '../../sim/creekLine';
import { KIT, footprint } from '../buildkit/kit';
import { isUnderground } from '../buildkit/underground';
import { DRIVE_W, distToLine } from '../region/access';
import { ROAD_W } from '../region/countyRoad';
import { PERIMETER } from '../../sim/perimeter';
import { solidSegments } from '../../sim/showcase';
import { roadPlanFor, countyGapsFor } from '../../sim/roadState';
import { planParcelTrees } from '../parcel/parcelTrees';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import { planNeighbors, FARM_ROAD_CLEAR } from '../region/neighbors';
import { RW, wallAt } from '../../sim/retainPlan';
import { ownsAt } from '../../sim/land';
import type { Rect } from '../../sim/land';
import { inShell, type Scene } from '../../sim/sceneAudit';
import type { StructureKind } from '../../sim/roadPlan';

export type Pt = [number, number];
export interface SweepRow { check: string; what: string; detail: string }

/** A named, reasoned exception: `match` is tested against `${what} | ${detail}`. */
export const SWEEP_OK: ReadonlyArray<{ match: RegExp; why: string }> = [];

/** Water deeper than this (u, about 1 ft) under a thing that must stay dry. */
export const WET_DEPTH = 0.05;
/** A bridge's two ends are tested this far (u) beyond its s0 / s1. */
const LAND_MARGIN = 0.6;
const WET_KINDS: ReadonlySet<StructureKind> = new Set<StructureKind>(['bridge', 'bridge1', 'ford', 'low_water', 'culvert', 'arch_culvert', 'tunnel']);
const SPAN_KINDS: ReadonlySet<StructureKind> = new Set<StructureKind>(['bridge', 'bridge1']);
/** Pieces whose footprint is ground (beds, fields, orchards, ponds), not a roofed building. */
const GROUND = /^(garden|field|orchard|pond|reservoir|terrace_|helipad|barnyard|solar_farm|solar_array|equipment_yard|vehicle_yard|motor_court|pasture|boat_dock|marina)/;
const CROP = /^(garden|field|orchard|terrace_|pasture)/;
const ON_DRIVE_OK = new Set(['gate_garage', 'motor_court', 'vehicle_yard', 'equipment_yard']);
const WET_OK = new Set(['boat_dock', 'marina', 'pond', 'reservoir', 'micro_hydro', 'aquaponics']);

const rectOf = (st: { kind: string; x: number; z: number; rot: number }, front = true): Rect => footprint(KIT[st.kind], st.x, st.z, st.rot, front);
const overlap = (a: Rect, b: Rect, m = 0): boolean => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.z0 < b.z1 - m && a.z1 > b.z0 + m;
const inRect = (r: Rect, x: number, z: number, m = 0): boolean => x > r.x0 - m && x < r.x1 + m && z > r.z0 - m && z < r.z1 + m;
const samples = (r: Rect, n = 4): Pt[] => { const o: Pt[] = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) o.push([r.x0 + (r.x1 - r.x0) * i / n, r.z0 + (r.z1 - r.z0) * j / n]); return o; };
const grow = (r: Rect, m: number): Rect => ({ x0: r.x0 - m, z0: r.z0 - m, x1: r.x1 + m, z1: r.z1 + m });
const at = (x: number, z: number) => `${x.toFixed(1)}, ${z.toFixed(1)}`;
const countyLine = (sc: Scene): Pt[] => { const o: Pt[] = []; for (let z = -6; z <= 73; z += 0.5) o.push([sc.county.x(z), z]); return o; };

/** Open water depth (u) at a point: the lake, or the creek channel, above the natural ground. 0 on dry land. */
export function wetDepth(sc: Scene, x: number, z: number): number {
  const p = sc.parcel;
  if (!p.isCreek(x, z)) return 0;
  const channel = !!p.lakeY || creekDist(p.creek, x, z) < p.creek.halfWidth + 0.6;
  if (!channel) return 0;
  return Math.max(0, (p.lakeY ?? creekY(p.creek, x, z)) - p.natural(x, z).h);
}

/** Roads: the drive's stations (and its two edges) over water outside a crossing; bridge ends on ground; the county road over water outside a gap. */
function roadRows(sc: Scene, out: SweepRow[]): void {
  const plan = roadPlanFor(sc.site, sc.g.seed, sc.parcel);
  const pts = plan.pts;
  const covered = (s: number, m = 0.3) => plan.structures.some(k => WET_KINDS.has(k.kind) && s >= k.s0 - m && s <= k.s1 + m);
  let wet = 0, first: Pt | null = null;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const nx = i + 1 < pts.length ? pts[i + 1].x - p.x : p.x - pts[i - 1].x, nz = i + 1 < pts.length ? pts[i + 1].z - p.z : p.z - pts[i - 1].z, l = Math.hypot(nx, nz) || 1;
    for (const o of [0, -DRIVE_W / 2, DRIVE_W / 2]) {
      const x = p.x + (-nz / l) * o, z = p.z + (nx / l) * o;
      if (wetDepth(sc, x, z) > WET_DEPTH && !covered(p.s)) { wet++; first ??= [x, z]; }
    }
  }
  if (wet) out.push({ check: 'R1', what: 'drive runs through water with no bridge, ford or culvert', detail: `${wet} samples, first at ${at(first![0], first![1])}` });
  for (const k of plan.structures) {
    if (!SPAN_KINDS.has(k.kind)) continue;
    for (const [s, name] of [[k.s0 - LAND_MARGIN, 'near'], [k.s1 + LAND_MARGIN, 'far']] as const) {
      if (s <= 0 || s >= plan.lengthU) continue;
      let j = 0; while (j + 1 < pts.length && pts[j].s < s) j++;
      const p = pts[j];
      if (wetDepth(sc, p.x, p.z) > WET_DEPTH) out.push({ check: 'R2', what: `${k.kind} ${name} end does not land on ground`, detail: `s ${k.s0.toFixed(1)}-${k.s1.toFixed(1)} end at ${at(p.x, p.z)}` });
    }
  }
  const gradeCap = 0.22;
  if (plan.maxGradePct / 100 > gradeCap && !plan.engineer) out.push({ check: 'R3', what: 'drive climbs past the hard grade', detail: `${plan.maxGradePct}% over the steepest stretch (phase ${plan.phase})` });
  const gaps = countyGapsFor(sc.parcel, sc.county);
  let cw = 0, cf: Pt | null = null;
  for (let z = -6; z <= 73; z += 0.25) {
    const x = sc.county.x(z);
    if (gaps.some(g => z >= g.z0 - 0.3 && z <= g.z1 + 0.3)) continue;
    for (const o of [-ROAD_W / 2, 0, ROAD_W / 2]) if (wetDepth(sc, x + o, z) > WET_DEPTH) { cw++; cf ??= [x + o, z]; }
  }
  if (cw) out.push({ check: 'R4', what: 'county road runs through water outside a bridged gap', detail: `${cw} samples, first at ${at(cf![0], cf![1])}` });
}

/** Buildings: porch / eaves reaching a neighbor, a footprint on a cliff, on the shore margin, within the road's own width. */
function buildingRows(sc: Scene, out: SweepRow[]): void {
  const { g, parcel } = sc;
  const surface = g.structures.filter(st => !st.unplaced && KIT[st.kind] && !isUnderground(KIT[st.kind]) && KIT[st.kind].level !== 'both');
  const county = countyLine(sc);
  const nm = (st: { kind: string; id: string }) => `${st.kind} ${st.id}`;
  const roofed = surface.filter(st => !GROUND.test(st.kind));
  for (const st of surface) {
    const def = KIT[st.kind], body = rectOf(st, false), full = rectOf(st);
    if (!GROUND.test(st.kind)) for (const o of roofed) {
      if (o === st) continue;
      const ob = rectOf(o, false);
      if (overlap(full, ob, 0.05) && !overlap(body, ob, 0.05)) out.push({ check: 'B1', what: 'porch or front of a building reaches a neighbor', detail: `${nm(st)} into ${nm(o)} near ${at(st.x, st.z)}` });
    }
    if (!def.climbs && !def.waterside && !def.stilts) {
      // the steepest grade between neighbors 0.1 u apart inside the body (the final ground, pads in): a bluff face under the floor, not the bank beyond the pad
      let worst = 0, w: Pt = [0, 0];
      const nx = Math.max(2, Math.ceil((body.x1 - body.x0) / 0.1)), nz = Math.max(2, Math.ceil((body.z1 - body.z0) / 0.1));
      for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
        const x = body.x0 + (body.x1 - body.x0) * i / nx, z = body.z0 + (body.z1 - body.z0) * j / nz, h0 = parcel.height(x, z);
        const s = Math.max(i < nx ? Math.abs(parcel.height(x + (body.x1 - body.x0) / nx, z) - h0) / ((body.x1 - body.x0) / nx) : 0, j < nz ? Math.abs(parcel.height(x, z + (body.z1 - body.z0) / nz) - h0) / ((body.z1 - body.z0) / nz) : 0);
        if (s > worst) { worst = s; w = [x, z]; }
      }
      if (worst > 1.2) out.push({ check: 'B2', what: 'building footprint on a cliff', detail: `${nm(st)} slope ${(worst * 100).toFixed(0)}% near ${at(w[0], w[1])}` });
    }
    if (!GROUND.test(st.kind) && !WET_OK.has(st.kind) && !def.waterside) {
      let near = false;
      for (const [x, z] of samples(grow(body, 0.15), 8)) if (wetDepth(sc, x, z) > WET_DEPTH) { near = true; break; }
      if (near) out.push({ check: 'B3', what: 'building within 0.15 u of open water (the bank under its apron)', detail: `${nm(st)} at ${at(st.x, st.z)}` });
    }
    if (!ON_DRIVE_OK.has(st.kind) && !def.climbs) {
      const r = GROUND.test(st.kind) && !CROP.test(st.kind) ? full : body;
      let d = Infinity, dc = Infinity;
      for (const [x, z] of samples(r, 10)) { if (!inShell(st, x, z)) continue; d = Math.min(d, distToLine(sc.access.drive, x, z) - DRIVE_W / 2); dc = Math.min(dc, distToLine(county, x, z) - ROAD_W / 2); }
      if (d < -0.0001) out.push({ check: 'B4', what: 'drive surface under a structure', detail: `${nm(st)} by ${(-d).toFixed(2)} u near ${at(st.x, st.z)}` });
      if (dc < -0.0001) out.push({ check: 'B4', what: 'county road under a structure', detail: `${nm(st)} by ${(-dc).toFixed(2)} u near ${at(st.x, st.z)}` });
    }
  }
  for (const a of surface) if (CROP.test(a.kind)) for (const b of surface) {
    if (a === b || GROUND.test(b.kind)) continue;
    if (overlap(rectOf(a, false), rectOf(b, false), 0.05)) out.push({ check: 'B5', what: 'crop ground under a building', detail: `${nm(a)} and ${nm(b)}` });
  }
}

/** Walls, fences and moats through bodies; a moat run across a road with no gate (bridge) on it. */
function wallRows(sc: Scene, out: SweepRow[]): void {
  const { g } = sc;
  const surface = g.structures.filter(st => !st.unplaced && KIT[st.kind] && !isUnderground(KIT[st.kind]) && KIT[st.kind].level !== 'both' && !/^(gate|motor_court|vehicle_yard|watchtower|rise_|tower|bunker|dome|tunnel|well|reservoir|boat_dock|marina|pond|field|garden|orchard)/.test(st.kind));
  const county = countyLine(sc);
  for (const r of g.perimeter) {
    const d = PERIMETER[r.kind];
    if (r.hostId || r.pts.length < 2) continue;
    const moat = r.kind === 'moat' || r.kind === 'ditch' || r.kind === 'drain_channel';
    if (!(d.blocks.people >= 0.1) && !moat) continue;
    const segs: Array<[Pt, Pt]> = moat ? r.pts.slice(1).map((p, i) => [r.pts[i], p] as [Pt, Pt]) : solidSegments(r);
    let hit: string | null = null, hitAt: Pt = [0, 0];
    for (const [a, b] of segs) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.15));
      for (let k = 0; k <= n && !hit; k++) {
        const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
        for (const st of surface) if (inRect(rectOf(st, false), x, z, moat ? 0.1 : 0)) { hit = st.kind; hitAt = [x, z]; break; }
      }
      if (hit) break;
    }
    if (hit) out.push({ check: 'W1', what: `${r.kind} through a ${hit}`, detail: `${r.id} at ${at(hitAt[0], hitAt[1])}` });
    if (moat) {
      let acc = 0, across: Pt | null = null;
      for (let i = 1; i < r.pts.length && !across; i++) {
        const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.2));
        for (let k = 0; k <= n; k++) {
          const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n, s = acc + L * k / n;
          if (distToLine(sc.access.drive, x, z) < DRIVE_W / 2 + 0.1 || distToLine(county, x, z) < ROAD_W / 2 + 0.1) {
            if (!r.gates.some(gt => Math.abs(gt.at - s) <= gt.w / 2 + 0.3)) { across = [x, z]; break; }
          }
        }
        acc += L;
      }
      if (across) out.push({ check: 'W2', what: `${r.kind} across a road with no crossing`, detail: `${r.id} at ${at(across[0], across[1])}` });
    }
  }
}

/** The scene's own tree plan against fields, beds, orchards, water and the county road (buildings and the drive are the plan's own keep-clear). */
function treeRows(sc: Scene, out: SweepRow[]): void {
  const { g, parcel } = sc;
  const surface = g.structures.filter(st => !st.unplaced && KIT[st.kind] && !isUnderground(KIT[st.kind]));
  const crops = surface.filter(st => CROP.test(st.kind)).map(st => rectOf(st, false));
  const bodies = surface.filter(st => !GROUND.test(st.kind)).map(st => rectOf(st));
  const blocked = (x: number, z: number) => bodies.some(r => inRect(r, x, z, 0.6)) || Math.hypot(x - sc.camp.x, z - sc.camp.z) < 1.7 || distToLine(sc.access.drive, x, z) < DRIVE_W / 2 + 0.5;
  const trees = planParcelTrees(parcel, { margin: 8, density: 1, blocked });
  const county = countyLine(sc);
  let nCrop = 0, nWet = 0, nRoad = 0, ex = '', ew = '', er = '';
  for (const t of trees) {
    if (crops.some(c => inRect(c, t.x, t.z))) { nCrop++; ex ||= `${t.kind} at ${at(t.x, t.z)}`; }
    if (wetDepth(sc, t.x, t.z) > WET_DEPTH) { nWet++; ew ||= `${t.kind} at ${at(t.x, t.z)}`; }
    if (distToLine(county, t.x, t.z) < ROAD_W / 2) { nRoad++; er ||= `${t.kind} at ${at(t.x, t.z)}`; }
  }
  if (nCrop) out.push({ check: 'T1', what: 'tree growing inside a field, bed or orchard block', detail: `${nCrop}, first ${ex}` });
  if (nWet) out.push({ check: 'T2', what: 'tree standing in open water', detail: `${nWet}, first ${ew}` });
  if (nRoad) out.push({ check: 'T3', what: 'tree on the county road', detail: `${nRoad}, first ${er}` });
}

const BORE = /tunnel/;

/** Retaining walls on roads and in water; piers on the shore; domes' graded pads; tunnel portals; neighbors' yards (Place 106). */
function worksRows(sc: Scene, out: SweepRow[]): void {
  const { g } = sc;
  const county = countyLine(sc);
  const nm = (st: { kind: string; id: string }) => `${st.kind} ${st.id}`;
  // retaining walls: the slab of every walled pad (the plan the world draws) on the drive or the county road, or standing in open water
  for (const [id, sp] of sc.pads) {
    const w = sp.wall;
    if (!w || !w.runs.length) continue;
    const r = grow(w.rect, 0.1), nx = Math.min(60, Math.ceil((r.x1 - r.x0) / 0.15)), nz = Math.min(60, Math.ceil((r.z1 - r.z0) / 0.15));
    let road: Pt | null = null, wet: Pt | null = null;
    for (let i = 0; i <= nx && !(road && wet); i++) for (let j = 0; j <= nz; j++) {
      const x = r.x0 + (r.x1 - r.x0) * i / nx, z = r.z0 + (r.z1 - r.z0) * j / nz;
      if (wallAt(w, x, z, 0) < RW.MIN_H) continue;
      if (!road && (distToLine(sc.access.drive, x, z) < DRIVE_W / 2 || distToLine(county, x, z) < ROAD_W / 2)) road = [x, z];
      if (!wet && wetDepth(sc, x, z) > WET_DEPTH) wet = [x, z];
    }
    const who = g.structures.find(st => st.id === id);
    if (road) out.push({ check: 'RW1', what: 'retaining wall stands on a road', detail: `${who ? nm(who) : id} near ${at(road[0], road[1])}` });
    if (wet) out.push({ check: 'RW2', what: 'retaining wall stands in open water', detail: `${who ? nm(who) : id} near ${at(wet[0], wet[1])}` });
  }
  // piers: part of the deck over water and the landward end on dry ground
  for (const st of g.structures) {
    const def = KIT[st.kind];
    if (st.unplaced || !def?.waterside) continue;
    const body = rectOf(st, false);
    let wetN = 0, n = 0;
    for (const [x, z] of samples(body, 8)) { n++; if (sc.parcel.isCreek(x, z)) wetN++; }   // (the site's own wet test: the creek, the lot's lake and the region's water)
    let shore = false;
    for (const [x, z] of samples(grow(body, 1.0), 12)) if (!inRect(body, x, z) && !sc.parcel.isCreek(x, z)) { shore = true; break; }
    if (wetN === 0) out.push({ check: 'D1', what: 'pier stands on dry land', detail: `${nm(st)} at ${at(st.x, st.z)}` });
    else if (!shore) out.push({ check: 'D2', what: 'pier does not reach the shore', detail: `${nm(st)} at ${at(st.x, st.z)} (${wetN}/${n} wet)` });
  }
  // domes: the graded pad (with the plant yard's ring) off water, roads and other roofed buildings
  const roofed = g.structures.filter(st => !st.unplaced && KIT[st.kind] && !GROUND.test(st.kind) && !isUnderground(KIT[st.kind]) && !/^dome_/.test(st.kind));
  for (const st of g.structures) {
    if (st.unplaced || !/^dome_/.test(st.kind)) continue;
    const pad = sc.pads.get(st.id)?.pad;
    if (!pad) continue;
    const r: Rect = { x0: pad.x0, z0: pad.z0, x1: pad.x1, z1: pad.z1 };
    let wet: Pt | null = null, road: Pt | null = null;
    for (const [x, z] of samples(r, 12)) { if (!wet && wetDepth(sc, x, z) > WET_DEPTH) wet = [x, z]; if (!road && (distToLine(sc.access.drive, x, z) < DRIVE_W / 2 || distToLine(county, x, z) < ROAD_W / 2)) road = [x, z]; }
    if (wet) out.push({ check: 'DM1', what: 'dome pad stands in open water', detail: `${nm(st)} near ${at(wet[0], wet[1])}` });
    if (road) out.push({ check: 'DM2', what: 'dome pad stands on a road', detail: `${nm(st)} near ${at(road[0], road[1])}` });
    for (const o of roofed) if (overlap(r, rectOf(o, false), 0.05)) out.push({ check: 'DM3', what: 'dome pad runs under a building', detail: `${nm(st)} and ${nm(o)}` });
  }
  // tunnel portals: the two ends of a bore, in water, inside a building, on a road
  const bodies = g.structures.filter(st => !st.unplaced && KIT[st.kind] && !GROUND.test(st.kind) && !isUnderground(KIT[st.kind])).map(st => ({ st, r: rectOf(st, false) }));
  for (const run of g.perimeter) {
    if (!BORE.test(run.kind) || run.pts.length < 2) continue;
    for (const [i, p] of [[0, run.pts[0]], [1, run.pts[run.pts.length - 1]]] as const) {
      if (wetDepth(sc, p[0], p[1]) > WET_DEPTH) out.push({ check: 'TP1', what: 'tunnel portal stands in open water', detail: `${run.kind} ${run.id} end ${i} at ${at(p[0], p[1])}` });
      const b = bodies.find(o => inRect(o.r, p[0], p[1], 0.05));
      if (b) out.push({ check: 'TP2', what: 'tunnel portal stands in a building', detail: `${run.kind} ${run.id} end ${i} in ${nm(b.st)}` });
      if (distToLine(sc.access.drive, p[0], p[1]) < DRIVE_W / 2 || distToLine(county, p[0], p[1]) < ROAD_W / 2) out.push({ check: 'TP3', what: 'tunnel portal opens on a road surface', detail: `${run.kind} ${run.id} end ${i} at ${at(p[0], p[1])}` });
    }
  }
  // neighbors: a farmstead's yard (about 22 u across) clear of the player's lot, the county road and open water
  for (const f of planNeighbors(sc.parcel, 3, z => sc.county.x(z), sc.county.side)) {
    const yard: Rect = { x0: f.x - 11, z0: f.z - 11, x1: f.x + 11, z1: f.z + 11 };
    for (const [x, z] of samples(yard, 8)) {
      if (x > 0 && x < PARCEL_SIZE && z > 0 && z < PARCEL_SIZE && ownsAt(g, x, z)) { out.push({ check: 'N1', what: "neighbor's yard runs onto the player's land", detail: `farm at ${at(f.x, f.z)}, sample ${at(x, z)}` }); break; }
    }
    if (distToLine(county, f.x, f.z) < FARM_ROAD_CLEAR - 3) out.push({ check: 'N2', what: "neighbor's farmstead stands on the county road", detail: `farm at ${at(f.x, f.z)}` });
  }
}

/** Every sweep check on a scene whose compound is laid (call `gradeAll` first so the pads are in the ground). */
export function sweepScene(sc: Scene, opts: { trees?: boolean } = {}): SweepRow[] {
  const out: SweepRow[] = [];
  roadRows(sc, out);
  buildingRows(sc, out);
  wallRows(sc, out);
  worksRows(sc, out);
  if (opts.trees !== false) treeRows(sc, out);
  return out.filter(r => !SWEEP_OK.some(o => o.match.test(`${r.what} | ${r.detail}`)));
}
