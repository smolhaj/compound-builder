/**
 * Dry-stack retaining walls, drawn (sim/retainPlan.ts is the plan). Each graded pad with a wall gets one merged mesh: courses of fieldstone laid in a
 * running bond with a batter (the face leans back), lower courses greener, a flat coping on top, a weep-hole every couple of metres at the foot, and a flight
 * of steps set through the wall where the plan has one (the cheeks are the wall's ends). A wall rises with the foundation work on its building. Two
 * levels of detail per wall (stones near; a battered slab with the same stair far) swap by distance; one draw call per wall, vertex colours, no textures.
 * Sizes are in world units (1 u = 6 m): courses 33 cm, stones 60-130 cm, coping 8 cm.
 */
import { registerNightDim } from '../buildkit/nightDim';
import { addNightFill } from '../../engine/world/materials/nightFill';
import { VEG_NIGHT } from '../../engine/world/trees/treeGeometry';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Quality } from '../../engine/world/WorldScene';
import { mulberry32 } from '../../sim/rng';
import { compactGeometry } from '../../engine/world/geometry/compactGeometry';
import { RW, blocksWalk, inStair, wallStretches, type PadPlan, type WallRun, type WallStair } from '../../sim/retainPlan';

type Ground = (x: number, z: number) => number;

/** Tangent of each side (clockwise seen from above) and its outward normal (the same as sim/retainPlan). */
const TAN: ReadonlyArray<readonly [number, number]> = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const NOR: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

const DEPTH = 0.11;         // a stone is 66 cm into the wall
const COURSE = 0.055;       // 33 cm
const EMBED = 0.03;         // the footing is bedded below the ground
const BATTER = 0.14;        // the face leans back 1 : 7
const COPING_T = 0.014;
/** Where the back of a fill wall's stones ends (u out from the pad's edge): behind the leaning top course, so every upper course sits on the one below and none hangs behind it over the pad's edge (which the ground mesh rounds off). */
const fillBack = (hMax: number): number => RW.SKIRT - DEPTH - (hMax + 0.3) * BATTER - 0.005;
/** The same for a cut wall: its stones end behind the leaning top course, in the hill (u into it from the pad's edge). */
const cutBack = (hMax: number): number => DEPTH + (hMax + 0.3) * BATTER + 0.005;
const FOOT_OUT = 0.08;      // the footing reaches this far past the face (u, 48 cm): the ground there sets how low a fill wall is footed

/** A colored box of a wall: its center, size and turn. `drop`: the faces the far wall leaves out because they never show (`FACE`). */
export interface Block { cx: number; cy: number; cz: number; sx: number; sy: number; sz: number; yaw: number; c: THREE.Color; drop: readonly number[] }
/** A box's faces in `BoxGeometry`'s order: along the wall (+x the way its samples run), up, down, into the pad, out of it. */
const FACE = { ALONG: 0, BACK_ALONG: 1, TOP: 2, FOOT: 3, IN: 4, OUT: 5 } as const;
/** Leave faces out of a fresh box. */
function dropFaces(g: THREE.BoxGeometry, drop: readonly number[]): void {
  if (drop.length) g.setIndex(Array.from(g.index!.array).filter((_, i) => !drop.includes(Math.floor(i / 6))));
}
type Part = Block | THREE.BufferGeometry;

function box(parts: Part[], cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, yaw: number, c: THREE.Color, drop: readonly number[] = []): void {
  parts.push({ cx, cy, cz, sx, sy, sz, yaw, c, drop });
}

/** The box as merged-mesh geometry (the far wall; the near one is drawn as instances: `wallMeshes`). */
function boxGeometry(b: Block): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(b.sx, b.sy, b.sz);
  dropFaces(g, b.drop);
  g.rotateY(b.yaw).translate(b.cx, b.cy, b.cz);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) b.c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  const ng = g.toNonIndexed();
  g.dispose();
  return ng;
}

/** The exclusion along a run's side where a stair is set through it: [s0, s1]. */
function stairGaps(run: WallRun, stairs: readonly WallStair[]): Array<[number, number]> {
  const [tx, tz] = TAN[run.side], [px, pz] = run.pts[0], hw = RW.STAIR_W / 2 + RW.CHEEK + 0.004;
  const out: Array<[number, number]> = [];
  for (const s of stairs) {
    if (s.side !== run.side) continue;
    const sc = (s.x - px) * tx + (s.z - pz) * tz;
    out.push([sc - hw, sc + hw]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/**
 * How much lighter the wall stone is than its first draw (which rendered black in any shade: a face in the lee of the sun is lit by the sky alone, and
 * stone at 10 % lightness gives a hole under the sunlit coping that reads as the shadow of a slab hovering over the ground). Lifted so a shaded face
 * shows its courses, still darker than the coping.
 */
const LIFT = 1.75;
const stone = (r: () => number, low: number): THREE.Color => {
  const c = stoneBase(r, low);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // greener and a little richer than the first warm gray: in full sun the lifted stone read pale gray beside a dark cabin and a green hill
  return c.setHSL(hsl.h + 0.035, Math.min(0.4, hsl.s * 1.35 + 0.02), Math.min(0.5, hsl.l * LIFT));
};
/**
 * One coping slab, stair tread or landing flag. They were one flat gray (hsl .09 .05 .27, the coping's) on every step: planks on the slope, and at night, lit square from above by the
 * moon, the brightest thing on the ground. Now a quarried-stone mix (warm sandstone, gray granite, a worn pale flag, a damp mossy one, a rust-stained one), a little darker
 * than the coping and each with its own value, so a flight reads as laid stone and sits with the wall's own face at night.
 */
export function treadColor(r: () => number): THREE.Color {
  // one draw from the wall's stream (as the flat gray took), so the stone sizes and cuts that follow are the ones they were; the rest is hashed out of it
  const u = r(), f = (k: number): number => { const s = Math.sin(u * 12345.678 + k * 78.233) * 43758.5453; return s - Math.floor(s); };
  const t = u, c = new THREE.Color();
  if (t < 0.18) c.setHSL(0.2 + 0.04 * f(1), 0.14 + 0.08 * f(2), 0.11 + 0.04 * f(3));                 // damp, mossy
  else if (t < 0.34) c.setHSL(0.05 + 0.02 * f(1), 0.2 + 0.1 * f(2), 0.14 + 0.05 * f(3));             // rust-stained
  else if (t < 0.62) c.setHSL(0.09 + 0.02 * f(1), 0.14 + 0.08 * f(2), 0.17 + 0.06 * f(3));           // warm sandstone
  else if (t < 0.88) c.setHSL(0.1 + 0.05 * f(1), 0.04 + 0.05 * f(2), 0.15 + 0.07 * f(3));            // gray granite
  else c.setHSL(0.1, 0.05, 0.22 + 0.04 * f(3));                                                      // a worn pale flag
  return c;
}
const stoneBase = (r: () => number, low: number): THREE.Color => {
  const c = new THREE.Color();
  // warm gray-buff fieldstone; the foot is darker and greener (damp, moss), now and then a rust-stained or pale block
  const mossy = low > 0 && r() < 0.35 * low;
  const t = r();
  if (mossy) c.setHSL(0.2 + 0.05 * r(), 0.14 + 0.1 * r(), 0.08 + 0.04 * r());
  else if (t < 0.12) c.setHSL(0.06 + 0.03 * r(), 0.22 + 0.08 * r(), 0.11 + 0.05 * r());
  else if (t < 0.25) c.setHSL(0.1, 0.06, 0.19 + 0.05 * r());
  else c.setHSL(0.07 + 0.04 * r(), 0.09 + 0.09 * r(), 0.09 + 0.11 * r() - 0.04 * low);
  return c;
};


/** The flight of steps through a wall, in boxes (treads, risers, cheeks). */
function stairParts(parts: Part[], s: WallStair, ground: Ground, r: () => number): void {
  const yaw = Math.atan2(-s.dz, s.dx), px = -s.dz, pz = s.dx, W = RW.STAIR_W, n = s.steps, rise = (s.topY - s.footY) / n;
  for (let k = 1; k <= n; k++) {
    const d0 = k === n ? 0 : RW.SKIRT + (n - k) * RW.RUN, d1 = RW.SKIRT + (n - k + 1) * RW.RUN, dm = (d0 + d1) / 2, ld = d1 - d0;
    const T = s.topY - (n - k) * rise, cx = s.x + s.dx * dm, cz = s.z + s.dz * dm;
    // the lowest ground under the block, its cheeks and the step's whole run (a slope can drop away between the middle and either end or side)
    let gy = Infinity;
    for (const dd of [d0, dm, d1]) for (const lat of [-W / 2 - RW.CHEEK, -W / 2, 0, W / 2, W / 2 + RW.CHEEK]) gy = Math.min(gy, ground(s.x + s.dx * dd + px * lat, s.z + s.dz * dd + pz * lat));
    const low = Math.min(gy, T - 0.03) - 0.03;
    // riser block, the tread slab on it, a cheek stone at each side stepping up with the flight
    box(parts, cx, (low + T - 0.016) / 2, cz, ld, T - 0.016 - low, W - 0.012, yaw, stone(r, 0.6));
    box(parts, cx, T - 0.008, cz, ld + 0.008, 0.016, W, yaw, treadColor(r));
    for (const sg of [-1, 1]) box(parts, cx + px * sg * (W / 2 + RW.CHEEK / 2), (low + T + 0.03) / 2, cz + pz * sg * (W / 2 + RW.CHEEK / 2), ld, T + 0.03 - low, RW.CHEEK, yaw, stone(r, 0.3));
  }
}

/**
 * The flagstone landing of a cut stair: from the foot of the flight on across the flat apron to the building's edge (the porch or the door sill), so the steps meet
 * the house and not a stretch of bare grass. Laid on the pad's own level (the apron is graded flat), a hand thick and bedded 4 cm in.
 */
function landingParts(parts: Part[], s: WallStair, r: () => number): void {
  const L = (s.walk ?? 0) - 0.01;     // (stops a hair short of the porch edge: touching, never in it)
  if (!(s.cut && L > 0.02)) return;
  const yaw = Math.atan2(-s.dz, s.dx), W = RW.STAIR_W, d0 = s.len - 0.004, n = Math.max(1, Math.round(L / 0.16)), ld = (L + 0.004) / n;
  for (let q = 0; q < n; q++) {
    const dm = d0 + ld * (q + 0.5), c = treadColor(r);
    box(parts, s.x + s.dx * dm, s.footY - 0.012, s.z + s.dz * dm, ld - 0.006, 0.04, W - 0.01, yaw, c);
  }
}

/**
 * How low a wall must be footed so no stone hangs over the ground: the lowest ground under the stone's foot (and, on a fill wall, a stride out past its face:
 * a hill keeps falling there). It reads the world's own ground and not the plan's sample, because the ground can change after the wall is planned (the pad of
 * a building staked later grades the slope away under it). Returns the ground level (u), never above the plan's; `s` is the place along the side. Pure.
 */
export function footAt(run: WallRun, ground: Ground, s: number, halfLen: number, planFoot: number, cut: boolean, hMax = 0): number {
  const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], [ox, oz] = run.pts[0];
  let low = planFoot;
  const outs = cut ? [0, DEPTH / 2, DEPTH, DEPTH + BATTER * 0.45, cutBack(hMax)] : [fillBack(hMax), RW.SKIRT - DEPTH, RW.SKIRT, RW.SKIRT + FOOT_OUT];
  for (const ds of [-halfLen, 0, halfLen]) for (const out of outs) {
    const sc = s + ds;
    low = Math.min(low, ground(ox + tx * sc + nx * out, oz + tz * sc + nz * out));
  }
  return low;
}

/**
 * How high a cut wall may stand at `s` so it holds the hill that is drawn behind it and no more: the higher of the ground at its back and a stride in, plus a low lip.
 * The plan takes the top from the natural slope a hand behind the pad's edge, but the ground mesh climbs from the pad to that slope over a whole cell (10 ft), so on
 * half the pads the hill behind the wall is drawn lower than its top and the wall stood up out of the grass as a loose row of blocks. Never above the plan's top;
 * where the hill does not come up to that top within a cell either, it was dug away (a later pad) and the wall stands as it was built. Pure.
 */
export function hillTop(run: WallRun, ground: Ground, s: number, planTop: number, hMax = 0): number {
  const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], [ox, oz] = run.pts[0], back = cutBack(hMax);
  const at = (out: number): number => ground(ox + tx * s + nx * out, oz + tz * s + nz * out);
  return at(back + HILL_REACH) < planTop - 0.1 ? planTop : Math.min(planTop, Math.max(at(back), at(back + 0.06)) + HILL_LIP);
}
/** How much of a cut wall's face stands clear of the ground on the pad's side (u): on a coarse mesh the bank can run up over the apron and bury it, and a wall with no face left was a row of slabs lying in the grass. */
function faceShown(run: WallRun, ground: Ground, s: number, top: number): number {
  const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], [ox, oz] = run.pts[0];
  return top - ground(ox + tx * s - nx * 0.05, oz + tz * s - nz * 0.05);
}
/** The lip a cut wall's coping keeps over the grass behind it (u, 6 in). */
const HILL_LIP = 0.025;
/** How far behind the wall the drawn hill must have reached the plan's height (u): the largest near cell of the ground mesh and a bit. */
const HILL_REACH = 0.6;

/** A cut stair as drawn: it starts from the hill that is drawn at its head (see `hillTop`), so it has fewer steps where that is lower than the plan's; its foot lands the difference nearer the wall. */
export function drawnStair(s: WallStair, ground: Ground): WallStair {
  if (!s.cut) return s;
  const g = Math.max(ground(s.x, s.z), ground(s.x - s.dx * 0.12, s.z - s.dz * 0.12)), topY = ground(s.x - s.dx * HILL_REACH, s.z - s.dz * HILL_REACH) < s.topY - 0.1 ? s.topY : Math.min(s.topY, g + HILL_LIP);
  const steps = Math.max(1, Math.min(s.steps, Math.round((topY - s.footY) / RW.RISE)));
  if (steps === s.steps || topY <= s.footY + 0.01) return s;
  const len = steps * RW.RUN + RW.SKIRT;
  return { ...s, topY, steps, len, walk: s.walk ? s.walk + s.len - len : s.walk };
}

/** One stretch of wall, near: courses of stones filling each gap between stairs. */
function stretchNear(parts: Part[], plan: PadPlan, run: WallRun, i0: number, i1: number, k: number, r: () => number, ground: Ground): void {
  const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], [ox, oz] = run.pts[0], yaw0 = Math.atan2(-tz, tx);
  const seg = Math.hypot(run.pts[1][0] - run.pts[0][0], run.pts[1][1] - run.pts[0][1]);
  const sA = i0 * seg, sB = i1 * seg;
  /** Signed retained height at s (+ cut, - fill), and whether the wall there is a cut: a stretch can turn from cut to fill where the slope does (no sample between is under the trim), so each stone takes its own. */
  const signedAt = (s: number): number => {
    const f = Math.max(i0, Math.min(i1, s / seg)), i = Math.min(i1 - 1, Math.floor(f)), u = f - i;
    return run.h[i] * (1 - u) + run.h[i + 1] * u;
  };
  const cutAt = (s: number): boolean => signedAt(s) > 0;
  /** Wall height (full, u) at s along the side. */
  const Hat = (s: number): number => {
    const f = Math.max(i0, Math.min(i1, s / seg)), i = Math.min(i1 - 1, Math.floor(f)), u = f - i;
    return Math.abs(run.h[i]) * (1 - u) + Math.abs(run.h[i + 1]) * u;
  };
  const planBot = (H: number, cut: boolean): number => (cut ? plan.y : plan.y - H) - EMBED;
  let hMax = 0;
  for (let i = i0; i <= i1; i++) hMax = Math.max(hMax, Math.abs(run.h[i]));
  const backFill = fillBack(hMax), backCut = cutBack(hMax);
  /** The foot of the wall at s: the plan's, or lower where the ground is lower than it was planned (falling away outside a fill wall, or graded away since). */
  const bottomAt = (s: number, H: number, half = 0.05, cut = cutAt(s)): number => Math.min(planBot(H, cut), footAt(run, ground, s, half, planBot(H, cut) + EMBED, cut, hMax) - EMBED);
  /** The top of the wall at s: the plan's, or the hill that is drawn behind a cut wall. */
  const topAt = (s: number, H: number, cut: boolean): number => { const t = planBot(H, cut) + H + EMBED; return cut ? hillTop(run, ground, s, t, hMax) : t; };
  // segments between the stairs
  const gaps = stairGaps(run, plan.stairs).filter(g => g[1] > sA && g[0] < sB);
  const spans: Array<[number, number]> = [];
  let cur = sA;
  for (const [g0, g1] of gaps) { if (g0 - cur > 0.03) spans.push([cur, g0]); cur = Math.max(cur, g1); }
  if (sB - cur > 0.03) spans.push([cur, sB]);
  // the courses sit on one grid for the whole stretch (from its lowest footing), so they run level however the ground falls
  let ref = Infinity;
  for (let i = i0; i <= i1; i++) ref = Math.min(ref, bottomAt(i * seg, Math.abs(run.h[i]), seg / 2, run.h[i] > 0));
  for (const [a, b] of spans) {
    for (let j = 0, base = 0; j < 40; j++) {
      const ch = COURSE;                       // every course the same height, so the courses run level along the wall
      // every stone of the course across the span, in a running bond (alternate courses start half a stone in)
      const n0 = Math.max(1, Math.round((b - a) / 0.15));
      const lens: number[] = [];
      let tot = 0;
      for (let q = 0; q < n0; q++) { const l = (q === 0 && j % 2 === 1 ? 0.5 : 0.85) + 0.4 * r(); lens.push(l); tot += l; }
      let s = a, any = false;
      for (let q = 0; q < n0; q++) {
        const L = (b - a) * lens[q] / tot, sc = s + L / 2;
        s += L;
        const cut = cutAt(sc), H = Hat(sc), bot = bottomAt(sc, H, L / 2, cut), top = bot + (topAt(sc, H, cut) - bot) * k;
        const y0 = ref + base;
        if (y0 + ch <= bot + 0.01) { any = true; continue; }       // (this course is under the ground here: the next may not be)
        if (cut && faceShown(run, ground, sc, top) < COURSE * 0.7) { any = true; continue; }
        if (y0 > top - ch * (cut ? 0.3 : 0.55)) continue;   // (a cut wall's top follows the grass behind it: a thinner last stone, so no coping slab spans a gap)
        const yb = y0 - ch < bot ? bot - EMBED : y0, hh = Math.min(y0 + ch - 0.004, top) - yb;
        if (hh < ch * (cut ? 0.28 : 0.4)) continue;
        any = true;
        // the face leans back with the batter; a stone may sit a little in from it, never proud of it
        const setback = (y0 - ref) * BATTER, face = cut ? setback : RW.SKIRT - setback;
        const jit = r() * 0.008, front = cut ? face + jit : face - jit, back0 = cut ? backCut : backFill;
        const dep = Math.abs(back0 - front), dc = (front + back0) / 2;
        const wx = ox + tx * sc + nx * dc, wz = oz + tz * sc + nz * dc;
        const low = Math.max(0, 1 - (y0 - bot) / 0.12);
        box(parts, wx, yb + hh / 2, wz, L - 0.004, hh, dep, yaw0, stone(r, low));
      }
      base += ch;
      if (!any) break;
    }
    if (k < 0.999) continue;
    // the coping: flat slabs along the top, a little proud of the face and the back
    const n1 = Math.max(1, Math.round((b - a) / 0.13));
    for (let q = 0; q < n1; q++) {
      const s0 = a + (b - a) * q / n1, s1 = a + (b - a) * (q + 1) / n1, sc = (s0 + s1) / 2, cut = cutAt(sc), H = Hat(sc), top = topAt(sc, H, cut);
      if (cut && Math.min(top - planBot(H, cut) - EMBED, faceShown(run, ground, sc, top)) < COURSE * 0.7) continue;     // (the hill is drawn down to the pad here, or the bank over the wall's face: no wall to see, so no coping lying on the grass)
      const setback = (top - ref) * BATTER, face = cut ? setback : RW.SKIRT - setback;
      let dd = 0;   // (leaning back from the same base as the courses: from the plan's foot it would stand proud of them wherever the footing went deeper)
      const dc = cut ? (face - 0.015 + backCut) / 2 : (face + 0.015 + backFill) / 2;
      dd = cut ? backCut - face + 0.015 : face + 0.015 - backFill;
      box(parts, ox + tx * sc + nx * dc, top + COPING_T / 2 - 0.002, oz + tz * sc + nz * dc, (s1 - s0) - 0.004, COPING_T, dd, yaw0, treadColor(r));
    }
    // weep holes: a dark square low in the face every couple of metres, with a lip of drain pipe
    const nh = Math.floor((b - a) / 0.4);
    for (let q = 0; q < nh && Hat((a + b) / 2) > 0.09; q++) {
      const sc = a + (b - a) * (q + 0.5) / nh, cut = cutAt(sc), H = Hat(sc), bot = bottomAt(sc, H, 0.02, cut), setback = 0.05 * BATTER, face = cut ? setback : RW.SKIRT - setback;
      const dc = cut ? face - 0.004 : face + 0.004;
      box(parts, ox + tx * sc + nx * dc, bot + EMBED + 0.07, oz + tz * sc + nz * dc, 0.034, 0.022, 0.012, yaw0, new THREE.Color(0.04, 0.04, 0.045));
    }
  }
}


/** A slab whose front face leans back by `lean` (u) from its foot to its top, the back upright: a battered wall in one box. `cut`: the front is the side toward the pad (the wall is in the hill). */
function leanSlab(parts: Part[], cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, yaw: number, c: THREE.Color, lean: number, cut: boolean, drop: readonly number[] = []): void {
  const g = new THREE.BoxGeometry(sx, sy, sz), p = g.attributes.position;
  dropFaces(g, drop);
  for (let i = 0; i < p.count; i++) {
    const front = cut ? p.getZ(i) > 0 : p.getZ(i) < 0;     // (a box's local +z is the way into the pad, -z the way out of it)
    if (front) p.setZ(i, p.getZ(i) + (cut ? -1 : 1) * lean * (p.getY(i) + sy / 2) / Math.max(sy, 1e-6));
  }
  g.rotateY(yaw).translate(cx, y0 + sy / 2, cz);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  g.dispose();
  parts.push(ng);
}

/** The far version of one stretch: a battered slab per sample pair and a coping line. */
function stretchFar(parts: Part[], plan: PadPlan, run: WallRun, i0: number, i1: number, k: number, ground: Ground): void {
  const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], yaw0 = Math.atan2(-tz, tx);
  const c = new THREE.Color().setHSL(0.08, 0.08, 0.12 * LIFT), cc = new THREE.Color().setHSL(0.09, 0.09, 0.17);   // (the near coping's mean tone: a flat gray copy of it far away read as a pale ribbon)
  const gaps = stairGaps(run, plan.stairs), [ox, oz] = run.pts[0];
  const seg = Math.hypot(run.pts[1][0] - run.pts[0][0], run.pts[1][1] - run.pts[0][1]);
  let hMax = 0; for (let i = i0; i <= i1; i++) hMax = Math.max(hMax, Math.abs(run.h[i]));
  const slabs = Array.from({ length: i1 - i0 }, (_, q) => {
    const i = i0 + q, sc = (i + 0.5) * seg;
    if (gaps.some(g => sc > g[0] - seg / 2 && sc < g[1] + seg / 2)) return null;
    const cut = run.h[i] + run.h[i + 1] > 0, H = (Math.abs(run.h[i]) + Math.abs(run.h[i + 1])) / 2, pb = (cut ? plan.y : plan.y - H) - EMBED;
    const bot = Math.min(pb, footAt(run, ground, sc, seg / 2, pb + EMBED, cut) - EMBED), top = cut ? hillTop(run, ground, sc, pb + H + EMBED, hMax) : pb + H + EMBED, hh = (top - bot) * k;
    if (cut && Math.min(top - pb - EMBED, faceShown(run, ground, sc, top)) < COURSE * 0.7) return null;
    return { sc, cut, bot, hh };
  });
  const done = k > 0.999;
  slabs.forEach((w, q) => {
    if (!w) return;
    const { sc, cut, bot, hh } = w, top = bot + hh;
    // the faces nobody sees are left out: the foot (bedded in the ground), the back (in the fill or the hill), the top under the coping, and an end that stands against a slab at least as high
    const against = (o: typeof w | null | undefined): boolean => !!o && o.cut === cut && o.bot + o.hh >= top - 1e-4;
    const ends = [...(against(slabs[q + 1]) ? [FACE.ALONG] : []), ...(against(slabs[q - 1]) ? [FACE.BACK_ALONG] : [])];
    // the face leans back with the same batter as the stones (a vertical slab would stand proud of the near wall's top by a hand's breadth)
    const lean = hh * BATTER, depth = Math.max(0.12, lean + 0.05), dc = cut ? depth / 2 : RW.SKIRT - depth / 2;     // (a tall wall is a deeper slab, so the lean never reaches the back)
    leanSlab(parts, ox + tx * sc + nx * dc, bot, oz + tz * sc + nz * dc, seg * 1.01, hh, depth, yaw0, c, lean, cut, done ? [...ends, FACE.FOOT, FACE.TOP, cut ? FACE.OUT : FACE.IN] : [FACE.FOOT]);
    if (done) {
      const topFace = cut ? lean : RW.SKIRT - lean, back = cut ? depth : RW.SKIRT - depth, cdc = (topFace + back) / 2, cd = Math.abs(topFace - back) + 0.015;
      box(parts, ox + tx * sc + nx * (cdc + (cut ? -0.0075 : 0.0075)), top + COPING_T / 2, oz + tz * sc + nz * (cdc + (cut ? -0.0075 : 0.0075)), seg * 1.01, COPING_T, cd, yaw0, cc, [...ends, FACE.FOOT]);
    }
  });
}

/** The level a fill stretch's courses are counted from (its lowest footing) and lean back from. */
function courseBase(plan: PadPlan, run: WallRun, i0: number, i1: number, ground: Ground): number {
  const seg = Math.hypot(run.pts[1][0] - run.pts[0][0], run.pts[1][1] - run.pts[0][1]), hMax = Math.max(...run.h.slice(i0, i1 + 1).map(Math.abs));
  let ref = Infinity;
  for (let i = i0; i <= i1; i++) { const foot = plan.y - Math.abs(run.h[i]); ref = Math.min(ref, footAt(run, ground, i * seg, seg / 2, foot, run.h[i] > 0, hMax) - EMBED); }
  return ref;
}

/**
 * The corner stones of a fill wall: each side's courses stop at the pad's corner, which left an open notch as deep as the wall is thick where two sides meet (dome159).
 * One squared stone every two courses and a coping flag, set to the face of both sides; far away one block. Only where both sides carry a wall to the corner.
 */
function cornerParts(parts: Part[], plan: PadPlan, ground: Ground, seed: number, detail: 'near' | 'far'): void {
  const r = mulberry32(seed ^ 0x51ab7);   // (its own stream: the stones beside it stay the ones they were)
  for (let q = 0; q < plan.runs.length; q++) {
    const a = plan.runs[q], b = plan.runs.find(o => o.side === (a.side + 1) % 4);
    if (!b) continue;
    const sa = wallStretches(a).find(w => w[1] === a.h.length - 1), sb = wallStretches(b).find(w => w[0] === 0);
    if (!sa || !sb || a.h[sa[1]] > 0 || b.h[0] > 0) continue;
    const [cx, cz] = b.pts[0], [ux, uz] = NOR[a.side], [vx, vz] = NOR[b.side];
    const ra = courseBase(plan, a, sa[0], sa[1], ground), rb = courseBase(plan, b, sb[0], sb[1], ground);
    let low = plan.y - Math.max(-a.h[sa[1]], -b.h[0]);
    for (const [i, j] of [[0, 0], [RW.SKIRT, 0], [0, RW.SKIRT], [RW.SKIRT, RW.SKIRT], [RW.SKIRT + FOOT_OUT, RW.SKIRT + FOOT_OUT]]) low = Math.min(low, ground(cx + ux * i + vx * j, cz + uz * i + vz * j));
    low -= EMBED;
    /** A stone from y0 to y1 with its outer faces `out` past the two walls'. */
    const lay = (y0: number, y1: number, out: number, c: THREE.Color): void => {
      const fa = RW.SKIRT - (y0 - ra) * BATTER + out, fb = RW.SKIRT - (y0 - rb) * BATTER + out;
      if (fa < 0.03 || fb < 0.03) return;
      const [ex, ez] = [ux * fa + vx * fb, uz * fa + vz * fb];
      box(parts, cx + ex / 2, (y0 + y1) / 2, cz + ez / 2, Math.abs(ex) - 0.004, y1 - y0, Math.abs(ez) - 0.004, 0, c);
    };
    if (detail === 'far') lay(low, plan.y, 0, new THREE.Color().setHSL(0.08, 0.08, 0.12 * LIFT));
    else for (let y1 = plan.y; y1 > low + 0.01; y1 -= 2 * COURSE) lay(Math.max(low, y1 - 2 * COURSE + 0.004), y1, -0.002, stone(r, Math.max(0, 1 - (y1 - low) / 0.12)));
    lay(plan.y, plan.y + COPING_T - 0.002, 0.015, detail === 'far' ? new THREE.Color().setHSL(0.09, 0.09, 0.17) : treadColor(r));
  }
}

/** Everything one wall is made of, in the order it is laid. k is how far up it has been built (0..1). */
function wallParts(plan: PadPlan, k: number, ground: Ground, seed: number, detail: 'near' | 'far'): Part[] {
  const parts: Part[] = [];
  if (k <= 0.02 || !plan.runs.length) return parts;
  const r = mulberry32(seed);
  for (const run of plan.runs) for (const [i0, i1] of wallStretches(run)) {
    if (detail === 'near') stretchNear(parts, plan, run, i0, i1, k, r, ground);
    else stretchFar(parts, plan, run, i0, i1, k, ground);
  }
  if (k > 0.999) cornerParts(parts, plan, ground, seed, detail);
  if (k > 0.999) for (const p of plan.stairs) { const s = drawnStair(p, ground); stairParts(parts, s, ground, r); landingParts(parts, s, r); }
  return parts;
}

/** The merged mesh geometry of one wall (null when there is nothing to draw). */
export function wallGeometry(plan: PadPlan, k: number, ground: Ground, seed: number, detail: 'near' | 'far'): THREE.BufferGeometry | null {
  const geos = wallParts(plan, k, ground, seed, detail).map(p => (p instanceof THREE.BufferGeometry ? p : boxGeometry(p)));
  if (!geos.length) return null;
  const g = mergeGeometries(geos, false);
  for (const p of geos) p.dispose();
  return g;
}

/** The near wall's boxes (every part of a near wall is one). */
export function wallBlocks(plan: PadPlan, k: number, ground: Ground, seed: number): Block[] {
  return wallParts(plan, k, ground, seed, 'near') as Block[];
}

/** The unit box every near stone is an instance of. White vertex colors, because the wall materials read them. */
function unitBox(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  g.deleteAttribute('uv');
  g.clearGroups();
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count * 3).fill(255), 3, true));
  return compactGeometry(g);
}

/** Boxes as instances of the unit box: 67 bytes a stone, where the merged mesh held 648 (4 MB for one dome wall). The same triangles, normals and 8-bit colors. */
function blockMesh(blocks: readonly Block[], geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
  const n = blocks.length, m = new THREE.InstancedMesh(geo, mat, n), a = m.instanceMatrix.array as Float32Array, col = new Uint8Array(n * 3);
  blocks.forEach((b, i) => {
    const o = i * 16, c = Math.cos(b.yaw), s = Math.sin(b.yaw);
    a[o] = c * b.sx; a[o + 2] = -s * b.sx; a[o + 5] = b.sy; a[o + 8] = s * b.sz; a[o + 10] = c * b.sz; a[o + 12] = b.cx; a[o + 13] = b.cy; a[o + 14] = b.cz; a[o + 15] = 1;
    col[i * 3] = Math.round(Math.min(1, b.c.r) * 255); col[i * 3 + 1] = Math.round(Math.min(1, b.c.g) * 255); col[i * 3 + 2] = Math.round(Math.min(1, b.c.b) * 255);
  });
  m.instanceColor = new THREE.InstancedBufferAttribute(col, 3, true);
  return m;
}

const DIST: Record<Quality, number> = { high: 24, medium: 17, low: 10 };

/**
 * A fingerprint of the ground a wall is footed in (what `footAt` reads under every sample of every run, to the half-centimeter). A wall is drawn from the
 * ground as it was when it was built; when the ground there changes afterward (the pad of a building staked later grades the slope away beside it) the
 * fingerprint changes and the wall is footed again. Pure.
 */
export function wallGroundSig(plan: PadPlan, ground: Ground): string {
  let h = 0, n = 0;
  for (const run of plan.runs) {
    const seg = Math.hypot(run.pts[1][0] - run.pts[0][0], run.pts[1][1] - run.pts[0][1]);
    for (let i = 0; i < run.h.length; i++) {
      const cut = run.h[i] > 0;
      h = (h * 31 + Math.round(footAt(run, ground, i * seg, seg / 2, 1e3, cut, plan.maxH) * 200)) | 0;
      if (cut) h = (h * 31 + Math.round(hillTop(run, ground, i * seg, Math.abs(run.h[i]) + plan.y, plan.maxH) * 200)) | 0;   // (and the hill a cut wall is topped to)
      n++;
    }
  }
  return `${n}:${h}`;
}

/** The layer a merged wall's own mesh sits on (the camera draws layer 0 only). */
export const WALL_MERGED_LAYER = 4;
/** A cell merges its walls only above this many visible ones (a few walls cost less as they are than as a second copy of their triangles: the mountain showcase holds five). */
export const WALL_MERGE_MIN = 8;

interface WallEntry { plan: PadPlan; k: number; seed: number; built: string; gsig: string; near: THREE.InstancedMesh | null; far: THREE.Mesh | null; isFar: boolean }

/** All the walls on the place: builds and swaps their meshes, answers what a walker may cross. */
export class RetainWallLayer {
  readonly group = new THREE.Group();
  private readonly _walls = new Map<string, WallEntry>();
  private readonly _mat = this._stone();
  /** The near stones' own material (the same look): one material on instanced and plain meshes would switch programs at every wall. */
  private readonly _stoneMat = this._stone();
  private readonly _unit = unitBox();
  private _stone(): THREE.MeshStandardMaterial { return addNightFill(registerNightDim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 }), 0.62), VEG_NIGHT, 1.8);   // (the moon fill: a cut or fill face in the lee of the moon printed pure black, so a house on a pad read as floating on a black slab; the day-lifted stone and the pale tread slabs printed bright blue-gray beside the dark cabin at night)
  }
  /** Counts up when a wall is added, removed or finishes (the people's routes and the trails plan again). */
  version = 0;
  private _clock = 0;
  private _sigClock = 0;

  constructor() { this.group.name = 'retaining_walls'; }

  /** The pad plan for a building and how far up its wall stands (0 = not started, 1 = done). Null removes it. */
  set(id: string, plan: PadPlan | null, k: number, seed = 1): void {
    const have = this._walls.get(id);
    if (!plan || !plan.runs.length) { if (have) this.remove(id); return; }
    const kq = Math.round(Math.max(0, Math.min(1, k)) * 8) / 8;
    if (have) {
      if (have.plan === plan && have.k === kq) return;
      const changed = have.plan !== plan || (have.k >= 0.5) !== (kq >= 0.5);
      have.plan = plan; have.k = kq;
      if (changed) this.version++;
    } else {
      this._walls.set(id, { plan, k: kq, seed, built: '', gsig: '', near: null, far: null, isFar: false });
      this.version++;
    }
  }

  remove(id: string): void {
    const w = this._walls.get(id);
    if (!w) return;
    this._dispose(w);
    this._walls.delete(id);
    this.version++;
  }

  private _dispose(w: WallEntry): void {
    for (const [k, c] of [...this._cells]) if (c.srcs.some(m => m === w.near || m === w.far)) this._unmerge(k);
    if (w.near) { this.group.remove(w.near); w.near.dispose(); }   // (the unit box is the layer's own, shared by every wall)
    if (w.far) { this.group.remove(w.far); w.far.geometry.dispose(); }
    w.near = w.far = null;
    w.built = '';
    w.gsig = '';
  }

  /** Walls this far along (> 0.5): the ones that stop a walk. */
  private _standing(w: WallEntry): boolean { return w.k >= 0.5; }

  /** Does a built wall stop a walker at (x, z)? */
  blocks(x: number, z: number): boolean {
    for (const w of this._walls.values()) if (this._standing(w) && blocksWalk(w.plan, x, z)) return true;
    return false;
  }

  /** Is (x, z) at a stair set in a wall (the corridor a walker may pass, on ground a cliff test would refuse)? */
  atStair(x: number, z: number): boolean {
    for (const w of this._walls.values()) if (this._standing(w) && w.plan.stairs.length && x >= w.plan.bbox.x0 && x <= w.plan.bbox.x1 && z >= w.plan.bbox.z0 && z <= w.plan.bbox.z1 && inStair(w.plan.stairs, x, z)) return true;
    return false;
  }

  /** Every stair of every wall (for the trail drawing to leave alone, and QA). */
  stairs(): WallStair[] { return [...this._walls.values()].flatMap(w => (w.k >= 0.999 ? w.plan.stairs : [])); }

  get count(): number { return this._walls.size; }

  /** Changes whenever a wall is added, removed, grows or is footed again (what `toeBands` would give changes with it). */
  toeKey(): string {
    let k = `${this._walls.size}`;
    for (const [id, w] of this._walls) k += `|${id}:${w.k}:${w.gsig}`;
    return k;
  }

  /**
   * The line along the foot of every standing wall, in short pieces, for the contact-shadow layer's wall-base band: where the face meets the ground, which side is
   * open (`ox`, `oz`, the outward unit vector: away from the pad for a fill wall, onto the pad for a cut wall) and how tall the wall is there (u). Stair gaps are left out.
   */
  toeBands(): Array<{ x0: number; z0: number; x1: number; z1: number; ox: number; oz: number; h: number }> {
    const out: Array<{ x0: number; z0: number; x1: number; z1: number; ox: number; oz: number; h: number }> = [];
    for (const w of this._walls.values()) {
      if (!this._standing(w)) continue;
      for (const run of w.plan.runs) {
        const [tx, tz] = TAN[run.side], [nx, nz] = NOR[run.side], [ox, oz] = run.pts[0];
        const seg = Math.hypot(run.pts[1][0] - run.pts[0][0], run.pts[1][1] - run.pts[0][1]);
        const gaps = stairGaps(run, w.plan.stairs);
        for (const [i0, i1] of wallStretches(run)) {
          let a = i0 * seg;
          const b = i1 * seg, spans: Array<[number, number]> = [];
          for (const [g0, g1] of gaps) { if (g1 <= a || g0 >= b) continue; if (g0 - a > 0.05) spans.push([a, g0]); a = Math.max(a, g1); }
          if (b - a > 0.05) spans.push([a, b]);
          for (const [sa, sb] of spans) {
            const m = Math.max(1, Math.ceil((sb - sa) / 0.3));
            for (let q = 0; q < m; q++) {
              const s0 = sa + (sb - sa) * q / m, s1 = sa + (sb - sa) * (q + 1) / m, sm = (s0 + s1) / 2;
              const f = Math.max(i0, Math.min(i1, sm / seg)), i = Math.min(i1 - 1, Math.floor(f)), u = f - i, hs = run.h[i] * (1 - u) + run.h[i + 1] * u;
              if (Math.abs(hs) < 0.03) continue;
              const cut = hs > 0, face = cut ? 0 : RW.SKIRT, sg = cut ? -1 : 1;
              const e = (s1 - s0) * 0.12;   // (each piece reaches a little into its neighbors: the ends fade, so the overlap fills the notch a tilt change leaves)
              out.push({ x0: ox + tx * (s0 - e) + nx * face, z0: oz + tz * (s0 - e) + nz * face, x1: ox + tx * (s1 + e) + nx * face, z1: oz + tz * (s1 + e) + nz * face, ox: nx * sg, oz: nz * sg, h: Math.abs(hs) });
            }
          }
        }
      }
    }
    return out;
  }

  /** Rebuild what changed (a couple of walls a frame) and swap near / far by the camera's distance. */
  update(cam: THREE.Vector3, tier: Quality, ground: Ground, dt: number, budget = 2): void {
    this._clock -= dt;
    this._sigClock -= dt;
    let built = 0;
    // the ground may have been regraded since a wall was drawn: look again twice a second and foot the walls whose ground moved
    const probe = this._sigClock <= 0;
    if (probe) this._sigClock = 0.5;
    for (const [id, w] of this._walls) {
      if (probe && w.built) { const g = wallGroundSig(w.plan, ground); if (w.gsig && g !== w.gsig) w.built = ''; else w.gsig = g; }
      const key = `${w.k}|${w.plan.y.toFixed(3)}|${w.plan.rect.x0.toFixed(2)},${w.plan.rect.z0.toFixed(2)}`;
      if (key !== w.built && built < budget) {
        this._dispose(w);
        w.built = key;
        w.gsig = wallGroundSig(w.plan, ground);
        built++;
        const add = <M extends THREE.Mesh>(m: M, detail: 'near' | 'far'): M => {
          m.name = `retaining_${id}_${detail}`;
          m.castShadow = false; m.receiveShadow = true;   // (a wall hugs the ground: no shadow pass cost)
          m.visible = false;
          this.group.add(m);
          return m;
        };
        const blocks = wallBlocks(w.plan, w.k, ground, w.seed);
        w.near = blocks.length ? add(blockMesh(blocks, this._unit, this._stoneMat), 'near') : null;
        const g = wallGeometry(w.plan, w.k, ground, w.seed, 'far');
        w.far = g ? add(new THREE.Mesh(compactGeometry(g), this._mat), 'far') : null;
      }
    }
    if (this._clock > 0 && built === 0) return;
    this._clock = 0.2;
    const lim = DIST[tier];
    for (const w of this._walls.values()) {
      const cx = (w.plan.rect.x0 + w.plan.rect.x1) / 2, cz = (w.plan.rect.z0 + w.plan.rect.z1) / 2;
      const d = Math.hypot(cam.x - cx, cam.z - cz), far = w.isFar ? d > lim - 3 : d > lim + 3;
      if (w.near) w.near.visible = !far;
      if (w.far) w.far.visible = far;
      w.isFar = far;
    }
    this._merge();
  }

  private readonly _cells = new Map<string, { sig: string; meshes: THREE.Mesh[]; srcs: THREE.Mesh[] }>();

  /**
   * Draw calls: the visible walls (one mesh each, one shared material, no transform) of a 96-unit cell become ONE merged mesh (the far ones; the near ones one instanced mesh) while the cell has more than
   * `WALL_MERGE_MIN` of them; the sources move to a layer the camera does not draw (their `visible` stays what near / far set, so everything else reads them as before)
   * and the merge is made again when the cell's set of visible walls changes. The walls do not cast shadows, so nothing else changes.
   */
  private _merge(): void {
    const byCell = new Map<string, THREE.Mesh[]>();
    for (const w of this._walls.values()) for (const m of [w.near, w.far]) {
      if (!m || !m.visible) continue;
      const k = `${Math.floor(((w.plan.rect.x0 + w.plan.rect.x1) / 2) / 96)},${Math.floor(((w.plan.rect.z0 + w.plan.rect.z1) / 2) / 96)}`;
      let l = byCell.get(k); if (!l) byCell.set(k, l = []); l.push(m);
    }
    for (const k of [...this._cells.keys()]) {
      const l = byCell.get(k);
      if (!l || l.length <= WALL_MERGE_MIN) this._unmerge(k);
    }
    for (const [k, l] of byCell) {
      if (l.length <= WALL_MERGE_MIN) continue;
      const sig = l.map(m => m.id).sort().join(',');
      const cur = this._cells.get(k);
      if (cur && cur.sig === sig) continue;
      this._unmerge(k);
      const meshes: THREE.Mesh[] = [], stones = l.filter((m): m is THREE.InstancedMesh => m instanceof THREE.InstancedMesh), far = l.filter(m => !(m instanceof THREE.InstancedMesh));
      if (far.length) {
        let geo: THREE.BufferGeometry | null = null;
        try { geo = mergeGeometries(far.map(m => m.geometry), false); } catch { geo = null; }
        if (!geo) continue;   // (unlike attribute sets: they keep drawing one by one)
        // the merged copy lives on the GPU once drawn: its arrays are let go after the upload (`reset` makes it again after a lost context); the sources keep theirs
        for (const a of Object.values(geo.attributes)) (a as THREE.BufferAttribute).onUpload(function (this: THREE.BufferAttribute) { (this as unknown as { array: unknown }).array = null; });
        if (geo.index) geo.index.onUpload(function (this: THREE.BufferAttribute) { (this as unknown as { array: unknown }).array = null; });
        meshes.push(new THREE.Mesh(geo, this._mat));
      }
      if (stones.length) {
        const m = new THREE.InstancedMesh(this._unit, this._stoneMat, stones.reduce((n, q) => n + q.count, 0)), col = new Uint8Array(m.count * 3);
        let at = 0;
        for (const q of stones) { m.instanceMatrix.array.set(q.instanceMatrix.array, at * 16); col.set(q.instanceColor!.array, at * 3); at += q.count; }
        m.instanceColor = new THREE.InstancedBufferAttribute(col, 3, true);
        meshes.push(m);
      }
      for (const mesh of meshes) {
        mesh.name = 'retaining_merged'; mesh.castShadow = false; mesh.receiveShadow = true;
        mesh.raycast = () => {};   // (gfx116: its arrays are let go after upload, so a raycaster that reached it threw on a null position array; the sources are the pickable walls)
        this.group.add(mesh);
      }
      for (const m of l) m.layers.set(WALL_MERGED_LAYER);
      this._cells.set(k, { sig, meshes, srcs: l });
    }
  }

  /** A restored graphics context: the merged copies let go of their CPU arrays after upload, so they are made again on the next update. */
  reset(): void { for (const k of [...this._cells.keys()]) this._unmerge(k); this._clock = 0; }

  private _unmerge(k: string): void {
    const c = this._cells.get(k); if (!c) return;
    for (const m of c.srcs) m.layers.set(0);
    for (const m of c.meshes) { this.group.remove(m); if (m instanceof THREE.InstancedMesh) m.dispose(); else m.geometry.dispose(); }
    this._cells.delete(k);
  }

  dispose(): void {
    for (const k of [...this._cells.keys()]) this._unmerge(k);
    for (const w of this._walls.values()) this._dispose(w);
    this._walls.clear();
    this._mat.dispose(); this._stoneMat.dispose();
    this._unit.dispose();
  }
}
