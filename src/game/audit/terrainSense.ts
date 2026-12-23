/**
 * Terrain sense (docs/VISUAL_QA.md): read-only checks that what stands on a lot is PHYSICALLY POSSIBLE and MAKES SENSE for the ground under it.
 * Pure (no THREE, no GPU): they read a `Scene` from sim/sceneAudit.ts (the real parcel, road plan, graded pads, placed structures and wall runs).
 * sceneProblems() already covers water, off-lot, buried / hovering pads, doors onto cliffs, fences through the creek and road cuts; this adds the rest of
 * the owner's list so the siting agent and the gate share one set of rules:
 *   - the pad's whole footprint edge meets the drawn ground (or a retaining wall stands there) within a small tolerance
 *   - the natural slope under the footprint is within the piece's tolerance
 *   - wall and fence runs follow the ground: no post in water, no span over a gully or a cliff face
 *   - the drive from the county road stays within the access grade, and every building is within reach of it
 *   - nothing under a cliff (a steep rise just uphill), nothing below the flood line next to the creek
 *   - solar arrays are not in the hill's winter-noon shade
 * Each returns { check, detail } lines; an empty list is a pass.
 */
import { creekDist, creekY } from '../../sim/creekLine';
import { KIT, footprint, type KitPieceDef } from '../buildkit/kit';
import { isUnderground } from '../buildkit/underground';
import { RW, wallAt } from '../../sim/retainPlan';
import { PERIMETER } from '../../sim/perimeter';
import { rectShade } from '../../sim/shade';
import { shadeSceneOf } from '../terrain/shadeScene';
import { gradeAll, type Scene } from '../../sim/sceneAudit';

export interface Sense { check: string; detail: string }

/** Pieces that stand on or in water, or are ground rather than a building, by design. */
const WET_OK = /^(boat_dock|marina|pond|reservoir|micro_hydro|aquaponics)/;
const FLAT_OK = /^(garden|field|orchard|terrace_|helipad|barnyard|solar_farm|equipment_yard|vehicle_yard|motor_court|dome_|bunker|root_cellar|well_|cistern|septic)/;

/** Tolerances (u; 1 u is 20 ft). */
export const SENSE = {
  /** The drawn ground against the pad level along the footprint edge (just outside it) when no retaining wall stands there: ground ABOVE the floor buries the wall (small tolerance, 3 ft); ground BELOW it is carried by the stem-wall footing (footing.ts) up to 10 ft, beyond which the house hovers. */
  EDGE_BURY: 0.15, EDGE_HOVER: 0.5,
  /** The steepest natural rise over run under a footprint, as a multiple of the piece's own maxSlope. */
  SLOPE_FACTOR: 1.6,
  /** The drive's steepest grade (rise over run) over a 0.5 u step: the county road bed audit holds 27 % on the steep lots, so beyond 30 % it is a wall, not a road. */
  DRIVE_GRADE: 0.3,
  /** A building's farthest reach from the drive or the yard (u; 20 u is 400 ft: a farm lane). */
  DRIVE_REACH: 22,
  /** A fence post spacing step (u) and the steepest ground step between neighbors, rise over run (a cliff face is steeper than 1). */
  RUN_STEP: 0.5, RUN_GRADE: 1.1,
  /** How far a straight span may stand over ground that dips under it (u: 0.6 is 12 ft of gully). */
  SPAN_DIP: 0.6,
  /** Under a cliff: ground rising this much (u) within CLIFF_REACH of the footprint at a slope over CLIFF_SLOPE. */
  CLIFF_RISE: 1.5, CLIFF_REACH: 3, CLIFF_SLOPE: 0.8,
  /** Flood line: the floor stands at least this far (u) above the creek's water level when it is within FLOOD_REACH of the channel. */
  FLOOD_FREEBOARD: 0.12, FLOOD_REACH: 4,
  /** Solar: more than this share of the array in the hill's winter-noon shade is a bad site. */
  SOLAR_SHADE: 0.6,
} as const;

const ring = (r: { x0: number; x1: number; z0: number; z1: number }, m: number, n = 6): Array<[number, number]> => {
  const o: Array<[number, number]> = [], x0 = r.x0 - m, x1 = r.x1 + m, z0 = r.z0 - m, z1 = r.z1 + m;
  for (let i = 0; i <= n; i++) { const t = i / n; o.push([x0 + (x1 - x0) * t, z0], [x0 + (x1 - x0) * t, z1], [x0, z0 + (z1 - z0) * t], [x1, z0 + (z1 - z0) * t]); }
  return o;
};
const surfaceDef = (d: KitPieceDef | undefined): d is KitPieceDef => !!d && !isUnderground(d) && d.level !== 'both' && d.level !== 'cover';

/** Every terrain-sense violation of a scene whose structures (and wall runs) are laid. */
export function terrainSense(sc: Scene): Sense[] {
  gradeAll(sc);
  const out: Sense[] = [], add = (check: string, detail: string) => out.push({ check, detail });
  const { g, parcel } = sc;
  const nat = (x: number, z: number) => parcel.natural(x, z).h;
  const seen = (x: number, z: number) => parcel.height(x, z);
  const named = (st: { kind: string; id: string; x: number; z: number }) => `${st.kind} ${st.id} at ${st.x.toFixed(1)}, ${st.z.toFixed(1)}`;
  const surface = g.structures.filter(st => !st.unplaced && surfaceDef(KIT[st.kind]));

  for (const st of surface) {
    const def = KIT[st.kind], fp = footprint(def, st.x, st.z, st.rot), sp = sc.pads.get(st.id);
    const wet = WET_OK.test(st.kind), flat = FLAT_OK.test(st.kind);
    // slope under the footprint (natural ground)
    if (!wet && !def.climbs && !def.stilts) {
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const h = nat(fp.x0 + (fp.x1 - fp.x0) * i / 4, fp.z0 + (fp.z1 - fp.z0) * j / 4); lo = Math.min(lo, h); hi = Math.max(hi, h); }
      const run = Math.max(fp.x1 - fp.x0, fp.z1 - fp.z0), slope = (hi - lo) / Math.max(run, 0.25);
      // (a graded pad with a retaining wall is how a steeper site is made level: only an un-walled pad has to meet the tolerance)
      if (!sp?.wall && slope > Math.max(def.maxSlope, 0.05) * SENSE.SLOPE_FACTOR) add('slope beyond the piece tolerance', `${named(st)}: ground ${(slope * 100).toFixed(0)} % under it, tolerance ${(def.maxSlope * 100).toFixed(0)} %`);
    }
    // the pad's footprint edge meets the drawn ground, or a retaining wall / foundation stands there
    if (sp?.pad && !def.stilts && !def.waterside && !def.climbs && !flat) {
      let bury = 0, hover = 0, at: [number, number] = [st.x, st.z];
      for (const [x, z] of ring(fp, 0.06)) {
        if (sp.wall && wallAt(sp.wall, x, z, 0.1) >= RW.MIN_H) continue;
        const d = seen(x, z) - sp.y;
        if (d > bury) { bury = d; at = [x, z]; }
        if (-d > hover) { hover = -d; at = [x, z]; }
      }
      if (bury > SENSE.EDGE_BURY) add('pad edge is buried (ground over the floor, no wall there)', `${named(st)}: ground ${(bury * 20).toFixed(1)} ft over the floor near ${at[0].toFixed(1)}, ${at[1].toFixed(1)}`);
      if (hover > SENSE.EDGE_HOVER) add('pad edge hovers (ground far under the floor, no wall there)', `${named(st)}: ground ${(hover * 20).toFixed(1)} ft under the floor near ${at[0].toFixed(1)}, ${at[1].toFixed(1)}`);
    }
    // nothing under a cliff: ground that climbs steeply just uphill of the footprint
    if (!wet && !def.waterside && !FLAT_OK.test(st.kind)) {
      const floor = sp?.y ?? seen(st.x, st.z);
      let rise = 0, at: [number, number] = [st.x, st.z];
      for (const m of [1, 2, SENSE.CLIFF_REACH]) for (const [x, z] of ring(fp, m, 5)) { const r = nat(x, z) - floor; if (r > rise && r / m > SENSE.CLIFF_SLOPE) { rise = r; at = [x, z]; } }
      if (rise > SENSE.CLIFF_RISE) add('stands under a cliff', `${named(st)}: ground rises ${(rise * 20).toFixed(0)} ft within ${SENSE.CLIFF_REACH * 20} ft near ${at[0].toFixed(1)}, ${at[1].toFixed(1)}`);
    }
    // the flood line: a floor near the channel stands above the creek's water level
    if (!wet && !def.waterside && !FLAT_OK.test(st.kind) && creekY(parcel.creek, st.x, st.z) > -40) {
      const dz = creekDist(parcel.creek, st.x, st.z) - parcel.creek.halfWidth;
      const floor = sp?.y ?? seen(st.x, st.z), water = creekY(parcel.creek, st.x, st.z);
      if (dz < SENSE.FLOOD_REACH && floor < water + SENSE.FLOOD_FREEBOARD) add('below the flood line', `${named(st)}: floor ${((floor - water) * 20).toFixed(1)} ft over the creek's water, ${Math.max(0, dz * 20).toFixed(0)} ft from the bank`);
    }
  }

  // wall and fence runs follow the ground
  for (const r of g.perimeter) {
    const def = PERIMETER[r.kind];
    if (!def || !(def.blocks.people >= 0.1) || def.walkway || r.kind === 'creek_bars' || /bridge|tunnel|moat|ditch|pipe|cable|drain|berm|underground/.test(r.kind)) continue;
    const pts = r.pts;
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, az] = pts[k], [bx, bz] = pts[k + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / SENSE.RUN_STEP));
      let prev = seen(ax, az), dip = 0, steep = 0, wetAt: [number, number] | null = null;
      const h0 = prev, h1 = seen(bx, bz);
      for (let i = 1; i <= n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, h = seen(x, z);
        if (Math.abs(h - prev) / (len / n) > SENSE.RUN_GRADE) steep++;
        dip = Math.max(dip, (h0 + (h1 - h0) * t) - h);
        if (!wetAt && parcel.isCreek(x, z) && creekY(parcel.creek, x, z) > -40 && h < creekY(parcel.creek, x, z) + 0.05) wetAt = [x, z];
        prev = h;
      }
      // (a gate gap is a deliberate opening; a creek crossing by bars / bridge is its own kind of run, skipped above)
      if (wetAt && !r.gates.length) add('wall or fence post in water', `${r.kind} ${r.id} near ${wetAt[0].toFixed(1)}, ${wetAt[1].toFixed(1)}`);
      if (steep > 0) add('wall or fence runs up a cliff face', `${r.kind} ${r.id} segment ${k}: ${steep} steps steeper than ${(SENSE.RUN_GRADE * 100).toFixed(0)} % near ${ax.toFixed(1)}, ${az.toFixed(1)}`);
      if (dip > SENSE.SPAN_DIP) add('wall or fence spans a gully', `${r.kind} ${r.id} segment ${k}: ground ${(dip * 20).toFixed(0)} ft under the straight line near ${ax.toFixed(1)}, ${az.toFixed(1)}`);
    }
  }

  // the drive: within the access grade from the county road, and every building within reach of it
  {
    const d = sc.access.drive;
    let worst = 0, at: [number, number] = [0, 0];
    for (let k = 0; k + 1 < d.length; k++) {
      const [ax, az] = d[k], [bx, bz] = d[k + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(len / 0.5));
      let prev = seen(ax, az);
      for (let i = 1; i <= n; i++) {
        const x = ax + (bx - ax) * i / n, z = az + (bz - az) * i / n, h = seen(x, z), gr = Math.abs(h - prev) / (len / n);
        // (where the drive crosses the creek channel it stands on a deck or a ford that the road works build, not on the cut bank the ground reads: sim/roadPlan.ts bridges it)
        const inChannel = creekY(parcel.creek, x, z) > -40 && creekDist(parcel.creek, x, z) < parcel.creek.halfWidth + 1.6;
        if (gr > worst && !inChannel) { worst = gr; at = [x, z]; }
        prev = h;
      }
    }
    if (worst > SENSE.DRIVE_GRADE) add('drive steeper than the access grade', `${(worst * 100).toFixed(0)} % near ${at[0].toFixed(1)}, ${at[1].toFixed(1)} (limit ${(SENSE.DRIVE_GRADE * 100).toFixed(0)} %)`);
    const pts: Array<[number, number]> = [...d, [sc.access.yard.x, sc.access.yard.z]];
    for (const st of surface) {
      if (/^(well_|septic|cistern|root_cellar|garden|field|orchard|solar_|bunker)/.test(st.kind)) continue;
      let best = Infinity;
      for (let k = 0; k + 1 < pts.length; k++) { const [ax, az] = pts[k], [bx, bz] = pts[k + 1], l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((st.x - ax) * (bx - ax) + (st.z - az) * (bz - az)) / l2)); best = Math.min(best, Math.hypot(st.x - (ax + (bx - ax) * t), st.z - (az + (bz - az) * t))); }
      if (best > SENSE.DRIVE_REACH) add('no drivable road within reach', `${named(st)}: ${(best * 20).toFixed(0)} ft from the drive`);
    }
  }

  // solar not in the hill's winter-noon shade
  const solars = surface.filter(st => /^solar_(array|farm)|garage_solar/.test(st.kind));
  if (solars.length) {
    const { sc: shade, own } = shadeSceneOf(g, seen, []);
    for (const st of solars) { const f = footprint(KIT[st.kind], st.x, st.z, st.rot, false), r = rectShade(shade, f, own.get(st.id)); if (r.pct > SENSE.SOLAR_SHADE * 100 && r.by === 'hill') add('solar in the hill\'s winter shade', `${named(st)}: ${r.pct.toFixed(0)} % shaded at noon on Dec 21 by the hill`); }
  }
  return out;
}
