/**
 * What a big dome's floor is dressed with between the buildings (pure; drawn by DomeInterior.ts): a gravel path from each airlock in toward a central plaza,
 * benches along the paths, a supply crate stack and a sign at each door, planters around the plaza and lamp posts at the plaza. Everything keeps clear of
 * the buildings, the plant machinery, the airlock lanes and the shell (`Obstacle` boxes in the dome's local frame: x = rho sin a, z = rho cos a, a from +z).
 * SCALE v2: a person is 0.28 tall, a path 0.3 wide (2 m), a bench seat 0.075 high.
 */
/** An axis-aligned box in the dome's local frame: center and half sizes (a round thing is a square of its radius). */
export interface Obstacle { x: number; z: number; hx: number; hz: number; /** A lived-in house: its lit windows throw a pool of light around it at night. */ home?: boolean; /** The height of its floor above the ground (the porch deck): its light pool lies there. */ y?: number }
export interface PathSeg { x: number; z: number; rot: number; len: number; /** Width: a footpath is PATH_W, the vehicle lane LANE_W. */ w?: number }
export interface Prop { x: number; z: number; rot: number }
export interface InteriorPlan {
  /** The arcology's control block (sim/dome/controlBlock.ts) in this frame: its pipes and manifold are drawn with the floor dressing, its paths are among `segs`. */
  control?: ControlBlockPlan;
  segs: PathSeg[]; /** Round slabs where a footpath bends or meets another one. */ joints: Array<{ x: number; z: number; r: number }>; benches: Prop[]; crates: Prop[]; planters: Prop[]; signs: Prop[]; lamps: Array<{ x: number; z: number }>;
  plaza: { x: number; z: number; r: number } | null;
  /** Pools of window light around the houses (center, radius). */
  glows: Array<{ x: number; z: number; r: number; y?: number; /** 'grow': the hydroponic bay's purple-white grow light (tinted pool). */ tint?: 'grow' }>;
  /** The arcology's in-dome hydroponic bay (domeHydroPlan.ts), when the floor has room for one. */
  hydro?: HydroPlan;
  /** The floors of the airlock chambers: the angle on the shell, the span of radii from the shell in to the inner door, half the width. */
  locks: Array<{ a: number; r0: number; r1: number; half: number }>;
}
export const PATH_W = 0.3, LANE_W = 0.55, BENCH = { len: 0.17, dep: 0.06, seat: 0.075, back: 0.15 }, CRATE = 0.07;
const STEP = 0.3;

const hash = (n: number): number => { let h = (n | 0) * 374761393 + 668265263; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

import { vestibuleOf } from '../../sim/dome/vestibule';
import { portVestibule } from '../../sim/dome/vehiclePort';
import type { DomeTier } from '../../sim/dome/tiers';
import { obstaclesOf, type ControlBlockPlan } from '../../sim/dome/controlBlock';
import { hydroPlan, type HydroPlan } from './domeHydroPlan';

export function interiorPlan(tier: string, r: number, angles: readonly number[], obstacles0: readonly Obstacle[], seed = 1, vehicles: readonly number[] = [], control: ControlBlockPlan | null = null): InteriorPlan {
  // the control block stands on the floor like any building: nothing else is set on it
  const obstacles: readonly Obstacle[] = control ? [...obstacles0, ...obstaclesOf(control)] : obstacles0;
  const out: InteriorPlan = { segs: [], joints: [], benches: [], crates: [], planters: [], signs: [], lamps: [], plaza: null, glows: [], locks: [] };
  for (const [list, v] of [[angles, vestibuleOf(tier as DomeTier, r)], [vehicles, portVestibule(tier as DomeTier, r)]] as const) if (v) for (const a of list) out.locks.push({ a, r0: r - v.len - 0.1, r1: r + 0.1, half: v.cw / 2 + v.t });
  if (tier !== 'glass' && tier !== 'arcology' && tier !== 'geodesic') return out;
  const nearLane = (x: number, z: number): boolean => vehicles.some(a => { const al = x * Math.sin(a) + z * Math.cos(a), ac = Math.abs(x * Math.cos(a) - z * Math.sin(a)); return al > r * 0.4 && ac < LANE_W / 2 + 0.45; });
  const free = (x: number, z: number, pad: number, inner = 0.9): boolean => Math.hypot(x, z) < r * inner && !nearLane(x, z) && !obstacles.some(o => Math.abs(x - o.x) < o.hx + pad && Math.abs(z - o.z) < o.hz + pad);
  // a lit house throws its light on the lawn around it: the pool is centered a little toward the middle of the dome, so the lit part lies where the ground shows
  // (centered on the house it hides under the floor; lying at porch height it washes the deck to white)
  for (const o of obstacles) if (o.home) { const m = Math.max(o.hx, o.hz), d = Math.hypot(o.x, o.z) || 1, off = Math.min(d, m + 0.4); out.glows.push({ x: o.x - o.x / d * off, z: o.z - o.z / d * off, r: m * 1.5 + 0.35 }); }
  // a lamp post by every lived-in house (on the side toward the middle of the dome, where its yard and porch usually lie)
  for (const o of obstacles) if (o.home) { const m = Math.max(o.hx, o.hz) + 0.3, d = Math.hypot(o.x, o.z) || 1; if (d > m) { const x = o.x - o.x / d * m, z = o.z - o.z / d * m; if (free(x, z, 0.05, 1)) out.lamps.push({ x, z }); } }
  const plazaR = Math.min(0.9, r * 0.11);
  const plazaOk = free(0, 0, plazaR + 0.25, 1);
  if (plazaOk) out.plaza = { x: 0, z: 0, r: plazaR };
  const rho0 = r * 0.86, rho1 = plazaOk ? plazaR : r * 0.12;
  // nothing on the floor stands inside an airlock's chamber or against its inner door: the chambers run in from the shell, so the floor's dressing stops short of them
  const personLen = vestibuleOf(tier as DomeTier, r).len, portLen = portVestibule(tier as DomeTier, r)?.len ?? 0;
  const innerOf = (len: number): number => r - len - 0.35;
  angles.forEach((a, ai) => {
    const inner = innerOf(personLen);
    const sx = Math.sin(a), sz = Math.cos(a), px = sz, pz = -sx;   // along (outward) and across
    // the path, in pieces of one step; a piece that would cross a building is left out (the path stops at its door and goes on after it)
    const n = Math.max(0, Math.floor((rho0 - rho1) / STEP));
    for (let i = 0; i < n; i++) {
      const rho = rho0 - (i + 0.5) * STEP;
      if (rho > Math.min(r * 0.88, inner)) continue;
      const x = sx * rho, z = sz * rho;
      if (free(x, z, PATH_W / 2 + 0.03) && free(sx * (rho + STEP / 2), sz * (rho + STEP / 2), PATH_W / 2) && free(sx * (rho - STEP / 2), sz * (rho - STEP / 2), PATH_W / 2)) out.segs.push({ x, z, rot: Math.atan2(sx, sz), len: STEP + 0.01 });
    }
    const onPath = (rho: number): boolean => out.segs.some(s => Math.hypot(s.x - sx * rho, s.z - sz * rho) < STEP * 0.6);
    // benches: every few steps, alternating sides, facing the path
    const bs = [0.74, 0.56, 0.4].map((f, k) => ({ rho: Math.min(r * f, inner - 0.1 - k * 0.0), side: (k + ai) % 2 ? 1 : -1 }));
    for (const b of bs) {
      if (!onPath(b.rho)) continue;
      const off = PATH_W / 2 + BENCH.dep / 2 + 0.06, x = sx * b.rho + px * off * b.side, z = sz * b.rho + pz * off * b.side;
      if (free(x, z, BENCH.len / 2 + 0.04)) {
        out.benches.push({ x, z, rot: Math.atan2(-b.side * sz, b.side * sx) });
        // a lamp post at every other bench, its pool of light reaching across the path
        if (out.lamps.length < 9 && (b.rho === bs[0].rho || b.rho === bs[2].rho)) out.lamps.push({ x: x + sx * 0.14, z: z + sz * 0.14 });
      }
    }
    // two lamp posts flank the inner door
    for (const side of [-1, 1]) { const x = sx * Math.min(r * 0.86, inner - 0.05) + px * 0.5 * side, z = sz * Math.min(r * 0.86, inner - 0.05) + pz * 0.5 * side; if (free(x, z, 0.05, 0.97)) out.lamps.push({ x, z }); }
    // the door: a crate stack off the lane (a supply drop), a sign on the other side
    const dr = Math.min(r * 0.82, inner - 0.15);
    for (const [side, kind] of [[1, 'crate'], [-1, 'sign']] as const) {
      const off = 0.62, x = sx * dr + px * off * side, z = sz * dr + pz * off * side;
      if (!free(x, z, 0.2, 0.95)) continue;
      (kind === 'crate' ? out.crates : out.signs).push({ x, z, rot: Math.atan2(sx, sz) + hash(seed + ai) * 0.3 });
    }
  });
  // a ring path around the middle of the dome, in pieces; the pieces a building or a spoke already covers are left out
  { const rr = r * 0.6, n = Math.floor(2 * Math.PI * rr / STEP);
    for (let i = 0; i < n; i++) {
      const a = (i + 0.5) * 2 * Math.PI / n, x = Math.sin(a) * rr, z = Math.cos(a) * rr, d = 2 * Math.PI / n * rr + 0.02;
      if (!free(x, z, PATH_W / 2 + 0.03)) continue;
      // where a spoke crosses, the ring leaves a gap (the spoke's own curbs run through, with no dark bar across the path)
      if (angles.some(an => Math.abs(Math.atan2(Math.sin(a - an), Math.cos(a - an))) * rr < PATH_W / 2 + d / 2 + 0.02)) continue;
      const a0 = i * 2 * Math.PI / n, a1 = (i + 1) * 2 * Math.PI / n;
      if (!free(Math.sin(a0) * rr, Math.cos(a0) * rr, PATH_W / 2) || !free(Math.sin(a1) * rr, Math.cos(a1) * rr, PATH_W / 2)) continue;
      out.segs.push({ x, z, rot: Math.atan2(Math.cos(a), -Math.sin(a)), len: d });
    }
    // benches on the ring, facing inward
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4 + 0.2, off = rr + PATH_W / 2 + BENCH.dep / 2 + 0.06, x = Math.sin(a) * off, z = Math.cos(a) * off;
      if (out.segs.some(s => Math.hypot(s.x - Math.sin(a) * rr, s.z - Math.cos(a) * rr) < STEP * 0.6) && free(x, z, BENCH.len / 2 + 0.04) && !angles.some(an => Math.abs(Math.atan2(Math.sin(a - an), Math.cos(a - an))) < 0.2)) { out.benches.push({ x, z, rot: Math.atan2(-Math.sin(a), -Math.cos(a)) }); if (i % 2 === 0 && out.lamps.length < 14) out.lamps.push({ x: x + Math.cos(a) * 0.16, z: z - Math.sin(a) * 0.16 }); }
    }
  }
  // the vehicle sally port: a paved lane from its inner door in to a parking pad (trucks stop on pavement, never on the lawn); nothing is set in its way
  for (const a of vehicles) {
    const sx = Math.sin(a), sz = Math.cos(a), r1 = r * 0.5;
    const vin = innerOf(portLen);
    for (let rho = Math.min(r * 0.86, vin); rho > r1; rho -= STEP) {
      const x = sx * (rho - STEP / 2), z = sz * (rho - STEP / 2);
      if (Math.hypot(x, z) >= r * 0.92 || obstacles.some(o => Math.abs(x - o.x) < o.hx + LANE_W / 2 + 0.03 && Math.abs(z - o.z) < o.hz + LANE_W / 2 + 0.03)) break;
      out.segs.push({ x, z, rot: Math.atan2(sx, sz), len: STEP + 0.01, w: LANE_W });
    }
    // lamp posts down both sides of the lane, every few steps, so the truck lane reads lit and clean at night
    const px = Math.cos(a), pz = -Math.sin(a);
    for (let rho = Math.min(r * 0.8, vin - 0.1), k = 0; rho > r1 && k < 6; rho -= STEP * 3, k++) for (const side of [-1, 1]) {
      const x = sx * rho + px * 0.75 * side, z = sz * rho + pz * 0.75 * side;      // (beside the poured lane and its pad, never on them)
      if (Math.hypot(x, z) < r * 0.93 && !obstacles.some(o => Math.abs(x - o.x) < o.hx + 0.05 && Math.abs(z - o.z) < o.hz + 0.05)) out.lamps.push({ x, z });
    }
  }
  // the control block: footpaths from the yard's service airlock in to the ring path and from the ring path to its door, lamp posts at the door and the manifold, pools of light
  if (control) {
    out.control = control;
    for (const pl of control.paths) for (let i = 1; i < pl.length; i++) {
      const [ax, az] = pl[i - 1], [bx, bz] = pl[i], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / STEP));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (!nearLane(x, z) && !obstacles0.some(o => Math.abs(x - o.x) < o.hx + PATH_W / 2 && Math.abs(z - o.z) < o.hz + PATH_W / 2)) out.segs.push({ x, z, rot: Math.atan2(bx - ax, bz - az), len: L / n + 0.01 }); }
    }
    for (const pl of control.paths) for (const [x, z] of pl.slice(1)) {
      if (out.joints.some(j => Math.hypot(j.x - x, j.z - z) < PATH_W / 2) || !out.segs.some(s => Math.hypot(s.x - x, s.z - z) < STEP * 0.75)) continue;
      out.joints.push({ x, z, r: PATH_W / 2 + 0.017 });
    }
    const [dx, dz] = control.landing, ux = Math.sin(control.yaw + Math.PI), uz = Math.cos(control.yaw + Math.PI), lx = Math.cos(control.yaw), lz = -Math.sin(control.yaw);
    for (const sd of [-1, 1]) out.lamps.push({ x: dx + lx * 0.5 * sd - ux * 0.0, z: dz + lz * 0.5 * sd });
    out.lamps.push({ x: control.manifold[0] - control.yardDoor[0] * 0.02 + 0, z: control.manifold[1] });
    out.glows.push({ x: dx - ux * 0.15, z: dz - uz * 0.15, r: 1.5 }, { x: control.manifold[0], z: control.manifold[1], r: 0.9 });
    void ux; void uz;
  }
  if (out.plaza) {
    const k = 6, pr = out.plaza.r + 0.2;
    for (let i = 0; i < k; i++) {
      const a = (i + 0.5) * Math.PI * 2 / k, x = Math.sin(a) * pr, z = Math.cos(a) * pr;
      if (angles.some(an => Math.abs(Math.atan2(Math.sin(a - an), Math.cos(a - an))) < 0.32)) continue;   // keep the paths' mouths open
      if (free(x, z, 0.1, 1)) out.planters.push({ x, z, rot: a });
    }
    for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5, x = Math.sin(a) * (out.plaza.r + 0.02), z = Math.cos(a) * (out.plaza.r + 0.02); if (free(x, z, 0.05, 1)) out.lamps.push({ x, z }); }
  }
  // the arcology's hydroponic bay: the last thing set on the floor, in the first free patch clear of every building, path, bench, crate, sign, planter and lamp
  if (tier === 'arcology') {
    const near = (x: number, z: number, pad: number): boolean =>
      out.segs.some(s => Math.hypot(s.x - x, s.z - z) < (s.w ?? PATH_W) / 2 + s.len / 2 + pad)
      || [...out.benches, ...out.crates, ...out.signs, ...out.planters, ...out.lamps].some(q => Math.hypot(q.x - x, q.z - z) < 0.14 + pad)
      || (out.plaza !== null && Math.hypot(out.plaza.x - x, out.plaza.z - z) < out.plaza.r + 0.1 + pad);
    const hy = hydroPlan(r, (x, z) => free(x, z, 0.05, 0.9) && !near(x, z, 0.04), seed);
    if (hy) { out.hydro = hy; out.glows.push(...hy.glows); }
  }
  return out;
}


/** How far off a slab, a curb or a prop's foot a leaf stays (u, 14 in): a plant is about this wide, so none hangs over the paving. */
export const PLANT_CLEAR = 0.06;
/** A planted border: it starts this far off the curb (a mown edge) and is this deep (u, 1 ft and 5 ft). */
export const BED = { off: 0.1, deep: 0.26 } as const;

/** What the floor plan leaves for plants, read by the ground cover (dome's own frame). */
export interface PlantRoom {
  /** Nothing hard within `pad` of the point: no path, plaza, lane, bench, crate, sign, planter, lamp, airlock floor, control block, pipe run or grow hall. */
  free(x: number, z: number, pad?: number): boolean;
  /** Where the point lies across a planted border beside a footpath or round the plaza: 0 at the front edge, 1 at the back; -1 on open lawn. */
  bed(x: number, z: number): number;
}

/** Distance from a point to a turned box (0 inside). */
export const boxOff = (x: number, z: number, b: { x: number; z: number; rot: number }, across: number, along: number): number => {
  const dx = x - b.x, dz = z - b.z, s = Math.sin(b.rot), c = Math.cos(b.rot);
  return Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - across), Math.max(0, Math.abs(dx * s + dz * c) - along));
};

/** Pure. The borders come in drifts (`BED_DRIFT`), so a path runs through open lawn between them and its mouths stay clear. */
export function plantRoom(plan: InteriorPlan): PlantRoom {
  const cb = plan.control, blocks = cb ? obstaclesOf(cb) : [], hy = plan.hydro;
  const pipes = cb ? cb.pipes.flatMap(p => p.pts.slice(1).map((q, i) => ({ x: (q[0] + p.pts[i][0]) / 2, z: (q[1] + p.pts[i][1]) / 2, rot: Math.atan2(q[0] - p.pts[i][0], q[1] - p.pts[i][1]), len: Math.hypot(q[0] - p.pts[i][0], q[1] - p.pts[i][1]) }))) : [];
  /** Distance to the nearest walked surface: a footpath, the vehicle lane, the plaza. */
  const paved = (x: number, z: number): number => {
    let d = plan.plaza ? Math.hypot(x - plan.plaza.x, z - plan.plaza.z) - plan.plaza.r - 0.03 : Infinity;
    for (const s of plan.segs) if (Math.abs(s.x - x) < 1 && Math.abs(s.z - z) < 1) d = Math.min(d, boxOff(x, z, s, (s.w ?? PATH_W) / 2 + 0.017, s.len / 2));
    for (const j of plan.joints) d = Math.min(d, Math.hypot(x - j.x, z - j.z) - j.r);
    return d;
  };
  const free = (x: number, z: number, pad = PLANT_CLEAR): boolean => {
    if (paved(x, z) < pad) return false;
    for (const l of plan.locks) { const al = x * Math.sin(l.a) + z * Math.cos(l.a), ac = Math.abs(x * Math.cos(l.a) - z * Math.sin(l.a)); if (al > l.r0 - pad && al < l.r1 + pad && ac < l.half + pad) return false; }
    if (plan.benches.some(b => boxOff(x, z, b, BENCH.len / 2, BENCH.dep / 2) < pad) || plan.planters.some(b => boxOff(x, z, b, 0.09, 0.045) < pad)) return false;
    if (plan.crates.some(b => boxOff(x, z, b, CRATE * 1.7, CRATE * 0.6) < pad) || [...plan.signs, ...plan.lamps].some(b => Math.hypot(b.x - x, b.z - z) < 0.04 + pad)) return false;
    if (cb && (blocks.some(o => Math.abs(x - o.x) < o.hx + pad && Math.abs(z - o.z) < o.hz + pad) || boxOff(x, z, { x: cb.manifold[0], z: cb.manifold[1], rot: 0 }, 0.25, 0.25) < pad || pipes.some(p => boxOff(x, z, p, 0.09, p.len / 2) < pad))) return false;
    return !(hy && Math.abs((x - hy.x) * Math.cos(hy.rot) - (z - hy.z) * Math.sin(hy.rot)) < hy.hx + pad && Math.abs((x - hy.x) * Math.sin(hy.rot) + (z - hy.z) * Math.cos(hy.rot)) < hy.hz + pad);
  };
  const bed = (x: number, z: number): number => {
    const t = (paved(x, z) - BED.off) / BED.deep;
    if (t < 0 || t > 1 || drift(x, z) < BED_DRIFT) return -1;
    return plan.segs.some(s => s.w && s.w >= LANE_W && Math.hypot(s.x - x, s.z - z) < 1) ? -1 : t;   // (no border along the truck lane)
  };
  return { free, bed };
}
/** (under half the paths' length carries a border) */
const BED_DRIFT = 0.45;

/**
 * The stretch of a path piece's curb (side `k`, -1 or 1) that is not in the way of another path or a joint slab, along the piece from its middle; null when none is. Curbs ran
 * straight across every bend and crossing, and stood up as broken corners there.
 */
export function curbSpan(plan: Pick<InteriorPlan, 'segs' | 'joints'>, i: number, k: number): { mid: number; len: number } | null {
  const s = plan.segs[i], u = k * ((s.w ?? PATH_W) / 2 + 0.006), sn = Math.sin(s.rot), c = Math.cos(s.rot), N = 6;
  let a = -1, b = -1;
  for (let q = 0; q < N; q++) {
    const v = ((q + 0.5) / N - 0.5) * s.len, x = s.x + c * u + sn * v, z = s.z - sn * u + c * v;
    const open = !plan.joints.some(j => Math.hypot(j.x - x, j.z - z) < j.r) && !plan.segs.some((o, n) => n !== i && Math.abs(o.x - x) < 0.6 && Math.abs(o.z - z) < 0.6 && boxOff(x, z, o, (o.w ?? PATH_W) / 2 - 0.004, o.len / 2) === 0);
    if (open) { if (a < 0) a = q; b = q; }
  }
  return a < 0 ? null : { mid: ((a + b + 1) / 2 / N - 0.5) * s.len, len: (b - a + 1) / N * s.len };
}
/** Smooth 0..1 noise about 1.4 u a cell: where along a path a border runs. */
function drift(x: number, z: number): number {
  const u = x / 1.4, v = z / 1.4, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b), h = (p: number, q: number): number => hash(p * 7919 + q * 104729 + 17);
  return (h(i, j) * (1 - sa) + h(i + 1, j) * sa) * (1 - sb) + (h(i, j + 1) * (1 - sa) + h(i + 1, j + 1) * sa) * sb;
}
