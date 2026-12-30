/**
 * Perimeter geometry: each run drawn along its polyline, on the ground,
 * built up to its progress (hedges sized by growth), with gates. Berms and
 * ditches are earthworks in the terrain itself (ParcelTerrain.setEarthworks);
 * here they get only their gate posts. Sizes follow scale.test.ts (1 m = 1/6).
 */
import { creekDist, type CreekFrame } from '../../sim/creekLine';
import { LINING_FLOOR_V, LINING_WALL_V, walkTube } from './walkTube';
import { MOAT, breakHalf, waterBed, waterHalf, type MoatChannel } from './moatChannel';
import { deckGrade } from './bridgeDeck';
import * as THREE from 'three';
import { compactGeometry } from '../../engine/world/geometry/compactGeometry';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kitMaterial, type KitMaterialId } from '../buildkit/materials';
import { buildLeaves, type LeafSink, type LeafSpec } from '../fx/gateRig';
import { worldUV } from '../buildkit/shell';
import { DECK_W, walkwayAccess } from '../../sim/walkway';
import { insideRing } from '../../sim/compounds';
import { bayCount, deckShape } from './walkwayLayout';
import { boreParts, type BoreCut } from './boreGeometry';
import { WALL_TOP } from '../../sim/wallTops';
import { hashStr } from '../buildkit/clutter';
import { buildSiteDress, runSitePlan } from '../buildkit/siteDress';
import { KIT, driveCrossing, gateKitLayout } from './gateKitLayout';
import { STEP_FAR, STEP_NEAR, stepSide } from '../../sim/standingSurfaces';
import { FIRING_STEP, stepHeight } from '../../sim/lineOfFire';
import { PERIMETER, RAZOR, isContainerKind, footingOf, hasSkirt, runGrowth, runProgress, wallLength, type PerimeterKind, type PerimeterRun, type Pt } from '../../sim/perimeter';
import { lampPoolMesh, type PoolQuad } from '../fx/lampPool';

const M = 1 / 6;
/** The dark inside of a bore: one shared material (never disposed with a run's geometry). */
let _boreDark: THREE.MeshStandardMaterial | null = null;
const boreDark = (): THREE.MeshStandardMaterial => (_boreDark ??= new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 1, side: THREE.BackSide }));
type Ground = (x: number, z: number) => number;

/** Point and unit direction at distance s along a polyline. */
export function along(pts: readonly Pt[], s: number): { x: number; z: number; dx: number; dz: number } {
  let left = Math.max(0, s);
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const l = Math.hypot(bx - ax, bz - az);
    if (left <= l || i === pts.length - 1) {
      const t = l > 0 ? Math.min(1, left / l) : 0;
      return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, dx: l ? (bx - ax) / l : 1, dz: l ? (bz - az) / l : 0 };
    }
    left -= l;
  }
  return { x: pts[0][0], z: pts[0][1], dx: 1, dz: 0 };
}

/**
 * Solid intervals of a run (gates removed), cut off at `built` wall length.
 * Pure (tested).
 */
export function solidSpans(run: Pick<PerimeterRun, 'pts' | 'gates'>, built: number): Array<[number, number]> {
  let L = 0;
  for (let i = 1; i < run.pts.length; i++) L += Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][1] - run.pts[i - 1][1]);
  const gaps = run.gates.map(g => [g.at - g.w / 2, g.at + g.w / 2] as const).sort((a, b) => a[0] - b[0]);
  const out: Array<[number, number]> = [];
  let s = 0, left = built;
  for (const [g0, g1] of [...gaps, [L, L] as const]) {
    const e = Math.min(g0, L);
    if (e > s && left > 1e-6) { const take = Math.min(e - s, left); out.push([s, s + take]); left -= take; }
    s = Math.max(s, g1);
  }
  return out;
}

/**
 * The solid spans with the stretches that lie inside a structure taken out (a stone wall or a drain that reaches a dome ends at its edge instead of running through the shell):
 * `inside(x, z)` is sampled every `step` along each span, and a span splits where it holds. Pure (tested).
 */
export function trimSpans(spans: ReadonlyArray<[number, number]>, pts: readonly Pt[], inside: (x: number, z: number) => boolean, step = 0.1): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [s0, s1] of spans) {
    let open: number | null = null, prev = s0;
    for (let s = s0; ; s = Math.min(s1, s + step)) {
      const q = along(pts, s), bad = inside(q.x, q.z);
      if (!bad && open === null) open = s;
      else if (bad && open !== null) { if (prev - open > 1e-6) out.push([open, prev]); open = null; }
      prev = s;
      if (s >= s1) break;
    }
    if (open !== null && s1 - open > 1e-6) out.push([open, s1]);
  }
  return out;
}

/** How far an upgrade run is drawn to the right of the run it replaces, so the old tier stays visible while the new one rises (world units). */
export const UPGRADE_OFFSET = 0.12;

/**
 * The run's line moved `d` to its right (right of the direction of travel, x east / z south):
 * each vertex shifts along the mean of its neighbouring segments' normals. Pure (tested).
 */
export function offsetPts(pts: readonly Pt[], d: number): Pt[] {
  const seg = (i: number): [number, number] => {
    const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  return pts.map((p, i): Pt => {
    const a = i > 0 ? seg(i - 1) : null, b = i < pts.length - 1 ? seg(i) : null;
    let nx = (a?.[0] ?? 0) + (b?.[0] ?? 0), nz = (a?.[1] ?? 0) + (b?.[1] ?? 0);
    const l = Math.hypot(nx, nz) || 1;
    nx /= l; nz /= l;
    // at a corner the mean normal is shorter than 1: stretch it so the offset line stays d from both segments
    const cos = a && b ? a[0] * b[0] + a[1] * b[1] : 1;
    const k = d / Math.max(0.5, Math.sqrt((1 + cos) / 2));
    return [p[0] + nx * k, p[1] + nz * k];
  });
}

/** Geometry of one run (merged per material), in world coordinates. */
/**
 * `under` says whether a point is under a building: pipe and cable trenches
 * stop at its wall and their marker posts stand outside it.
 */
export function buildRun(run0: PerimeterRun, ground: Ground, t: number, under: (x: number, z: number) => boolean = () => false, opts: { /** A rock tunnel's mouths opened in cuttings (game/terrain/portalCuts.ts). */ cut?: BoreCut | null; /** Ground inside a dome's shell, graded pad and plant yard: a wall or drain that reaches it stops at its edge (world/trimSpans). */ inside?: (x: number, z: number) => boolean; /** The creek: a moat's water stops at its banks. */ creek?: { zAt(x: number): number; halfWidth: number; frame?: CreekFrame | null }; /** A moat's water: how full (0-1) and whether it is ice (sim/waterWorks). */ moat?: { level: number; frozen: boolean }; /** A moat's graded channel (game/perimeter/moatChannel): its pools set the water levels. */ channel?: MoatChannel; /** A moat piece cut off at a rock face: [its start, its end] is a cut, so the water closes in a rounded pool there instead of a square end. */ caps?: readonly [boolean, boolean]; lit?: boolean; sensors?: boolean; hostKind?: PerimeterKind; /** The host wall carries razor wire (drawn on the deck's outer rail). */ hostRazor?: boolean; /** A patrol deck rides on this wall (its wire is drawn on the deck). */ deck?: boolean; /** What the entry gate carries (sim/gateSecurity.ts): a double gate, an intercom pole, a caged motor, the response sign; set only on the run with the first way in. */ gateKit?: { sally: boolean; intercom: boolean; motor: boolean; signs?: boolean; /** The gate on this run that carries it (its `at`). */ at: number }; /** The driveway, road end first: every gate the drive passes through is built along its heading (game/perimeter/gateKitLayout.ts). */ drive?: readonly Pt[]; /** A corner lot's second drive: its gates open along it. */ drive2?: readonly Pt[]; /** While a raid plays: gate leaves go here (each its own pivot, so the cutscene can shut them) instead of into the wall's mesh (game/fx/gateRig.ts). */ rig?: LeafSink } = {}): THREE.Group {
  const lit = opts.lit ?? true;
  // an upgrade of a finished run is drawn beside the old tier (not on top of it) until it is done and the old one comes down
  const run = run0.replaces ? { ...run0, pts: offsetPts(run0.pts, (run0.replacesKind === 'container_wall' || run0.replacesKind === 'container_stack') ? 0.36 : UPGRADE_OFFSET) } : run0;
  const bits = new Map<KitMaterialId, THREE.BufferGeometry[]>();
  let deckPools: PoolQuad[] | null = null;
  /** Geometry drawn with its own material (the dark inside of a bore, seen from inside). */
  const tubes: THREE.BufferGeometry[] = [];
  /** The steel doors of a corridor, each its own group so the world can open and close it (game/perimeter/CorridorDoors). */
  const doors: THREE.Group[] = [];
  const add = (m: KitMaterialId, g: THREE.BufferGeometry) => { let l = bits.get(m); if (!l) bits.set(m, l = []); l.push(worldUV(g)); };
  const def = PERIMETER[run.kind];
  const wl = wallLength(run);
  const built = run.finishedAt !== null ? wl : wl * runProgress(run);
  const spans = opts.inside ? trimSpans(solidSpans(run, built), run.pts, opts.inside) : solidSpans(run, built);
  const growth = runGrowth(run, t);
  /** A box from a to b (center line) at height y0..y0+h, thickness th. */
  const beam = (ax: number, az: number, bx: number, bz: number, y0: number, h: number, th: number, m: KitMaterialId, sag = 0) => {
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-4) return;
    const ya = ground(ax, az), yb = ground(bx, bz);
    const g = new THREE.BoxGeometry(l, h, th).translate(0, h / 2, 0);
    g.rotateZ(Math.atan2(yb - ya, l)).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, (ya + yb) / 2 + y0 - sag, (az + bz) / 2);
    add(m, g);
  };
  /**
   * `beam` for a low earthwork laid on lumpy ground (a drain's bed and lips): the box is sunk into the ground wherever the terrain
   * bulges or sags between its ends, so a piece never floats over a hollow nor pokes out of a rise as a loose strip.
   */
  const beamFit = (ax: number, az: number, bx: number, bz: number, y0: number, h: number, th: number, m: KitMaterialId) => {
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-4) return;
    const ya = ground(ax, az), yb = ground(bx, bz), mean = (ya + yb) / 2;
    let low = mean, high = mean;
    for (const f of [0.25, 0.5, 0.75]) for (const sd of [-0.5, 0, 0.5]) {
      const x = ax + (bx - ax) * f + (az - bz) / l * th * sd, z = az + (bz - az) * f + (bx - ax) / l * th * sd, y = ground(x, z), ly = ya + (yb - ya) * f;
      low = Math.min(low, mean + (y - ly)); high = Math.max(high, mean + (y - ly));
    }
    const sink = 0.03 + (mean - low), rise = Math.max(0, high - mean);
    const hh = h + sink + rise * 0.5;
    const g = new THREE.BoxGeometry(l, hh, th).translate(0, hh / 2, 0);
    g.rotateZ(Math.atan2(yb - ya, l)).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, mean + y0 - sink, (az + bz) / 2);
    add(m, g);
  };
  const post = (x: number, z: number, h: number, r: number, m: KitMaterialId, round = false) => {
    const y = ground(x, z) - 0.02;
    add(m, round ? new THREE.CylinderGeometry(r, r * 1.1, h + 0.02, 7).translate(x, y + (h + 0.02) / 2, z) : new THREE.BoxGeometry(r * 2, h + 0.02, r * 2).translate(x, y + (h + 0.02) / 2, z));
  };
  /** Arc length of each polyline vertex (0 first): a wall bay must never straddle one, or its chord cuts the corner. */
  const vertexS: number[] = [0];
  for (let i = 1; i < run.pts.length; i++) vertexS.push(vertexS[i - 1] + Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][1] - run.pts[i - 1][1]));
  /** A span cut at the polyline's vertices: [s0, s1] pieces that are each one straight line. */
  const straightPieces = ([s0, s1]: [number, number]): Array<[number, number]> => {
    const cuts = vertexS.filter(v => v > s0 + 1e-4 && v < s1 - 1e-4);
    const edges = [s0, ...cuts, s1], out: Array<[number, number]> = [];
    for (let i = 1; i < edges.length; i++) out.push([edges[i - 1], edges[i]]);
    return out;
  };
  /** Point at s heading into the piece that starts there (`along` at a vertex would give the direction of the piece before it). */
  const alongIn = (s: number) => along(run.pts, s + 1e-5);
  /** Bays along the spans at a spacing: f(a, b) for each bay, posts at both ends. Bays break at every corner so the wall turns it with a post. */
  const bays = (spacing: number, f: (a: ReturnType<typeof along>, b: ReturnType<typeof along>, i: number) => void) => {
    let i = 0;
    for (const span of spans) for (const [s0, s1] of straightPieces(span)) {
      const n = Math.max(1, Math.round((s1 - s0) / spacing));
      for (let k = 0; k < n; k++, i++) f(alongIn(s0 + (s1 - s0) * k / n), along(run.pts, s0 + (s1 - s0) * (k + 1) / n - 1e-5), i);
    }
  };
  /** The corners inside a span (polyline vertices a wall passes round): the walls that are thick fill the outside of the turn here. */
  const corners = () => spans.flatMap(([s0, s1]) => vertexS.filter(v => v > s0 + 1e-4 && v < s1 - 1e-4).map(v => alongIn(v)));
  /** The same corners with the direction the line arrives in as well as the one it leaves in. */
  const turns = () => spans.flatMap(([s0, s1]) => vertexS.filter(v => v > s0 + 1e-4 && v < s1 - 1e-4).map(v => ({ at: alongIn(v), from: along(run.pts, v - 1e-5) })));
  const spanEnds = () => spans.flatMap(([a, b]) => [along(run.pts, a), along(run.pts, b)]);

  /**
   * A stone wall still going up is raised in steps: the bays at the working end stand lower and step up toward the finished part (toothing), with no coping, post
   * or fighting step until they are topped out, so a wall at 55 percent reads as one being built and not as a finished length cut off.
   */
  const working = run.finishedAt === null && run.kind === 'stone_wall' && spans.length ? along(run.pts, spans[spans.length - 1][1]) : null;
  const raised = (x: number, z: number): number => working ? ([0.2, 0.34, 0.48, 0.62, 0.76, 0.9][Math.round(Math.hypot(x - working.x, z - working.z) / (3 * M))] ?? 1) : 1;
  /**
   * The fighting step behind a palisade, a stone wall or a container wall (sim/standingSurfaces.ts): where the battle sim puts a defender up so a rifle clears
   * the wall, so it is drawn. A plank platform on posts (a stone wall gets a solid ledge of fieldstone), on the inside, a little over a meter wide.
   */
  const drawStep = () => {
    const side = stepSide(run.pts), y = stepHeight(run.kind, def.height);
    if (y <= 0) return;
    const mid = (STEP_NEAR + STEP_FAR) / 2, w = STEP_FAR - STEP_NEAR;
    bays(1.2, (a, b) => {
      if (raised(b.x, b.z) < 0.9) return;   // (not behind a wall course still going up)
      const pa = { x: a.x - a.dz * side * mid, z: a.z + a.dx * side * mid }, pb = { x: b.x - b.dz * side * mid, z: b.z + b.dx * side * mid };
      if (run.kind === 'stone_wall') { beam(pa.x, pa.z, pb.x, pb.z, 0, y, w, 'fieldstone'); return; }
      beam(pa.x, pa.z, pb.x, pb.z, y - 0.03, 0.03, w, 'wood_mid');
      // posts under the planks at the front edge, and a rail along it
      const fx = (p: typeof pa, q: { dz: number }) => p.x - q.dz * side * (w / 2 - 0.015), fz = (p: typeof pa, q: { dx: number }) => p.z + q.dx * side * (w / 2 - 0.015);
      post(fx(pa, a), fz(pa, a), y - 0.03, 0.012, 'wood_dark');
      post(fx(pb, b), fz(pb, b), y - 0.03, 0.012, 'wood_dark');
    });
  };
  switch (run.kind) {
    case 'split_rail':
      bays(2.4 * M, (a, b) => {
        post(a.x, a.z, 1.2 * M, 0.06 * M, 'wood_mid');
        for (const y of [0.35, 0.7, 1.05]) beam(a.x, a.z, b.x, b.z, y * M, 0.1 * M, 0.08 * M, 'wood_mid');
      });
      for (const e of spanEnds()) post(e.x, e.z, 1.2 * M, 0.06 * M, 'wood_mid');
      break;
    case 'barbed_wire':
      bays(3 * M, (a, b, i) => {
        post(a.x, a.z, 1.3 * M, i % 4 === 0 ? 0.07 * M : 0.025 * M, i % 4 === 0 ? 'wood_dark' : 'paint_green', i % 4 === 0);
        for (const y of [0.35, 0.65, 0.95, 1.22]) beam(a.x, a.z, b.x, b.z, y * M, 0.012 * M, 0.012 * M, 'iron', 0.02 * M);
      });
      for (const e of spanEnds()) post(e.x, e.z, 1.35 * M, 0.08 * M, 'wood_dark', true);
      break;
    case 'woven_wire':
      bays(3.6 * M, (a, b) => {
        post(a.x, a.z, 2.45 * M, 0.08 * M, 'wood_dark', true);
        beam(a.x, a.z, b.x, b.z, 0.05 * M, 2.3 * M, 0.01 * M, 'wire_mesh');
        beam(a.x, a.z, b.x, b.z, 2.32 * M, 0.02 * M, 0.02 * M, 'iron');
      });
      for (const e of spanEnds()) post(e.x, e.z, 2.45 * M, 0.09 * M, 'wood_dark', true);
      break;
    case 'creek_bars': {
      // vertical steel bars in the bed, 15 cm clear apart (water, fish and drift pass), tied by a top rail and a low rail, a post every 2.4 m
      const H = def.height, sp = 0.18 * M;
      for (const [s0, s1] of spans) for (let s = s0; s <= s1 + 1e-6; s += sp) {
        const p = along(run.pts, s), y = ground(p.x, p.z) - 0.08;
        add('iron', new THREE.CylinderGeometry(0.025 * M, 0.025 * M, H + 0.08, 5).translate(p.x, y + (H + 0.08) / 2, p.z));
      }
      bays(2.4 * M, (a, b) => {
        post(a.x, a.z, H + 0.03, 0.05 * M, 'iron');
        beam(a.x, a.z, b.x, b.z, H - 0.02, 0.05 * M, 0.05 * M, 'iron');
        beam(a.x, a.z, b.x, b.z, 0.35 * M, 0.04 * M, 0.04 * M, 'iron');
      });
      for (const e of spanEnds()) post(e.x, e.z, H + 0.03, 0.06 * M, 'iron');
      break;
    }
    case 'chain_link':
      // 1.8 m galvanized mesh on round steel posts, top rail and a tension wire at the foot
      bays(3 * M, (a, b) => {
        post(a.x, a.z, 1.9 * M, 0.04 * M, 'steel', true);
        beam(a.x, a.z, b.x, b.z, 0.08 * M, 1.75 * M, 0.008 * M, 'wire_mesh');
        beam(a.x, a.z, b.x, b.z, 1.82 * M, 0.04 * M, 0.04 * M, 'steel');
        beam(a.x, a.z, b.x, b.z, 0.06 * M, 0.02 * M, 0.02 * M, 'steel');
      });
      for (const e of spanEnds()) post(e.x, e.z, 1.95 * M, 0.06 * M, 'steel', true);
      break;
    case 'wrought_iron':
    case 'iron_barbed': {
      // forged pickets with spear points between stone-capped posts, on a low stone footing; the barbed version adds outward-leaning arms and three strands
      const H = 2.0 * M;
      bays(2.4 * M, (a, b) => {
        post(a.x, a.z, H + 0.15 * M, 0.07 * M, 'iron');
        add('fieldstone', new THREE.BoxGeometry(0.2 * M, 0.2 * M, 0.2 * M).translate(a.x, ground(a.x, a.z) + 0.07 * M, a.z));
        beam(a.x, a.z, b.x, b.z, 0.15 * M, 0.2 * M, 0.1 * M, 'fieldstone');
        beam(a.x, a.z, b.x, b.z, 0.3 * M, 0.04 * M, 0.04 * M, 'iron');
        beam(a.x, a.z, b.x, b.z, H - 0.12 * M, 0.04 * M, 0.04 * M, 'iron');
        const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(l / (0.12 * M)));
        for (let k = 1; k < n; k++) {
          const f = k / n, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, y = ground(x, z);
          add('iron', new THREE.CylinderGeometry(0.012 * M, 0.012 * M, H - 0.25 * M, 4).translate(x, y + 0.3 * M + (H - 0.25 * M) / 2, z));
          add('iron', new THREE.ConeGeometry(0.025 * M, 0.12 * M, 4).translate(x, y + H - 0.01 * M, z));
        }
        if (run.kind === 'iron_barbed') {
          const ox = a.dz * 0.18 * M, oz = -a.dx * 0.18 * M;    // outward (right of the run)
          for (const y of [0.18, 0.33, 0.48]) beam(a.x + ox, a.z + oz, b.x + ox, b.z + oz, H + y * M, 0.012 * M, 0.012 * M, 'iron', 0.02 * M);
          add('iron', new THREE.BoxGeometry(0.2 * M, 0.04 * M, 0.04 * M).rotateY(-Math.atan2(a.dz, a.dx) + Math.PI / 2).translate(a.x + ox * 0.5, ground(a.x, a.z) + H + 0.1 * M, a.z + oz * 0.5));
        }
      });
      for (const e of spanEnds()) post(e.x, e.z, H + 0.2 * M, 0.09 * M, 'iron');
      break;
    }
    case 'bar_fence': {
      // plain black bars between top and bottom rails, round-capped posts every 2.4 m, a low concrete curb: no spear points, nothing to catch a coat
      const H = 2.4 * M;
      bays(2.4 * M, (a, b) => {
        post(a.x, a.z, H + 0.05 * M, 0.06 * M, 'iron');
        add('iron', new THREE.SphereGeometry(0.075 * M, 8, 5).translate(a.x, ground(a.x, a.z) + H + 0.08 * M, a.z));
        beam(a.x, a.z, b.x, b.z, 0, 0.22 * M, 0.2 * M, 'concrete');
        beam(a.x, a.z, b.x, b.z, 0.3 * M, 0.05 * M, 0.05 * M, 'iron');
        beam(a.x, a.z, b.x, b.z, H - 0.14 * M, 0.06 * M, 0.05 * M, 'iron');
        const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(l / (0.11 * M)));
        for (let k = 1; k < n; k++) {
          const f = k / n, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, y = ground(x, z);
          add('iron', new THREE.CylinderGeometry(0.011 * M, 0.011 * M, H - 0.22 * M, 4).translate(x, y + 0.22 * M + (H - 0.22 * M) / 2, z));
        }
      });
      for (const e of spanEnds()) post(e.x, e.z, H + 0.1 * M, 0.08 * M, 'iron');
      break;
    }
    case 'steel_wall':
    case 'electric_steel': {
      // 2.8 m steel plate panels bolted to concrete posts on a poured footing; razor wire (and, electrified, an energized wire on stand-offs with warning signs)
      const H = 2.8 * M;
      bays(3 * M, (a, b, i) => {
        post(a.x, a.z, H + 0.1 * M, 0.09 * M, 'concrete');
        beam(a.x, a.z, b.x, b.z, -0.05 * M, 0.35 * M, 0.2 * M, 'concrete');
        beam(a.x, a.z, b.x, b.z, 0.25 * M, H - 0.25 * M, 0.04 * M, 'steel');
        beam(a.x, a.z, b.x, b.z, H - 0.02 * M, 0.04 * M, 0.06 * M, 'iron');
        const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(l / (0.2 * M)));
        for (let k = 0; k < n; k++) {   // razor-wire coils along the top
          const f = (k + 0.5) / n, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
          add('steel', new THREE.TorusGeometry(0.12 * M, 0.012 * M, 4, 10).rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate(x, ground(x, z) + H + 0.14 * M, z));
        }
        if (run.kind === 'electric_steel') {
          for (const y of [0.3, 0.6]) beam(a.x, a.z, b.x, b.z, H + y * M, 0.012 * M, 0.012 * M, 'copper');
          add('paint_yellow', new THREE.BoxGeometry(0.02 * M, 0.3 * M, 0.3 * M).translate(a.x, ground(a.x, a.z) + 1.5 * M, a.z));   // a warning sign on every post
          post(a.x, a.z, H + 0.7 * M, 0.02 * M, 'iron');
        }
        void i;
      });
      for (const e of spanEnds()) post(e.x, e.z, H + 0.15 * M, 0.11 * M, 'concrete');
      break;
    }
    case 'link_walk_earthen': case 'link_walk_geodesic': case 'link_walk_glass': case 'link_walk_arcology': {
      // a dome link's walkway (sim/dome/links.ts): a sealed tube clad in the shell of the dome it joins (the stronger of the two): glass in a steel gridshell, twin-wall
      // polycarbonate in an aluminum frame with triangulated braces, armored panels in a dark space frame with a solid armored band, or an earth-covered adobe box under sod.
      // A plank deck, structural ribs every bay, a lit interior. No open mesh, no timber roof.
      const tier = run.kind.slice(10) as 'earthen' | 'geodesic' | 'glass' | 'arcology';
      const big = tier === 'arcology', { H, iw, FLH } = walkTube(tier), hw2 = iw / 2 + 0.07 * M;
      const panel: KitMaterialId = tier === 'glass' ? 'glass' : tier === 'geodesic' ? 'polycarb' : tier === 'arcology' ? 'arcology' : 'adobe';
      const frame: KitMaterialId = tier === 'geodesic' ? 'aluminum' : tier === 'earthen' ? 'plaster' : 'steel';
      const solid = tier === 'earthen';
      bays(3 * M, (a, b, _i) => {
        const nx = -a.dz, nz = a.dx, side = (u: number, p: typeof a) => ({ x: p.x + nx * u, z: p.z + nz * u });
        const len = Math.hypot(b.x - a.x, b.z - a.z), mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        for (const u of [-hw2, hw2]) {
          const A = side(u, a), B = side(u, b);
          if (!solid) {
            beam(A.x, A.z, B.x, B.z, FLH - 0.1 * M, 0.1 * M, 0.09 * M, frame);                       // sill chord
            beam(A.x, A.z, B.x, B.z, FLH + H - 0.09 * M, 0.09 * M, 0.09 * M, frame);               // top chord
            beam(A.x, A.z, B.x, B.z, FLH + H * 0.5, 0.05 * M, 0.06 * M, frame);                     // mid rail: the gridshell's parallel
            post(A.x, A.z, H + FLH, 0.045 * M, frame);                                               // rib post
            // the glazing, closed to the sill (no open mesh)
            beam(A.x, A.z, B.x, B.z, FLH, H - 0.1 * M, 0.014 * M, panel);
            if (tier === 'glass') beam(A.x, A.z, B.x, B.z, FLH + 0.4 * M, H - 0.5 * M, 0.02 * M, 'polycarb');   // the laminate's milky interlayer: the glazing reads as a closed skin, not open frames
            if (tier === 'geodesic') {                                                               // triangulated braces: a diagonal in each panel, alternating
              const l = len, ang = Math.atan2(H - 0.2 * M, l);
              const g = new THREE.BoxGeometry(Math.hypot(l, H - 0.2 * M), 0.035 * M, 0.035 * M).rotateZ((u > 0 ? 1 : -1) * ang);
              g.rotateY(-Math.atan2(B.z - A.z, B.x - A.x)).translate(mid.x + nx * u, ground(mid.x, mid.z) + FLH + H / 2, mid.z + nz * u);
              add(frame, g);
            }
            if (tier === 'glass') beam(A.x, A.z, B.x, B.z, FLH + H * 0.25, 0.04 * M, 0.05 * M, frame); // a second parallel: the gridshell's meridian pattern
            if (big) beam(A.x, A.z, B.x, B.z, FLH, 0.9 * M, 0.06 * M, 'steel');                      // the armored band, solid to waist height
            else beam(A.x, A.z, B.x, B.z, FLH, 0.4 * M, 0.05 * M, frame);                            // a solid sill panel under the glazing: the tube reads as closed
          } else {
            beam(A.x, A.z, B.x, B.z, FLH - 0.1 * M, H + 0.1 * M, 0.5 * M, panel);                    // a thick adobe wall, plastered
            beam(A.x, A.z, B.x, B.z, FLH + H * 0.55, 0.04 * M, 0.52 * M, frame);                     // a plaster course line
          }
        }
        // the footing skirt: a low concrete band down each side from the floor to a little under the ground, so the tube sits on the ground and no daylight shows under it
        for (const u of [-hw2, hw2]) { const A = side(u, a), B = side(u, b); beam(A.x, A.z, B.x, B.z, -0.04, FLH + 0.04, 0.05 * M, 'concrete'); }
        // the roof: a closed panel across the span, with a rib over it (an earth-covered corridor takes a deep sod roof)
        const span = iw + 0.2 * M;
        beam(a.x, a.z, b.x, b.z, FLH + H, 0.03 * M, span, panel);
        if (tier === 'glass') beam(a.x, a.z, b.x, b.z, FLH + H - 0.02 * M, 0.02 * M, span, 'polycarb');
        beam(a.x, a.z, b.x, b.z, FLH + H + 0.03 * M, solid ? 0.16 * M : 0.03 * M, solid ? span + 0.1 * M : 0.09 * M, solid ? 'hedge' : frame);
        // the lining: a plastered ceiling between the walls, lit by the bulbs under it (the underside of the cladding has no light of its own and printed pure black, day and night)
        if (solid || big) beam(a.x, a.z, b.x, b.z, FLH + H - 0.035 * M, 0.03 * M, solid ? iw - 0.32 * M : iw, lit ? 'link_ceiling' : 'plaster');
        // the floor: chords, then a plank deck
        beam(a.x, a.z, b.x, b.z, FLH - 0.12 * M, 0.06 * M, span, tier === 'earthen' ? 'fieldstone' : 'steel');
        beam(a.x, a.z, b.x, b.z, FLH - 0.06 * M, 0.025 * M, iw, 'deck');
        // the walls and the floor inside, as those bulbs light them (gfx155: only the ceiling was lit, between black walls at night). A thin sheet with one bay of baked lamplight; no real light
        if (lit) {
          // (across positions u0 / u1 and heights y0 / y1 of its lower and upper v edges; it faces the inside)
          const ya = ground(a.x, a.z), yb = ground(b.x, b.z);
          const quad = (u0: number, y0: number, u1: number, y1: number, v0: number, v1: number, m: 'link_lining' | 'link_haze' = 'link_lining'): void => {
            const A0 = side(u0, a), B0 = side(u0, b), A1 = side(u1, a), B1 = side(u1, b);
            const p = [[A0.x, ya + y0, A0.z, 0, v0], [B0.x, yb + y0, B0.z, 1, v0], [B1.x, yb + y1, B1.z, 1, v1], [A1.x, ya + y1, A1.z, 0, v1]];
            const g = new THREE.BufferGeometry(), tri = ((u0 > 0) !== (u0 === u1) ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(q => p[q]);
            g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(0, 3)), 3));
            g.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(3)), 2)); g.userData.keepUV = true;
            add(m, g);
          };
          const iu = hw2 - 0.29 * M, fu = solid ? iu : iw / 2, fy = FLH - 0.03 * M;   // (just clear of the wall's face and its plaster course, and of the planks)
          if (solid) for (const sg of [-1, 1]) quad(sg * iu, fy, sg * iu, FLH + H, LINING_WALL_V, 1);
          quad(fu, fy, -fu, fy, 0.005, LINING_FLOOR_V - 0.005);
          quad(fu, fy + 0.002, -fu, fy + 0.002, 0.01, 0.49, 'link_haze');   // the pool under the bay's lamp, at night
          if (!solid) {
            // a glazed tube: a thin sheet on the inner face of every sill, rail, post and brace, lit by the bay's own bulb, and the lamplight standing in the glass (dome159: a warm plank floor between cold black frames)
            const e = 0.003, sheet = (m: 'link_frame' | 'link_haze', sg: number, inn: number, at: ReadonlyArray<readonly [number, number]>): void => {   // corners as (share of the bay, height over the floor), counterclockwise seen from outside
              const p = at.map(([k, h]) => { const Q = side(sg * (hw2 - inn), { ...a, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }); return [Q.x, ya + (yb - ya) * k + FLH + h, Q.z, k, m === 'link_haze' ? 0.51 + 0.48 * h / H : Math.min(0.98, Math.max(0.02, h / H))]; });
              const g = new THREE.BufferGeometry(), tri = (sg > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map(q => p[q]);
              g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(0, 3)), 3));
              g.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(3)), 2)); g.userData.keepUV = true;
              add(m, g);
            };
            /** Four corners (across, height over the floor, share of the bay), wound the other way round when `flip`. */
            const flat4 = (at: ReadonlyArray<readonly [number, number, number]>, flip: boolean): void => {
              const p = at.map(([u, h, k]) => { const Q = side(u, { ...a, x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }); return [Q.x, ya + (yb - ya) * k + FLH + h, Q.z, k, Math.min(0.98, Math.max(0.02, h / H))]; });
              const g = new THREE.BufferGeometry(), tri = (flip ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map(q => p[q]);
              g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(0, 3)), 3));
              g.setAttribute('uv', new THREE.Float32BufferAttribute(tri.flatMap(q => q.slice(3)), 2)); g.userData.keepUV = true;
              add('link_frame', g);
            };
            { const w = 0.045 * M, y = H - 0.025 * M; flat4([[-w, y, 0], [w, y, 0], [w, y, 1], [-w, y, 1]], false); }   // the ridge over the bulbs, from below
            const bar = (sg: number, y0: number, h: number, th: number): void => sheet('link_frame', sg, th / 2 + e, [[0, y0], [1, y0], [1, y0 + h], [0, y0 + h]]);
            const sill = big ? 0.9 * M : 0.4 * M, pw = 0.045 * M / len;
            for (const sg of [-1, 1]) {
              bar(sg, 0, sill, big ? 0.06 * M : 0.05 * M);
              bar(sg, H - 0.09 * M, 0.09 * M, 0.09 * M);
              bar(sg, H * 0.5, 0.05 * M, 0.06 * M);
              if (tier === 'glass') bar(sg, H * 0.25, 0.04 * M, 0.05 * M);
              sheet('link_frame', sg, 0.045 * M + e, [[0, 0], [pw, 0], [pw, H], [0, H]]);                 // the post stands half in this bay, half in the one before
              sheet('link_frame', sg, 0.045 * M + e, [[1 - pw, 0], [1, 0], [1, H], [1 - pw, H]]);
              for (const k of [pw + e / len, 1 - pw - e / len]) flat4([[sg * (hw2 - 0.048 * M), 0, k], [sg * hw2, 0, k], [sg * hw2, H, k], [sg * (hw2 - 0.048 * M), H, k]], (sg > 0) !== (k < 0.5));   // the post's own two faces, seen along the tube
              if (tier === 'geodesic') { const t = 0.0175 * M, y0 = 0.1 * M, y1 = H - 0.1 * M; sheet('link_frame', sg, t + e, sg > 0 ? [[0, y0 - t], [1, y1 - t], [1, y1 + t], [0, y0 + t]] : [[0, y1 - t], [1, y0 - t], [1, y0 + t], [0, y1 + t]]); }
              if (!big) sheet('link_haze', sg, 0.02 * M, [[0, sill], [1, sill], [1, H - 0.09 * M], [0, H - 0.09 * M]]);
            }
          }
        }
        // a ceiling light at the middle of the bay (lit with power)
        add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.075 * M, 10, 7).scale(1, 0.7, 1).translate(mid.x, ground(mid.x, mid.z) + FLH + H - 0.18 * M, mid.z));
      });
      break;
    }
    case 'covered_walkway': {
      // an enclosed steel walkway on trusses between two yards (SCALE v2: 2 m inside width, 2.6 m to the roof): portal frames every 3 m, X-bracing,
      // mesh below and glass above, a handrail inside, a roof with a ridge cap, pendant lights (lit only with power)
      const W = 2.0 * M, H = 2.6 * M, FL = 0.5 * M, hw = W / 2 + 0.06 * M;
      const floorY = FL;
      bays(3 * M, (a, b, i) => {
        const nx = -a.dz, nz = a.dx;                                     // lateral (left of the run)
        const side = (u: number, p: typeof a) => ({ x: p.x + nx * u, z: p.z + nz * u });
        for (const u of [-hw, hw]) {
          const A = side(u, a), B = side(u, b);
          post(A.x, A.z, H + FL, 0.05 * M, 'steel');                                 // square steel column on its pier
          add('concrete', new THREE.BoxGeometry(0.28 * M, FL * 0.6, 0.28 * M).translate(A.x, ground(A.x, A.z) + FL * 0.3 - 0.01, A.z));
          beam(A.x, A.z, B.x, B.z, floorY - 0.1 * M, 0.1 * M, 0.09 * M, 'steel');    // floor chord
          beam(A.x, A.z, B.x, B.z, floorY + H - 0.09 * M, 0.09 * M, 0.09 * M, 'steel');   // top chord
          // X-bracing in the side panel
          const l = Math.hypot(B.x - A.x, B.z - A.z), ang = Math.atan2(H - 0.35 * M, l);
          for (const sgn of [1, -1]) {
            const g = new THREE.BoxGeometry(Math.hypot(l, H - 0.35 * M), 0.04 * M, 0.04 * M).rotateZ(sgn * ang).translate(0, 0, 0);
            g.rotateY(-Math.atan2(B.z - A.z, B.x - A.x)).translate((A.x + B.x) / 2, ground((A.x + B.x) / 2, (A.z + B.z) / 2) + floorY + H / 2 - 0.05 * M, (A.z + B.z) / 2);
            add('steel', g);
          }
          // mesh below the handrail, glass above
          beam(A.x, A.z, B.x, B.z, floorY + 0.05 * M, 1.0 * M, 0.012 * M, 'wire_mesh');
          beam(A.x, A.z, B.x, B.z, floorY + 1.05 * M, H - 1.2 * M, 0.012 * M, 'glass');
          // handrail inside at hip height
          const inn = u > 0 ? -0.1 * M : 0.1 * M, RA = side(u + inn, a), RB = side(u + inn, b);
          beam(RA.x, RA.z, RB.x, RB.z, floorY + 0.95 * M, 0.04 * M, 0.04 * M, 'iron');
        }
        // roof: portal beam across at each frame, then a shallow gabled roof of two sheets and a ridge cap
        const L = side(-hw - 0.15 * M, a), R = side(hw + 0.15 * M, a);
        beam(L.x, L.z, R.x, R.z, floorY + H - 0.05 * M, 0.1 * M, 0.08 * M, 'steel');
        const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        for (const sgn of [-1, 1]) {
          const half = hw + 0.15 * M, rise = 0.18 * M, slope = Math.atan2(rise, half);
          const g = new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z) + 0.02 * M, 0.03 * M, Math.hypot(half, rise)).rotateX(sgn * slope).translate(0, rise / 2 + 0.03 * M, sgn * half / 2);
          g.rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate(mid.x, ground(mid.x, mid.z) + floorY + H, mid.z);
          add('metal_roof', g);
        }
        beam(a.x, a.z, b.x, b.z, floorY + H + 0.17 * M, 0.04 * M, 0.06 * M, 'steel');
        // floor: steel grating on the chords, a plank of deck down the middle
        beam(a.x, a.z, b.x, b.z, floorY - 0.12 * M, 0.06 * M, W, 'steel');
        beam(a.x, a.z, b.x, b.z, floorY - 0.06 * M, 0.025 * M, W * 0.8, 'deck');
        // pendant light on a cord at the middle of the bay
        add('iron', new THREE.CylinderGeometry(0.004, 0.004, 0.35 * M, 4).translate(mid.x, ground(mid.x, mid.z) + floorY + H - 0.2 * M, mid.z));
        add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.075 * M, 10, 7).scale(1, 0.8, 1).translate(mid.x, ground(mid.x, mid.z) + floorY + H - 0.42 * M, mid.z));
        void i;
      });
      // a bend: the two straight bays leave a notch on the outside of the turn (and overlap inside), so each side wall is carried around the mitre point,
      // and the floor and the roof are a wedge to it; a column stands on the mitre
      for (const { at: o, from: f } of turns()) {
        const nA: [number, number] = [-f.dz, f.dx], nB: [number, number] = [-o.dz, o.dx];
        const k = 1 + nA[0] * nB[0] + nA[1] * nB[1];
        if (k < 0.15) continue;                                         // a hairpin: no mitre (the tool never lays one)
        for (const u of [-hw, hw]) {
          const PA = { x: o.x + nA[0] * u, z: o.z + nA[1] * u }, PB = { x: o.x + nB[0] * u, z: o.z + nB[1] * u }, Mx = { x: o.x + (nA[0] + nB[0]) * u / k, z: o.z + (nA[1] + nB[1]) * u / k };
          for (const [A, B] of [[PA, Mx], [Mx, PB]] as const) {
            beam(A.x, A.z, B.x, B.z, floorY - 0.1 * M, 0.1 * M, 0.09 * M, 'steel');
            beam(A.x, A.z, B.x, B.z, floorY + H - 0.09 * M, 0.09 * M, 0.09 * M, 'steel');
            beam(A.x, A.z, B.x, B.z, floorY + 0.05 * M, 1.0 * M, 0.012 * M, 'wire_mesh');
            beam(A.x, A.z, B.x, B.z, floorY + 1.05 * M, H - 1.2 * M, 0.012 * M, 'glass');
          }
          post(Mx.x, Mx.z, H + FL, 0.05 * M, 'steel');
          // the floor and the roof over the notch: a wedge between the two ends and the mitre
          const gy = ground(o.x, o.z), wedge = (m: KitMaterialId, y: number, th: number) => {
            const pos: number[] = [];
            /** One triangle of the slab, wound so its face looks up (`up`) or down. */
            const tri = (a: Pt, b: Pt, c: Pt, yy: number, up: boolean) => {
              const ny = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
              const q = (ny > 0) === up ? [a, b, c] : [a, c, b];
              for (const [x, z] of q) pos.push(x, gy + yy, z);
            };
            for (const [a, b, c] of [[[o.x, o.z], [PA.x, PA.z], [Mx.x, Mx.z]], [[o.x, o.z], [Mx.x, Mx.z], [PB.x, PB.z]]] as Array<[Pt, Pt, Pt]>) { tri(a, b, c, y + th, true); tri(a, b, c, y, false); }
            const g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            g.computeVertexNormals();
            add(m, g);
          };
          wedge('steel', floorY - 0.12 * M, 0.06 * M);
          wedge('metal_roof', floorY + H, 0.03 * M);
        }
      }
      for (const e of spanEnds()) {   // the door frame at each end where it meets a wall: a steel portal and a threshold step
        const nx = -e.dz, nz = e.dx;
        for (const u of [-hw, hw]) post(e.x + nx * u, e.z + nz * u, H + FL + 0.05 * M, 0.07 * M, 'steel');
        beam(e.x + nx * -hw, e.z + nz * -hw, e.x + nx * hw, e.z + nz * hw, floorY + H, 0.1 * M, 0.12 * M, 'steel');
        add('concrete', new THREE.BoxGeometry(W, 0.3 * M, 0.5 * M).rotateY(-Math.atan2(e.dz, e.dx) + Math.PI / 2).translate(e.x - e.dx * 0.1 * M, ground(e.x, e.z) + 0.15 * M, e.z - e.dz * 0.1 * M));
      }
      break;
    }
    case 'concrete_wall': {
      // a 3.5 m poured wall in LEVEL panels (3 m bays, each set at the high point of its bay) on a stepped poured plinth that fills down to the ground on slopes and dips;
      // form-tie shadow lines, a pilaster at each joint, a capped top
      const H = 3.5 * M;
      bays(3 * M, (a, b) => {
        const len = Math.hypot(b.x - a.x, b.z - a.z), yaw = -Math.atan2(b.z - a.z, b.x - a.x), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const samples = [0, 0.25, 0.5, 0.75, 1].map(f => ground(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
        const hi = Math.max(...samples), lo = Math.min(...samples) - 0.06;
        const box = (l: number, h: number, w: number, y0: number, m: KitMaterialId) => add(m, new THREE.BoxGeometry(l, h, w).translate(0, h / 2, 0).rotateY(yaw).translate(mx, y0, mz));
        box(len + 0.004, hi - lo + 0.03, 0.34 * M, lo, 'concrete');                 // the plinth step, from the lowest ground to the panel's base
        box(len, H, 0.3 * M, hi + 0.02, 'concrete');                                   // the level panel
        box(len + 0.01, 0.12 * M, 0.42 * M, hi + 0.02 + H - 0.02 * M, 'concrete');    // the cap
        box(len + 0.002, 0.03 * M, 0.32 * M, hi + 0.02 + H * 0.5, 'wet_concrete');    // form-tie lines
        box(len + 0.002, 0.03 * M, 0.32 * M, hi + 0.02 + H * 0.82, 'wet_concrete');
        const off = 0.17 * M;
        for (const sd of [-1, 1]) add('concrete', new THREE.BoxGeometry(0.24 * M, H, 0.12 * M).translate(0, H / 2, 0).rotateY(-Math.atan2(a.dz, a.dx)).translate(a.x - a.dz * off * sd, hi + 0.02, a.z + a.dx * off * sd));   // pilasters at the joint
      });
      for (const e of spanEnds()) post(e.x, e.z, H + 0.1 * M, 0.2 * M, 'concrete');
      break;
    }
    case 'wall_walk': {
      // a steel patrol deck on top of a container / steel / concrete wall (sim/walkway.ts): grating on stringers, a handrail with a mesh panel and kick plate each side,
      // brackets under it where the wall is thin, a lamp on every fourth post, and a steel stair up from the inside at each access point. Guards walk it (peopleGoals 'watch').
      const host = opts.hostKind ?? 'container_wall', hdef = PERIMETER[host];
      const HW = hdef.height;                                                // the wall's top above its footing, world units
      const DW = DECK_W, RH = 1.1 * M;
      const closedRing = run.pts.length > 3 && Math.hypot(run.pts[0][0] - run.pts.at(-1)![0], run.pts[0][1] - run.pts.at(-1)![1]) < 0.6;
      const p0 = along(run.pts, Math.min(0.3, wl / 2)), left0 = { x: p0.x - p0.dz * 0.3, z: p0.z + p0.dx * 0.3 };
      const inSign = closedRing ? (insideRing(run.pts, left0.x, left0.z) ? 1 : -1) : 1;
      // thick walls carry the deck on top (centered); thin ones carry it on brackets, set back inside
      const contLike = host === 'container_wall' || host === 'container_stack';
      const thick = contLike || host === 'concrete_wall' || host === 'stone_wall';
      const off = deckShape(host).off;       // (the same numbers lay out the guards' route: walkwayLayout.ts)
      const gx = (a: ReturnType<typeof along>, u: number) => a.x - a.dz * u * inSign, gz = (a: ReturnType<typeof along>, u: number) => a.z + a.dx * u * inSign;
      /** The top of the wall at a bay: containers and concrete panels are level at the high point of their bay, steel plate follows the ground. */
      const level = (a: ReturnType<typeof along>, b: ReturnType<typeof along>) => {
        const hi = Math.max(...[0, 0.25, 0.5, 0.75, 1].map(f => ground(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f)));
        return contLike ? hi + 0.015 + HW : host === 'concrete_wall' ? hi + 0.02 + HW + 0.12 * M : host === 'stone_wall' ? hi + 0.02 + HW + 0.2 * M : null;
      };
      const seg3 = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, th: number, m: KitMaterialId) => {
        const d = new THREE.Vector3(x1 - x0, y1 - y0, z1 - z0), l = d.length();
        if (l < 1e-5) return;
        const g = new THREE.BoxGeometry(l, th, th).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize()));
        add(m, g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2));
      };
      const access = walkwayAccess(run);
      const bayLen = deckShape(host).bayLen;
      let lampK = 0;
      /** Night lamp pools (fx/lampPool.ts): one on the deck under each deck lamp, one at each stair foot; drawn only with power. */
      const pools: PoolQuad[] = [];
      for (const [s0, s1] of spans) {
        const n = bayCount(s0, s1, bayLen);
        for (let i = 0; i < n; i++) {
          const sa = s0 + (s1 - s0) * i / n, sb = s0 + (s1 - s0) * (i + 1) / n;
          const a = along(run.pts, sa), b = along(run.pts, sb), mid = (sa + sb) / 2;
          const lvl = level(a, b), yA = lvl ?? ground(a.x, a.z) + HW, yB = lvl ?? ground(b.x, b.z) + HW;
          const ca = { x: gx(a, off), z: gz(a, off) }, cb = { x: gx(b, off), z: gz(b, off) };
          // the deck: grating on two stringers
          const slope = Math.atan2(yB - yA, Math.hypot(cb.x - ca.x, cb.z - ca.z)), l = Math.hypot(cb.x - ca.x, cb.z - ca.z, yB - yA);
          const place = (g: THREE.BufferGeometry, u: number, y: number, m: KitMaterialId) => {
            const ox = -a.dz * u * inSign, oz = a.dx * u * inSign;
            g.rotateZ(slope).rotateY(-Math.atan2(cb.z - ca.z, cb.x - ca.x)).translate((ca.x + cb.x) / 2 + ox, (yA + yB) / 2 + y, (ca.z + cb.z) / 2 + oz);
            add(m, g);
          };
          place(new THREE.BoxGeometry(l, 0.04 * M, DW), 0, 0.02 * M, 'steel');                         // the deck plate (grating)
          place(new THREE.BoxGeometry(l, 0.06 * M, 0.06 * M), -DW / 2 + 0.05 * M, -0.05 * M, 'iron'); // stringers under it
          place(new THREE.BoxGeometry(l, 0.06 * M, 0.06 * M), DW / 2 - 0.05 * M, -0.05 * M, 'iron');
          for (const side of [-1, 1]) {
            const u = side * (DW / 2 - 0.02 * M);
            // the inner side (toward the compound) is open where a stair comes up
            const isInner = side === 1;
            const stairHere = isInner && access.some(q => Math.abs(q.at - mid) < (sb - sa) / 2 + 0.5 * M);
            place(new THREE.BoxGeometry(l, 0.18 * M, 0.02 * M), u, 0.1 * M, 'steel');                    // kick plate
            if (!stairHere) {
              place(new THREE.BoxGeometry(l, 0.03 * M, 0.03 * M), u, RH, 'iron');                         // handrail
              place(new THREE.BoxGeometry(l, 0.02 * M, 0.02 * M), u, RH * 0.55, 'iron');                  // mid rail
              if (!isInner) place(new THREE.BoxGeometry(l, RH * 0.5, 0.01 * M), u, RH * 0.25 + 0.2 * M, 'wire_mesh');   // the outer side is meshed
            }
          }
          // the host's razor wire: loose coils laid along the outer rail, outside the guards' mesh
          if (opts.hostRazor) {
            // (low-poly: an open 8-sided drum per coil every half metre, 16 triangles, not a torus every 26 cm at 72: the wall is long)
            const cl = Math.hypot(cb.x - ca.x, cb.z - ca.z), cn = Math.max(2, Math.round(cl / (0.5 * M))), th = Math.atan2(b.x - a.x, b.z - a.z), uo = off - DW / 2 - 0.02 * M;
            for (let k = 0; k < cn; k++) {
              const f = (k + 0.5) / cn, wx = a.x + (b.x - a.x) * f - a.dz * uo * inSign, wz = a.z + (b.z - a.z) * f + a.dx * uo * inSign;
              add('steel', new THREE.CylinderGeometry(0.17 * M, 0.17 * M, 0.3 * M, 8, 1, true).rotateX(Math.PI / 2).rotateY(th).translate(wx, yA + (yB - yA) * f + RH + 0.17 * M, wz));
            }
          }
          // posts at the bay end (a post every 3 m: containers get three more along their length)
          const posts = contLike ? 4 : 1;
          for (let k = 0; k <= posts; k++) {
            if (k === 0 && i > 0 && !contLike) continue;
            const f = k / posts, px = a.x + (b.x - a.x) * f, pz = a.z + (b.z - a.z) * f, py = yA + (yB - yA) * f;
            const pa = { x: px, z: pz, dx: a.dx, dz: a.dz };
            for (const side of [-1, 1]) {
              const u = off + side * (DW / 2 - 0.02 * M), sx = gx(pa, u), sz = gz(pa, u);
              add('iron', new THREE.BoxGeometry(0.03 * M, RH, 0.03 * M).translate(sx, py + RH / 2 + 0.03 * M, sz));
            }
            // a lamp on the inner rail every fourth post
            if (lampK++ % 4 === 0) {
              const sx = gx(pa, off + DW / 2), sz = gz(pa, off + DW / 2);
              add('steel', new THREE.CylinderGeometry(0.006, 0.006, 0.4 * M, 4).translate(sx, py + RH + 0.18 * M, sz));
              add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.06 * M, 8, 6).scale(1, 0.7, 1).translate(sx, py + RH + 0.4 * M, sz));
              if (lit) pools.push({ x: gx(pa, off), y: py + 0.05 * M, z: gz(pa, off), size: 3.8 * M });
            }
          }
          // brackets under a deck set back on a thin wall: a diagonal steel brace every bay
          if (!thick) {
            const bx = (a.x + b.x) / 2, bz = (a.z + b.z) / 2, by = (yA + yB) / 2;
            const wall = { x: bx, z: bz, dx: a.dx, dz: a.dz };
            seg3(gx(wall, 0.1 * M), by - 0.7 * M, gz(wall, 0.1 * M), gx(wall, off + DW / 2 - 0.1 * M), by - 0.02 * M, gz(wall, off + DW / 2 - 0.1 * M), 0.05 * M, 'steel');
            seg3(gx(wall, 0.1 * M), by - 0.03 * M, gz(wall, 0.1 * M), gx(wall, off + DW / 2), by - 0.03 * M, gz(wall, off + DW / 2), 0.05 * M, 'steel');
          }
        }
      }
      // the stairs: up from the ground on the inside to the deck, at each access point, with handrails each side
      for (const q of access) {
        if (q.at > built + 1e-6) continue;
        const qa = { x: q.x, z: q.z, dx: q.dx, dz: q.dz };
        const { uIn, steps, run1 } = deckShape(host);
        if (opts.inside && [0, 0.5, 1].some(f => opts.inside!(q.x - q.dz * inSign * (uIn + run1) * f, q.z + q.dx * inSign * (uIn + run1) * f))) continue;   // (a stair whose foot would stand in a dome's ground is left out)
        const topY = (level({ ...qa, x: q.x - q.dx * 0.1, z: q.z - q.dz * 0.1 }, { ...qa, x: q.x + q.dx * 0.1, z: q.z + q.dz * 0.1 }) ?? ground(q.x, q.z) + HW);
        const foot = ground(gx(qa, uIn + run1), gz(qa, uIn + run1));
        const base = Math.min(foot, ground(q.x, q.z));
        const total = topY - base;
        for (let k = 0; k < steps; k++) {
          const u = uIn + run1 * (1 - (k + 0.5) / steps), y = base + total * (k + 1) / steps;
          const sx = gx(qa, u), sz = gz(qa, u);
          add('steel', new THREE.BoxGeometry(0.26 * M, 0.025 * M, 1.0 * M).rotateY(-Math.atan2(q.dz, q.dx) + Math.PI / 2).translate(sx, y - 0.0125 * M, sz));
        }
        for (const side of [-1, 1]) {
          const lat = side * 0.5 * M;
          const lx = (u: number) => gx(qa, u), lz = (u: number) => gz(qa, u);
          // stringer and handrail, offset sideways along the wall
          const sxA = lx(uIn + run1) + q.dx * lat, szA = lz(uIn + run1) + q.dz * lat, sxB = lx(uIn) + q.dx * lat, szB = lz(uIn) + q.dz * lat;
          seg3(sxA, base, szA, sxB, topY - 0.05 * M, szB, 0.05 * M, 'steel');
          seg3(sxA, base + RH, szA, sxB, topY + RH, szB, 0.03 * M, 'iron');
          add('iron', new THREE.BoxGeometry(0.03 * M, RH, 0.03 * M).translate(sxA, base + RH / 2, szA));
        }
        // a landing plate and a gate-width apron at the foot
        add('concrete', new THREE.BoxGeometry(1.4 * M, 0.04 * M, 1.4 * M).rotateY(-Math.atan2(q.dz, q.dx)).translate(gx(qa, uIn + run1 + 0.5 * M), base + 0.02 * M, gz(qa, uIn + run1 + 0.5 * M)));
        // a lamp post at the foot, on the landing beside the stair rail: a pole and a lamp head, and its pool on the landing and the ground around it
        const lpu = uIn + run1 + 0.55 * M, lpx = gx(qa, lpu) + q.dx * 0.62 * M, lpz = gz(qa, lpu) + q.dz * 0.62 * M;
        add('steel', new THREE.CylinderGeometry(0.012, 0.012, 1.9 * M, 5).translate(lpx, base + 0.04 * M + 0.95 * M, lpz));
        add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.06 * M, 8, 6).scale(1, 0.7, 1).translate(lpx, base + 0.04 * M + 1.95 * M, lpz));
        if (lit) pools.push({ x: gx(qa, uIn + run1 + 0.5 * M), y: base + 0.05 * M, z: gz(qa, uIn + run1 + 0.5 * M), size: 4.2 * M });
      }
      deckPools = pools;
      break;
    }
    case 'thorn_hedge': {
      const g = Math.max(0.04, growth), h = def.height * g, w = (0.4 + 1.6 * g) * M;
      let k = 0;
      // the blobs swell with growth: keep them out of a gate's gap (the span ends that are not the run's own ends)
      for (const [s0, s1] of spans) for (let s = s0 + (s0 > 1e-6 ? w * 1.15 : 0); s < s1 - (s1 < wl - 1e-6 ? w * 1.15 : 0); s += 0.32 * M + 0.25 * M * g) {
        const p = along(run.pts, s), side = (k % 2 ? 1 : -1) * 0.25 * M, jitter = Math.sin(k * 12.9898) * 0.5 + 0.5;
        const x = p.x - p.dz * side, z = p.z + p.dx * side, y = ground(x, z);
        const r = w * (0.8 + 0.4 * jitter);
        add(k % 3 === 0 ? 'hedge2' : 'hedge', new THREE.SphereGeometry(r, 10, 7).scale(1, Math.max(0.6, h / r) * (0.85 + 0.3 * jitter), 1).rotateY(jitter * 6).translate(x, y + h * 0.5, z));
        add('wood_dark', new THREE.CylinderGeometry(0.02 * M, 0.03 * M, h * 0.5, 4).translate(x, y + h * 0.25, z));
        if (g > 0.5 && k % 3 === 0) add('hedge_berry', new THREE.IcosahedronGeometry(0.05 * M, 0).translate(x + p.dz * r * 0.9, y + h * (0.4 + 0.4 * jitter), z - p.dx * r * 0.9));
        k++;
      }
      break;
    }
    case 'log_palisade': {
      const d = 0.28 * M;
      for (const [s0, s1] of spans) for (let s = s0 + d / 2; s < s1; s += d) {
        const p = along(run.pts, s), y = ground(p.x, p.z) - 0.04;
        // no two logs alike: a hand's width of height either way, a little lean, a thicker butt here and there, and each turned so the bark does not repeat
        const j1 = Math.sin(s * 97.1), j2 = Math.sin(s * 53.7 + 1.3), j3 = Math.sin(s * 31.9 + 4.1);
        const hh = def.height + 0.04 + j1 * 0.035, rr = d / 2 * (0.93 + 0.1 * j3), lx = j2 * 0.03, lz = j3 * 0.03;
        add('log_end', new THREE.CylinderGeometry(rr, rr * 1.04, hh, 7).translate(0, hh / 2, 0).rotateX(lx).rotateZ(lz).rotateY(j1 * 3).translate(p.x, y, p.z));
        add('log_end', new THREE.ConeGeometry(rr, 0.35 * M, 7).translate(0, hh + 0.175 * M, 0).rotateX(lx).rotateZ(lz).rotateY(j1 * 3).translate(p.x, y, p.z));
      }
      // walkway rail on the inside (left of the run direction)
      bays(2.5 * M, (a, b) => {
        const o = 0.25 * M;
        beam(a.x - a.dz * o, a.z + a.dx * o, b.x - b.dz * o, b.z + b.dx * o, 1.9 * M, 0.15 * M, 0.12 * M, 'wood_dark');
        post(a.x - a.dz * o, a.z + a.dx * o, 1.9 * M, 0.06 * M, 'wood_dark');
      });
      break;
    }
    case 'container_wall':
    case 'container_stack': {
      // used 40 ft boxes end to end, one or two high, painted to the run's `look` (black, rust, a single color, or the mixed old cycle)
      const look = run.look ?? 'mixed';
      const mixed: KitMaterialId[] = ['container_red', 'container_blue', 'container_green', 'container_tan'];
      const single: Partial<Record<string, KitMaterialId>> = { black: 'container_black', rust: 'container_rust', red: 'container_red', blue: 'container_blue', green: 'container_green', tan: 'container_tan' };
      const L = 12.2 * M, W = 2.44 * M, H = 2.6 * M, layers = run.kind === 'container_stack' ? 2 : 1;
      let k = Math.abs(Math.round(run.pts[0][0] * 7 + run.pts[0][1] * 13));
      for (const [s0, s1] of spans.flatMap(straightPieces)) for (let s = s0; s < s1 - 0.3 * M; s += L) {
        const e = Math.min(s1, s + L);
        const a = alongIn(s), b = along(run.pts, e - 1e-5);   // a box never spans a corner: each straight piece is laid on its own
        // set level on concrete piers at the high point (containers don't bend to the ground)
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const samples = [0, 0.25, 0.5, 0.75, 1].map(f => ground(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
        const y = Math.max(...samples) + 0.015;
        // a poured plinth under the whole container, following the terrain and filling the gap on slopes and dips: nothing to walk or crawl under
        const nSub = Math.max(2, Math.ceil(len / 0.3));
        for (let q = 0; q < nSub; q++) {
          const f0 = q / nSub, f1 = (q + 1) / nSub;
          const x0 = a.x + (b.x - a.x) * f0, z0 = a.z + (b.z - a.z) * f0, x1 = a.x + (b.x - a.x) * f1, z1 = a.z + (b.z - a.z) * f1;
          const gy = Math.min(ground(x0, z0), ground(x1, z1), ground((x0 + x1) / 2, (z0 + z1) / 2)) - 0.05;
          if (y - gy > 0.004) add('concrete', new THREE.BoxGeometry(Math.hypot(x1 - x0, z1 - z0) + 0.004, y - gy, W * 1.02).translate(0, (y - gy) / 2, 0).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, gy, (z0 + z1) / 2));
        }
        for (let layer = 0; layer < layers; layer++) {
          const m: KitMaterialId = single[look] ?? mixed[k++ % mixed.length];
          const y0 = y + layer * H;
          add(m, new THREE.BoxGeometry(len - 0.02 * M, H, W).translate(0, H / 2, 0).rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate((a.x + b.x) / 2, y0, (a.z + b.z) / 2));
          // top and bottom side rails (the frame of the box shows past the corrugation)
          const yawC = -Math.atan2(b.z - a.z, b.x - a.x), mxC = (a.x + b.x) / 2, mzC = (a.z + b.z) / 2;
          for (const [yy, hh2] of [[0, 0.09 * M], [H - 0.08 * M, 0.08 * M]] as const) add('iron', new THREE.BoxGeometry(len - 0.02 * M, hh2, W + 0.008 * M).translate(0, yy + hh2 / 2, 0).rotateY(yawC).translate(mxC, y0, mzC));
          // corner castings and the door end
          for (const c of [a, b]) add('iron', new THREE.BoxGeometry(0.2 * M, H + 0.02 * M, W + 0.02 * M).rotateY(-Math.atan2(c.dz, c.dx)).translate(c.x, y0 + H / 2, c.z));
        }
      }
      // a corner post where the line turns: the boxes meet end to end, so the outside of the turn would be an open notch
      for (const c of corners()) for (let layer = 0; layer < layers; layer++) add('iron', new THREE.BoxGeometry(W + 0.02 * M, H + 0.02 * M, W + 0.02 * M).rotateY(-Math.atan2(c.dz, c.dx)).translate(c.x, Math.max(ground(c.x, c.z), ground(c.x - c.dx * W, c.z - c.dz * W), ground(c.x + c.dx * W, c.z + c.dz * W)) + 0.015 + layer * H + H / 2, c.z));
      break;
    }
    case 'stone_wall': {
      // 3.3 m of mortared fieldstone: a wide footing course, the wall tapering up (a batter), a timber coping on the top and a squared post at every 3 m joint
      const H = 3.3 * M;
      bays(3 * M, (a, b, i) => {
        const len = Math.hypot(b.x - a.x, b.z - a.z), yaw = -Math.atan2(b.z - a.z, b.x - a.x), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
        const samples = [0, 0.25, 0.5, 0.75, 1].map(f => ground(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f));
        const hi = Math.max(...samples), lo = Math.min(...samples) - 0.06;
        const box = (l: number, h: number, w: number, y0: number, m: KitMaterialId, dx = 0) => add(m, new THREE.BoxGeometry(l, h, w).translate(0, h / 2, dx).rotateY(yaw).translate(mx, y0, mz));
        const hf = raised(b.x, b.z), used = H * 0.88 * hf, low = Math.min(H * 0.42, used), up = Math.min(H * 0.46, Math.max(0, used - H * 0.42));
        box(len + 0.004, hi - lo + 0.03, 0.62 * M, lo, 'fieldstone');                           // the footing, from the lowest ground to the first course
        box(len, low, 0.58 * M, hi + 0.02, 'fieldstone');                                        // the lower, wider part
        if (up > 0.002) box(len, up, 0.46 * M, hi + 0.02 + H * 0.42, 'fieldstone');              // the upper part, set back
        if (hf < 1) return;
        box(len + 0.01, 0.1 * M, 0.5 * M, hi + 0.02 + H * 0.88, 'wood_mid');                     // the timber coping
        box(len + 0.01, 0.1 * M, 0.34 * M, hi + 0.02 + H * 0.88 + 0.1 * M, 'wood_dark');
        // a squared timber post at the joint, standing proud of the coping
        add('wood_dark', new THREE.BoxGeometry(0.2 * M, H * 0.28, 0.2 * M).translate(a.x, hi + 0.02 + H * 0.88 + H * 0.14, a.z));
        add('wood_mid', new THREE.BoxGeometry(0.26 * M, 0.06 * M, 0.26 * M).translate(a.x, hi + 0.02 + H * 0.88 + H * 0.28 + 0.03 * M, a.z));
        void i;
      });
      for (const e of [...spanEnds(), ...corners()]) {
        const hp = H * Math.max(0.2, raised(e.x, e.z));   // (the pillar at the working end is only as high as the course there)
        add('fieldstone', new THREE.BoxGeometry(0.7 * M, hp, 0.7 * M).rotateY(-Math.atan2(e.dz, e.dx)).translate(e.x, ground(e.x, e.z) + hp / 2 - 0.04, e.z));   // a squared pillar at a span end and a corner
      }
      break;
    }
    case 'tunnel_bridge':
    case 'slope_tunnel': {
      // an enclosed rust-red steel tube (4 m across inside: a truck drives through) with a steel door at each end. The bridge spans a gorge on trusses in a straight
      // line between its two rims; the slope tunnel lies along the hillside, half sunk in it. Ribs every 3 m, a concrete portal and a pair of closed steel doors at each end.
      const R = 2.0 * M, spanKind = run.kind === 'tunnel_bridge';
      const a0 = run.pts[0], b0 = run.pts[run.pts.length - 1];
      const axisY = (x: number, z: number, t: number) => spanKind
        ? ground(a0[0], a0[1]) + (ground(b0[0], b0[1]) - ground(a0[0], a0[1])) * t + R
        : ground(x, z) + R * 0.55;
      const L = wl, builtL = built;
      const v3 = (s_: number) => { const p = along(run.pts, s_), t = L > 0 ? s_ / L : 0; return new THREE.Vector3(p.x, axisY(p.x, p.z, t), p.z); };
      const tube = (p: THREE.Vector3, q: THREE.Vector3, r: number, m: KitMaterialId, open = true) => {
        const d = q.clone().sub(p), l = d.length();
        if (l < 1e-5) return;
        const g = new THREE.CylinderGeometry(r, r, l, 14, 1, open).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
        add(m, g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2));
      };
      const n = Math.max(1, Math.round(builtL / (3 * M)));
      for (let i = 0; i < n && builtL > 0.05; i++) {
        const s0 = builtL * i / n, s1 = builtL * (i + 1) / n, p = v3(s0), q = v3(s1);
        tube(p, q, R, 'container_rust');
        // a rib ring around the tube at the bay joint, proud of the skin
        tube(p.clone().lerp(q, 0.02), p.clone().lerp(q, 0.1), R * 1.05, 'iron');
        if (spanKind) {
          // trusses down to the ground at every other joint where the gap is more than a step: two legs and a cross brace, a concrete foot under each leg
          const pa = along(run.pts, s0), gy = ground(pa.x, pa.z), under = p.y - R - gy;
          if (i % 2 === 0 && under > 0.12) {
            const nx = -pa.dz, nz = pa.dx, legs: THREE.Vector3[] = [];
            for (const sg of [-1, 1]) {
              const lx = pa.x + nx * sg * R * 0.8, lz = pa.z + nz * sg * R * 0.8, ly = ground(lx, lz), top = p.y - R * 0.75;
              // a square steel leg (35 cm) up to the tube, on a concrete foot
              add('steel', new THREE.BoxGeometry(0.35 * M, top - ly + 0.05, 0.35 * M).translate(lx, ly - 0.05 + (top - ly + 0.05) / 2, lz));
              add('concrete', new THREE.BoxGeometry(0.9 * M, 0.45 * M, 0.9 * M).translate(lx, ly + 0.1 * M, lz));
              legs.push(new THREE.Vector3(lx, ly, lz));
            }
            // X-bracing across the pair, a third of the way up, and a cross beam under the tube
            const top0 = p.y - R * 0.75, mid = (a: THREE.Vector3, k: number) => new THREE.Vector3(a.x, a.y + (top0 - a.y) * k, a.z);
            tube(mid(legs[0], 0.15), mid(legs[1], 0.85), 0.07 * M, 'steel', false);
            tube(mid(legs[1], 0.15), mid(legs[0], 0.85), 0.07 * M, 'steel', false);
            tube(new THREE.Vector3(legs[0].x, top0, legs[0].z), new THREE.Vector3(legs[1].x, top0, legs[1].z), 0.12 * M, 'steel', false);
          }
        }
      }
      // the ends: a concrete portal (a frame around the opening), a pair of closed steel doors, an abutment under it, a lamp; drawn once the run is far enough built
      const end = (s_: number, sign: number) => {
        const p = v3(s_), d = along(run.pts, s_), yaw = -Math.atan2(d.dz, d.dx);
        const place = (g: THREE.BufferGeometry) => g.rotateY(yaw).translate(p.x + d.dx * sign * 0.05, 0, p.z + d.dz * sign * 0.05);
        const gy = ground(p.x, p.z);
        add('concrete', place(new THREE.BoxGeometry(0.5 * M, R * 2.4 + 0.1 * M, 0.9 * M).translate(0, p.y - R + (R * 2.4) / 2 + 0.02, 0)));      // portal block (the frame is the thick face around the doors)
        // the two door leaves, each hinged at the tube's wall (a swinging leaf; the world opens them: game/perimeter/CorridorDoors)
        for (const sg of [-1, 1]) {
          const leaf = new THREE.Group();
          leaf.add(Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.12 * M, R * 1.75, R * 0.95).translate(0, R * 0.875, -sg * R * 0.475), kitMaterial('steel')), { castShadow: true, receiveShadow: true }));
          const hinge = new THREE.Vector3(sign * 0.3 * M, p.y - R * 0.9, sg * R * 0.955).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
          leaf.position.set(hinge.x + p.x + d.dx * sign * 0.05, hinge.y, hinge.z + p.z + d.dz * sign * 0.05);
          leaf.rotation.y = yaw;
          leaf.userData = { door: { end: sign < 0 ? 0 : 1, swing: sg * sign * 1.6, base: yaw } };
          doors.push(leaf);
        }
        add('paint_yellow', place(new THREE.BoxGeometry(0.02 * M, 0.25 * M, R * 1.9).translate(sign * 0.37 * M, p.y - R * 0.4, 0)));   // a hazard band across the doors
        if (spanKind && p.y - R - gy > 0.05) add('concrete', place(new THREE.BoxGeometry(0.9 * M, p.y - R - gy + 0.05, R * 2.3).translate(0, gy - 0.05 + (p.y - R - gy + 0.05) / 2, 0)));   // abutment down to the ground
        add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.07 * M, 8, 6).translate(p.x - d.dx * sign * 0.0, p.y + R + 0.18 * M, p.z));
      };
      if (builtL > 0.05) { end(0, -1); if (run.finishedAt !== null) end(L, 1); }
      else if (run.dropped) {   // a dropped bridge leaves its abutments
        for (const [s_, sign] of [[0, -1], [L, 1]] as const) { const p = along(run.pts, s_), gy = ground(p.x, p.z); add('concrete', new THREE.BoxGeometry(0.9 * M, 0.5 * M, R * 2.3).rotateY(-Math.atan2(p.dz, p.dx)).translate(p.x, gy + 0.2 * M, p.z)); void sign; }
      }
      break;
    }
    case 'rock_tunnel': {
      // driven through the hill: only the two stone portals, the earth banked over the tube where the hill has not closed over it, and the dark inside show (game/perimeter/boreGeometry.ts)
      const b = boreParts(run.pts, ground, run.finishedAt !== null ? 1 : runProgress(run), run.finishedAt !== null, lit, !!run.collapsed, 0.3, true, opts.cut ?? null);
      for (const [m, g] of b.parts) add(m, g);
      if (b.tube) tubes.push(b.tube);
      for (const bd of b.doors) {
        const leaf = new THREE.Group();
        for (const [m, g] of bd.parts) leaf.add(Object.assign(new THREE.Mesh(worldUV(g), kitMaterial(m)), { castShadow: m === 'steel', receiveShadow: true }));      // (only the leaf itself casts: the band and the seam are thin)
        leaf.userData = { door: { end: bd.end, lift: bd.lift, at: bd.at } };
        doors.push(leaf);
      }
      break;
    }
    case 'drain_channel': {
      // a 1 m stone-lined swale: a gravel bed between two fieldstone lips, a culvert stub and an iron grating at each end (a dug, spoil-lipped trench while it is being laid)
      const open = run.finishedAt === null, w = 0.9 * M;
      for (const [s0, s1] of spans) {
        const n = Math.max(1, Math.ceil((s1 - s0) / 0.3));
        for (let i = 0; i < n; i++) {
          const a = along(run.pts, s0 + (s1 - s0) * i / n), b = along(run.pts, s0 + (s1 - s0) * (i + 1) / n);
          beamFit(a.x, a.z, b.x, b.z, -0.004, 0.016, w, open ? 'soil' : 'gravel');
          for (const sg of [-1, 1]) {
            const o = (w / 2 + 0.11 * M) * sg;
            beamFit(a.x + a.dz * o, a.z - a.dx * o, b.x + b.dz * o, b.z - b.dx * o, 0, open ? 0.08 * M : 0.11 * M, open ? 0.3 * M : 0.22 * M, open ? 'soil' : 'fieldstone');
          }
        }
      }
      if (!open) for (const e of spanEnds()) {
        add('concrete', new THREE.CylinderGeometry(0.2 * M, 0.2 * M, 0.5 * M, 10).rotateZ(Math.PI / 2).rotateY(-Math.atan2(e.dz, e.dx)).translate(e.x, ground(e.x, e.z) + 0.15 * M, e.z));
        add('iron', new THREE.BoxGeometry(0.03 * M, 0.34 * M, 0.5 * M).rotateY(-Math.atan2(e.dz, e.dx)).translate(e.x, ground(e.x, e.z) + 0.17 * M, e.z));
      }
      break;
    }
    case 'water_pipe': case 'power_cable': {
      // an open trench while it's being laid, then a backfilled strip that greens over; marker posts at the bends
      const open = run.finishedAt === null, age = open ? 0 : Math.min(1, (t - run.finishedAt!) / 120);
      const w = (open ? 0.5 : 0.7) * M, mat: KitMaterialId = open ? 'soil' : age < 0.6 ? 'soil' : 'earth';
      if (!(age >= 1)) for (const [s0, s1] of spans) {
        const n = Math.max(1, Math.ceil((s1 - s0) / 0.4));
        for (let i = 0; i < n; i++) {
          const a = along(run.pts, s0 + (s1 - s0) * i / n), b = along(run.pts, s0 + (s1 - s0) * (i + 1) / n);
          if (under((a.x + b.x) / 2, (a.z + b.z) / 2)) continue;
          beam(a.x, a.z, b.x, b.z, -0.004, 0.008, w, mat);
          if (open) { const o = w * 0.9; beam(a.x - a.dz * o, a.z + a.dx * o, b.x - b.dz * o, b.z + b.dx * o, 0, 0.025, 0.25 * M, 'soil'); }
        }
      }
      // a marker at each bend; where the line meets a building, one just outside its wall
      const L = wallLength(run), mark = (s: number) => { const q = along(run.pts, s); post(q.x, q.z, 0.9 * M, 0.04 * M, run.kind === 'water_pipe' ? 'blue_tank' : 'paint_red'); };
      let acc = 0;
      run.pts.forEach((p, i) => {
        if (i > 0) acc += Math.hypot(p[0] - run.pts[i - 1][0], p[1] - run.pts[i - 1][1]);
        if (!under(p[0], p[1])) { mark(acc); return; }
        // walk out of the footprint toward the neighboring points
        for (const dir of [1, -1]) {
          if ((dir < 0 && i === 0) || (dir > 0 && i === run.pts.length - 1)) continue;
          for (let d = 0.05; d < 2; d += 0.05) {
            const s = Math.max(0, Math.min(L, acc + dir * d)), q = along(run.pts, s);
            if (!under(q.x, q.z)) { mark(Math.max(0, Math.min(L, s + dir * 0.06))); break; }
          }
        }
      });
      break;
    }
    case 'moat': {
      // the water in the cut (the ditch itself is an earthwork in the terrain): a ribbon on the surface, lower in a rain-fed ditch, white when it is ice
      const mo = opts.moat;
      if (run.finishedAt === null || !mo || mo.level <= 0.05) break;
      const lv = Math.min(1, mo.level), lift = 0.22 + 0.06 * lv, hw = waterHalf(lift), wm: KitMaterialId = mo.frozen ? 'whitewash' : 'moat_water', ch = opts.channel;
      if (!ch) break;
      for (const [s0, s1] of spans) {
        let pos: number[] = [];
        const flush = () => {
          const idx: number[] = [];
          for (let k = 0; k + 1 < pos.length / 6; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
          if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (!mo.frozen) g.setAttribute('aSide', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, (_, k) => k % 2), 1)); g.setIndex(idx); g.computeVertexNormals(); add(wm, g); }
          pos = [];
        };
        // the water is drawn a hair wider than its own waterline: the graded bank (game/perimeter/moatChannel) rises past the waterline on both sides, so the terrain hides
        // the excess and the visible edge is the surface meeting the bank, a clean line instead of per-station clipping
        // the water is level: each pool is flat from its upstream drop to its downstream one (game/perimeter/moatChannel)
        const n = Math.max(1, Math.ceil((s1 - s0) / 0.3));
        const stations: number[] = [];
        for (let i = 0; i <= n; i++) { const sv = s0 + (s1 - s0) * i / n; if (!ch.breaks.some((b, k) => Math.abs(sv - b) < breakHalf(ch, k))) stations.push(sv); }
        // a span that ends at a gap in the line (the bridge's) or a piece that ends at a rock cut closes in a rounded pool (a quarter ellipse over the water's own half width, never narrower than CAP_MIN so no quad degenerates)
        // instead of a flat square end
        const capA = s0 > 1e-6 || (!!opts.caps?.[0] && s0 <= 1e-6), capB = s1 < ch.length - 1e-6 || (!!opts.caps?.[1] && s1 >= ch.length - 1e-6), E = Math.min(Math.max(0.4, hw), (s1 - s0) / 2.2);
        const CAP_MIN = 0.12;
        const capF = (s: number): number => {
          let f = 1;
          if (capA) { const u = Math.min(1, Math.max(0, (s - s0) / E)); f = Math.min(f, Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)))); }
          if (capB) { const u = Math.min(1, Math.max(0, (s1 - s) / E)); f = Math.min(f, Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)))); }
          return Math.max(CAP_MIN, f);
        };
        // (the caps use the body's own station spacing: a few more stations only inside the end where the curve bends fastest)
        for (const f of [0.15, 0.4, 0.7]) { if (capA) stations.push(s0 + f * E); if (capB) stations.push(s1 - f * E); }
        ch.breaks.forEach((b, k) => { if (b > s0 + 0.05 && b < s1 - 0.05) for (const f of [-1, -0.5, 0, 0.5, 1]) stations.push(b + f * breakHalf(ch, k)); });
        stations.sort((a, b) => a - b);
        const yAt = (s: number) => waterBed(ch, s) + lift;   // (the water falls with the bed over 2 x stepHalf: a ramp of the surface, not a vertical sheet that reflects the whole sky, and the same width at the waterline all the way through)
        // the bank crest drawn as a stone lip (a coping of laid fieldstone riprap) on each side, so the water reads from the air as a dug, lined moat and not a stream:
        // a ribbon laid on the graded crest height (a hair above it: it shows where the bank is built up and sinks into a cut), no shadow (see the merge below)
        const rimPos: [number[], number[]] = [[], []];
        const rimFlush = () => {
          for (const sd of rimPos) {
            const idx: number[] = [];
            for (let k = 0; k + 1 < sd.length / 6; k++) idx.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
            if (idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(sd, 3)); g.setIndex(idx); g.computeVertexNormals(); add('fieldstone', g); }
            sd.length = 0;
          }
        };
        const dCrest = MOAT.bedHalf + MOAT.crest * MOAT.wetRun, rIn = dCrest - 0.06, rOut = dCrest + MOAT.crestWidth + 0.04;
        for (const s of stations) {
          const q = along(run.pts, s), y = yAt(s), yc = waterBed(ch, s) + MOAT.crest;   // (the crest the terrain is graded to, game/perimeter/moatChannel)
          // where the line meets the creek, the creek is the moat: no second ribbon over its water or banks
          if (opts.creek && creekDist(opts.creek, q.x, q.z) < opts.creek.halfWidth + 2.5) { flush(); rimFlush(); continue; }
          const cf = capF(s), lw = (hw + 0.06) * cf;
          pos.push(q.x + q.dz * lw, y, q.z - q.dx * lw, q.x - q.dz * lw, y, q.z + q.dx * lw);
          for (const [i, sg] of ([[0, 1], [1, -1]] as const)) {
            // (over a closing cap the lip pulls in with the water's own rounded end, so it ends in a point beside the pool and not a flat rectangle)
            const ri = rIn * cf, ro = rOut * cf;
            const ax = q.x + q.dz * ri * sg, az = q.z - q.dx * ri * sg, bx = q.x + q.dz * ro * sg, bz = q.z - q.dx * ro * sg;
            // (and it settles onto the ground as it narrows: a lip held at crest height was buried by the rising ground and ended in a square cut where the two met)
            const ya = cf < 1 ? yc + 0.03 + (ground(ax, az) + 0.03 - (yc + 0.03)) * (1 - cf) : yc + 0.03, yb = cf < 1 ? yc + 0.03 + (ground(bx, bz) + 0.03 - (yc + 0.03)) * (1 - cf) : yc + 0.03;
            rimPos[i].push(ax, ya, az, bx, yb, bz);
          }
        }
        flush(); rimFlush();
      }
      break;
    }
    case 'covered_bridge': {
      // a roofed timber Howe truss: stone abutments, a plank deck 4 m wide, a truss each side (posts every 3 m, chords and X braces) boarded to the sill and open
      // under the eaves, a gable roof, a timber portal and a pair of plank gate leaves at each end (standing open by day: the gate hold is sim/waterWorks)
      const a0 = run.pts[0], b0 = run.pts[run.pts.length - 1];
      const dx = b0[0] - a0[0], dz = b0[1] - a0[1], Lb = Math.hypot(dx, dz);
      if (Lb < 1e-3) break;
      const yaw = -Math.atan2(dz, dx), mx = (a0[0] + b0[0]) / 2, mz = (a0[1] + b0[1]) / 2;
      const done = run.finishedAt !== null, frac = done ? 1 : Math.min(1, Math.max(0.05, built / Math.max(1e-6, wl)));
      // the deck follows the road: it rests 0.5 m over the ground at each end and pitches between them (a flat deck at the higher end's level left a gap under the
      // lower end and a stone pit at the higher one); the grade is held to `BRIDGE_GRADE` (bridgeDeck.ts) so a steep bank lifts the lower end instead
      const Wd = 4 * M, H = 3.1 * M, ya0 = ground(a0[0], a0[1]) + 0.5 * M, yb0 = ground(b0[0], b0[1]) + 0.5 * M;
      const grade = deckGrade(ya0, yb0, Lb), ya = grade.ya, yb = grade.yb, deckY = (ya + yb) / 2, pitch = Math.atan2(yb - ya, Lb);
      // local frame: x along the bridge from its first end, y up from the deck's middle height, z across; pitched about the middle, then turned to the line
      const place = (g: THREE.BufferGeometry) => g.translate(0, -deckY, 0).rotateZ(pitch).translate(0, deckY, 0).rotateY(yaw).translate(mx, 0, mz);
      const bx = (l: number, h: number, w: number, x: number, y: number, z: number, m: KitMaterialId) => add(m, place(new THREE.BoxGeometry(l, h, w).translate(x, y + h / 2, z)));
      const Lw = Lb * frac, x0 = -Lb / 2;
      // abutments: a stone block under each end of the deck, down below the lowest ground around its footprint and up to just under the deck there, so it stands in the bank
      // (the road is benched to the deck's end) and shows no pit: tall enough to meet the highest ground across the width
      const ux = dx / Lb, uz = dz / Lb, nx = -uz, nz = ux;
      for (const sg of [-1, 1]) {
        const e = sg < 0 ? a0 : b0, yEnd = sg < 0 ? ya : yb, cx = e[0] - sg * ux * 0.4 * M, cz = e[1] - sg * uz * 0.4 * M;
        let lo = Infinity, hi = -Infinity;
        for (const u of [-0.8 * M, 0, 0.8 * M]) for (const v of [-Wd / 2 - 0.4 * M, 0, Wd / 2 + 0.4 * M]) {
          const gy = ground(cx + ux * u + nx * v, cz + uz * u + nz * v);
          lo = Math.min(lo, gy); hi = Math.max(hi, gy);
        }
        const top = Math.max(yEnd - 0.16 * M, Math.min(hi + 0.02, yEnd - 0.02)), h = top - lo + 0.4 * M;
        add('fieldstone', new THREE.BoxGeometry(1.6 * M, h, Wd + 0.8 * M).translate(0, lo - 0.4 * M + h / 2, 0).rotateY(yaw).translate(cx, 0, cz));
      }
      bx(Lw, 0.14 * M, Wd, x0 + Lw / 2, deckY - 0.14 * M, 0, 'deck');                                   // the deck
      for (const z of [-Wd * 0.3, 0, Wd * 0.3]) bx(Lw, 0.3 * M, 0.2 * M, x0 + Lw / 2, deckY - 0.44 * M, z, 'wood_dark');   // stringers
      const bays = Math.max(2, Math.round(Lb / (3 * M)));
      const bw = Lb / bays;
      for (const sg of [-1, 1]) {
        const z = sg * (Wd / 2 - 0.1 * M);
        bx(Lw, 0.22 * M, 0.2 * M, x0 + Lw / 2, deckY, z, 'wood_dark');                                  // sill
        bx(Lw, 0.22 * M, 0.2 * M, x0 + Lw / 2, deckY + H - 0.22 * M, z, 'wood_dark');                   // plate
        for (let i = 0; i <= bays; i++) {
          const x = x0 + i * bw;
          if (x - x0 > Lw + 1e-6) break;
          bx(0.22 * M, H, 0.22 * M, x, deckY, z, 'wood_mid');                                            // post
          if (i < bays && x - x0 + bw <= Lw + 1e-6) {
            const ang = Math.atan2(H - 0.4 * M, bw);                                                       // Howe diagonals (a pair, crossed)
            for (const k of [1, -1]) add('wood_mid', place(new THREE.BoxGeometry(Math.hypot(bw, H - 0.4 * M), 0.16 * M, 0.14 * M).rotateZ(k * ang).translate(x + bw / 2, deckY + H / 2, z)));
            bx(bw, 1.1 * M, 0.1 * M, x + bw / 2, deckY + 0.22 * M, z + sg * 0.06 * M, 'board_batten');   // boarded to the sill, windows above
          }
        }
      }
      if (done) {
        for (const sg of [-1, 1]) {
          // gable roof: two slopes meeting at a ridge, overhanging the portals
          const pitch = 0.5, run_ = Wd / 2 + 0.5 * M, slope = run_ / Math.cos(pitch);
          add('shingle', place(new THREE.BoxGeometry(Lb + 1.4 * M, 0.1 * M, slope).rotateX(sg * pitch).translate(0, deckY + H + 0.28 * M + Math.sin(pitch) * slope / 2 - 0.02 * M, sg * run_ / 2)));
        }
        bx(Lb + 1.4 * M, 0.16 * M, 0.2 * M, 0, deckY + H + 0.28 * M + Math.sin(0.5) * (Wd / 2 + 0.5 * M) / Math.cos(0.5) - 0.02 * M, 0, 'wood_dark');   // ridge beam
        for (const sg of [-1, 1]) {
          const px = sg * (Lb / 2 - 0.05 * M);
          bx(0.3 * M, H + 0.3 * M, 0.3 * M, px, deckY, -Wd / 2 + 0.1 * M, 'wood_dark');                    // portal posts
          bx(0.3 * M, H + 0.3 * M, 0.3 * M, px, deckY, Wd / 2 - 0.1 * M, 'wood_dark');
          bx(0.3 * M, 0.5 * M, Wd, px, deckY + H - 0.3 * M, 0, 'wood_dark');                              // portal header
          // the gate leaves, swung back against the truss: hinged on the portal posts, each lying along the inside of its truss (it was a flat board standing across the
          // opening, so the bridge read as shut); 2.4 m high, half the deck wide, a pair of iron straps across each
          for (const lz of [-1, 1]) {
            const leafL = (Wd - 0.5 * M) / 2, lx = px - sg * (0.15 * M + leafL / 2), lzz = lz * (Wd / 2 - 0.1 * M - 0.28 * M);
            add('wood_mid', place(new THREE.BoxGeometry(leafL, 2.4 * M, 0.07 * M).translate(lx, deckY + 1.2 * M, lzz)));
            for (const f of [0.25, 0.75]) add('iron', place(new THREE.BoxGeometry(leafL, 0.12 * M, 0.09 * M).translate(lx, deckY + 2.4 * M * f, lzz)));
          }
        }
      }
      break;
    }
    default: break;  // berm, ditch: earthworks in the terrain
  }
  // every wall tier is closed to the ground: a footing that follows the terrain (sim/perimeter footingOf)
  const footing = run.finishedAt !== null || built > 0 ? footingOf(run.kind) : null;
  if (footing && footing !== 'plinth' && footing !== 'trench') {
    const mat: KitMaterialId = footing === 'curb' ? 'concrete' : 'earth';
    const w = (footing === 'curb' ? 0.3 : 0.5) * M, h = (footing === 'curb' ? 0.2 : 0.25) * M;
    for (const [s0, s1] of spans) {
      const n = Math.max(1, Math.ceil((s1 - s0) / 0.3));
      for (let i = 0; i < n; i++) {
        const a = along(run.pts, s0 + (s1 - s0) * i / n), b = along(run.pts, s0 + (s1 - s0) * (i + 1) / n);
        const lo = Math.min(ground(a.x, a.z), ground(b.x, b.z), ground((a.x + b.x) / 2, (a.z + b.z) / 2));
        const hi = Math.max(ground(a.x, a.z), ground(b.x, b.z));
        add(mat, new THREE.BoxGeometry(Math.hypot(b.x - a.x, b.z - a.z) + 0.004, hi - lo + h + 0.05, w).translate(0, (hi - lo + h + 0.05) / 2, 0).rotateY(-Math.atan2(b.z - a.z, b.x - a.x)).translate((a.x + b.x) / 2, lo - 0.05, (a.z + b.z) / 2));
      }
    }
  }
  // a buried skirt shows as a darker poured collar at the foot of the wall, with a flush steel inspection plate every 12 m; the steel and concrete tiers already have their footing in the drawing
  if (run.finishedAt !== null && hasSkirt(run, t) && !def.deepFooting && def.height > 0 && !def.walkway) {
    for (const [s0, s1] of spans) {
      const n = Math.max(1, Math.ceil((s1 - s0) / 0.5));
      for (let i = 0; i < n; i++) {
        const a = along(run.pts, s0 + (s1 - s0) * i / n), b = along(run.pts, s0 + (s1 - s0) * (i + 1) / n);
        beam(a.x, a.z, b.x, b.z, -0.012, 0.045, 0.34 * M, 'wet_concrete');
      }
      for (let s = s0 + 1 * M; s < s1; s += 12 * M) { const q = along(run.pts, s); add('steel', new THREE.BoxGeometry(0.32 * M, 0.012, 0.18 * M).rotateY(-Math.atan2(q.dz, q.dx)).translate(q.x - q.dz * 0.4 * M, ground(q.x, q.z) + 0.004, q.z + q.dx * 0.4 * M)); }
    }
  }
  // ground sensors: a short steel stake with a green status cap on the outside of the wall every ~18 m
  if (opts.sensors && run.finishedAt !== null && def.blocks.people >= 0.6 && def.height > 0 && !def.walkway) {
    for (const [s0, s1] of spans) for (let s = s0 + 2 * M; s < s1; s += 18 * M) {
      const q = along(run.pts, s), x = q.x + q.dz * 0.9 * M, z = q.z - q.dx * 0.9 * M, y = ground(x, z);
      add('steel', new THREE.CylinderGeometry(0.014, 0.014, 0.3 * M, 5).translate(x, y + 0.15 * M, z));
      add('paint_green', new THREE.CylinderGeometry(0.03 * M, 0.03 * M, 0.06 * M, 7).translate(x, y + 0.33 * M, z));
      add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.014, 6, 4).translate(x, y + 0.37 * M, z));
    }
  }
  // razor wire: loose concertina coils on the top of the run (a ring every 0.26 m)
  if (run.razor && !opts.deck && built > 0.05 && RAZOR.HOSTS.includes(run.kind)) {
    const top = Math.abs(def.height) + 0.06 * M;
    bays(2.4 * M, (a, b) => {
      const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(2, Math.round(l / (0.26 * M))), th = Math.atan2(b.x - a.x, b.z - a.z);
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n, x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
        add('steel', new THREE.TorusGeometry(0.17 * M, 0.012 * M, 4, 9).rotateY(th).translate(x, ground(x, z) + top + 0.17 * M, z));
      }
    });
  }
  // electric fence on outriggers (sim/wallTops.ts): a steel arm angled outward every 2.4 m, three live wires on white insulators, a yellow warning sign every fourth post
  if (run.electric && !opts.deck && built > 0.05 && WALL_TOP.ELECTRIC.HOSTS.includes(run.kind)) {
    const top = Math.abs(def.height), L = 0.62 * M, tilt = 0.6, out = Math.sin(tilt), up = Math.cos(tilt), tiers = [0.4, 0.7, 1];
    bays(2.4 * M, (a, _b, i) => {
      const nx = -a.dz, nz = a.dx, y0 = ground(a.x, a.z) + top, ang = -Math.atan2(a.dz, a.dx);
      add('steel', new THREE.BoxGeometry(0.035 * M, L, 0.035 * M).translate(0, L / 2, 0).rotateX(tilt).rotateY(ang).translate(a.x, y0, a.z));
      add('steel', new THREE.BoxGeometry(0.08 * M, 0.05 * M, 0.08 * M).translate(a.x, y0 + 0.025 * M, a.z));   // the clamp on the wall top
      for (const f of tiers) add('enamel', new THREE.CylinderGeometry(0.022 * M, 0.022 * M, 0.06 * M, 5).rotateX(Math.PI / 2).rotateY(ang).translate(a.x + nx * L * f * out, y0 + L * f * up, a.z + nz * L * f * out));
      if (i % 4 === 0) add('paint_yellow', new THREE.BoxGeometry(0.34 * M, 0.2 * M, 0.012 * M).translate(0, 0, 0).rotateY(ang).translate(a.x + nx * (L * out + 0.03 * M), y0 + L * up * 0.55, a.z + nz * (L * out + 0.03 * M)));
    });
    for (const f of tiers) {
      const o = L * f * out, y = top + L * f * up;
      bays(2.4 * M, (a, b) => {
        const nxa = -a.dz, nza = a.dx, nxb = -b.dz, nzb = b.dx;
        beam(a.x + nxa * o, a.z + nza * o, b.x + nxb * o, b.z + nzb * o, y, 0.012 * M, 0.012 * M, 'copper', 0.015 * M);
      });
    }
  }
  // brush grown up against a wall (sim/wallTops.ts): rough low clumps along both faces, thicker and taller as it grows
  if ((run.brush ?? 0) >= 0.15 && built > 0.05 && def.blocks.people >= 0.5 && def.height >= WALL_TOP.WEAK.MIN_HEIGHT && !def.walkway && !def.wallTop && run.kind !== 'thorn_hedge') {
    const k = Math.min(1, run.brush ?? 0), off = (isContainerKind(run.kind) ? 1.5 : 0.5) * M, h0 = hashStr(run.id);
    for (const [s0, s1] of spans) for (let s = s0 + 0.3 * M, j = 0; s < s1; s += (1.6 - k) * M * 0.9, j++) for (const side of [-1, 1]) {
      const q = along(run.pts, s), jit = ((h0 + j * 7919 + (side + 1) * 104729) % 1000) / 1000;
      if (jit > 0.35 + 0.65 * k) continue;
      const x = q.x - q.dz * off * side + (jit - 0.5) * 0.3 * M, z = q.z + q.dx * off * side, r = (0.22 + 0.3 * k * (0.6 + jit * 0.8)) * M;
      add(j % 3 === 0 ? 'hedge2' : 'hedge', new THREE.IcosahedronGeometry(r, 0).scale(1.3, 0.7 + 0.9 * k * (0.5 + jit), 1).rotateY(jit * 6).translate(x, ground(x, z) + r * 0.5, z));
    }
  }
  /**
   * The swing (radians) that lays a leaf along the drive on the road side: a leaf hinged at a pier, drawn rotateY(ang + mirror * open) with its x scaled by
   * `mirror`, points along (mirror * cos(ang + mirror * open), -mirror * sin(...)). Null `outYaw` (no drive through the gate) keeps the leaf's own swing.
   */
  const openFor = (outYaw: number | null, ang: number, own: number, mirror: number): number => outYaw === null ? own : mirror > 0 ? outYaw - ang : ang + Math.PI - outYaw;
  /** Plank leaf hinged at (hx, hz), `w` wide and `h` tall, swung by `open` radians (mirror -1 hinges on the far side): vertical boards, iron straps and a Z brace. */
  let gateId = '';
  /** A leaf hinged at (hx, hz): into the wall's mesh standing at `open`, or (while a raid plays) its own pivot that swings from `open` to shut along the wall line. */
  const putLeaf = (parts: Array<[KitMaterialId, THREE.BufferGeometry]>, hx: number, hz: number, mirror: number, ang: number, open: number, w: number) => {
    const gy = ground(hx, hz) + 0.01;
    if (opts.rig) {
      // the latch: a cane bolt on the free end, lifted while the leaf stands open and dropped into the ground when it is shut (a bracket on the leaf, a pin riding in it)
      const bx = mirror * (w - 0.05 * M), pieces = parts.map(([m, g]) => [m, worldUV(g.scale(mirror, 1, 1))] as [KitMaterialId, THREE.BufferGeometry]);
      pieces.push(['iron', worldUV(new THREE.BoxGeometry(0.07 * M, 0.5 * M, 0.06 * M).translate(bx, 0.3 * M, 0))]);   // (worldUV makes it non-indexed like its leaf's other pieces: mergeGeometries refuses a mix)
      const leaf: LeafSpec = { gate: gateId, kind: 'swing', yaw: 0, at: [hx, gy, hz], open: ang + mirror * open, closed: ang, mirror: mirror < 0, shadow: true, pieces };
      opts.rig.add(leaf);
      opts.rig.add({ gate: gateId, kind: 'slide', axis: 'y', yaw: 0, at: [bx, 0.02 * M, 0], open: 0.32 * M, closed: 0, from: 0.82, to: 1, shadow: false, parent: leaf, pieces: [['steel', new THREE.CylinderGeometry(0.014 * M, 0.014 * M, 0.5 * M, 6).translate(0, 0.14 * M, 0)]] });
      return;
    }
    for (const [m, g] of parts) add(m, g.scale(mirror, 1, 1).rotateY(ang + mirror * open).translate(hx, gy, hz));
  };
  const plankLeaf = (hx: number, hz: number, w: number, h: number, open: number, mirror: number, ang: number) => {
    const parts: Array<[KitMaterialId, THREE.BufferGeometry]> = [];
    const bar = (x: number, y: number, bw: number, bh: number, th: number, m: KitMaterialId) => parts.push([m, new THREE.BoxGeometry(bw, bh, th).translate(x, y, 0)]);
    for (let x = 0.08 * M; x < w - 0.04 * M; x += 0.15 * M) bar(x, h / 2, 0.14 * M, h - 0.04 * M, 0.05 * M, 'wood_mid');
    for (const f of [0.18, 0.5, 0.82]) bar(w / 2, h * f, w, 0.12 * M, 0.07 * M, 'iron');
    parts.push(['wood_dark', new THREE.BoxGeometry(Math.hypot(w, h) * 0.8, 0.1 * M, 0.06 * M).rotateZ(Math.atan2(h, w)).translate(w / 2, h / 2, 0.02 * M)]);
    putLeaf(parts, hx, hz, mirror, ang, open, w);
  };
  /** The stone gatehouse leaf (a gate gap in a stone wall) and the sally port (g.sally): see docs/DECISIONS.md, "Gatehouse leaf and sally port". */
  const stoneGate = (r: Pick<PerimeterRun, 'kind'>, g: { at: number; w: number; sally?: boolean }, p0: ReturnType<typeof along>, p1: ReturnType<typeof along>, outYaw: number | null) => {
    const ang = -Math.atan2(p0.dz, p0.dx), mx = (p0.x + p1.x) / 2, mz = (p0.z + p1.z) / 2, gy = ground(mx, mz);
    const wallH = Math.abs(def.height), mat: KitMaterialId = r.kind === 'stone_wall' ? 'fieldstone' : r.kind === 'concrete_wall' ? 'concrete' : 'steel';
    /** Put a box in the gate's frame: x along the run, centered at the gap, z across it; y up from the ground at the gate. */
    const gb = (w: number, h: number, d: number, x: number, y: number, z: number, m: KitMaterialId) =>
      add(m, new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).translate(x, y, z).rotateY(ang).translate(mx, gy, mz));
    if (g.sally) {
      // two stone jambs, a lintel under the wall's top course, a single plank door ajar, a lantern over it
      const doorH = Math.min(2.2 * M, wallH - 0.4 * M), jx = g.w / 2 + 0.18 * M;
      for (const sg of [-1, 1]) gb(0.36 * M, wallH, 0.66 * M, sg * jx, 0, 0, mat);
      gb(g.w + 0.72 * M, wallH - doorH, 0.62 * M, 0, doorH, 0, mat);
      gb(g.w + 0.84 * M, 0.1 * M, 0.74 * M, 0, wallH, 0, mat === 'steel' ? 'iron' : 'wood_dark');     // a coping over it
      gb(g.w + 0.1 * M, 0.08 * M, 0.7 * M, 0, 0, 0, 'concrete');                                       // the sill
      plankLeaf(p0.x, p0.z, g.w - 0.02 * M, doorH - 0.04 * M, 1.05, 1, ang);
      const lx = mx + Math.cos(ang) * 0 + Math.sin(ang) * 0.4 * M, lz = mz + Math.cos(ang) * 0.4 * M;
      add('iron', new THREE.BoxGeometry(0.05 * M, 0.2 * M, 0.05 * M).translate(lx, gy + doorH + 0.1 * M, lz));
      add(lit ? 'bulb' : 'enamel', new THREE.SphereGeometry(0.1 * M, 8, 6).translate(lx, gy + doorH + 0.32 * M, lz));
      return;
    }
    // the gatehouse: two stone piers wider than the wall with timber caps, a timber lintel under a stone upper course, a little gable roof of tin, two plank leaves swung open
    const pierH = wallH + 1.6 * M, jx = g.w / 2 + 0.45 * M, doorH = Math.min(wallH * 0.9, pierH - 1.3 * M);
    for (const sg of [-1, 1]) {
      gb(0.95 * M, pierH, 0.95 * M, sg * jx, 0, 0, "fieldstone");
      gb(0.9 * M, 0.14 * M, 0.94 * M, sg * jx, pierH, 0, 'wood_dark');
      gb(0.5 * M, 0.2 * M, 0.5 * M, sg * jx, pierH + 0.14 * M, 0, 'fieldstone');
    }
    gb(g.w + 0.8 * M, 0.34 * M, 0.5 * M, 0, doorH + 0.04 * M, 0, 'wood_dark');                         // the timber lintel
    gb(g.w + 0.8 * M, pierH - doorH - 0.38 * M, 0.66 * M, 0, doorH + 0.38 * M, 0, 'fieldstone');       // stone over it
    const roofL = g.w + 2.1 * M;
    for (const sg of [-1, 1]) add('metal_roof', new THREE.BoxGeometry(roofL, 0.08 * M, 0.72 * M).rotateX(sg * 0.42).translate(0, pierH + 0.36 * M, sg * 0.3 * M).rotateY(ang).translate(mx, gy, mz));
    plankLeaf(p0.x, p0.z, g.w / 2 - 0.01, doorH, openFor(outYaw, ang, 1.25, 1), 1, ang);
    plankLeaf(p1.x, p1.z, g.w / 2 - 0.01, doorH, openFor(outYaw, ang, 1.25, -1), -1, ang);
  };
  // gates: posts each side and a leaf swung open (wire / rail fences: tube gate; walls: plank or steel gates)
  if (run.finishedAt !== null && run.kind !== 'ditch') {
    for (const g of run.gates) {
      if (g.garage || g.breach) continue;   // a gatehouse garage fills this gap; a breach is bare
      if (run.kind === 'moat') continue;   // a moat's gap is a bridge: no posts, leaves or kit across the water
      const p0 = along(run.pts, g.at - g.w / 2), p1 = along(run.pts, g.at + g.w / 2);
      // the drive through this gate: the leaves open along it, and the entry gate's kit (sim/gateSecurity.ts) is laid out in its frame (gateKitLayout.ts)
      gateId = `wall:${run.id}:${g.at.toFixed(2)}`;
      const dc1 = driveCrossing(run, g, opts.drive), dc = dc1 ?? driveCrossing(run, g, opts.drive2), way = dc1 ? opts.drive : opts.drive2;
      const lay = dc && way ? gateKitLayout(g, dc, way, run.pts, run.kind === 'stone_wall' && g.w >= 0.35 ? 0.16 : 0.04) : null;
      if (opts.gateKit && lay && Math.abs(g.at - opts.gateKit.at) < 1e-6) {
        const K = opts.gateKit, T = lay.t, N = lay.n;
        /** The yaw that puts a box's local x along direction d (so its local z is across d). */
        const yawOf = (d: Pt) => -Math.atan2(d[1], d[0]);
        /** A steel panel from a to b, sunk into the ground where it rolls (a side wall never floats over a hollow nor stands on a rise). */
        const panel = (a: Pt, b: Pt, h: number, th: number, m: KitMaterialId) => beamFit(a[0], a[1], b[0], b[1], 0, h, th, m);
        if (K.sally) {
          // two steel side walls run in from the wall line parallel to the drive, flush with it (a wing closes any gap to the pier); a second gate frame closes the far end,
          // square to the drive and centered on it, its leaves open against the walls
          const runs: Array<[Pt, Pt]> = [];
          for (const sd of lay.sides) for (let i = 1; i < sd.length; i++) runs.push([sd[i - 1], sd[i]]);
          for (const w of lay.wings) runs.push([w.a, w.b]);
          for (const [a, b] of runs) {
            panel(a, b, KIT.height, KIT.thick, 'steel_galv');
            beam(a[0], a[1], b[0], b[1], KIT.height, 0.08 * M, 0.2 * M, 'iron');
          }
          for (const q of lay.inner) post(q[0], q[1], 2.5 * M, 0.1 * M, 'steel_galv');
          beam(lay.inner[0][0], lay.inner[0][1], lay.inner[1][0], lay.inner[1][1], 2.35 * M, 0.12 * M, 0.2 * M, 'steel_galv');
          const NE: Pt = [lay.tEnd[1], -lay.tEnd[0]], mid: Pt = [(lay.inner[0][0] + lay.inner[1][0]) / 2 - lay.tEnd[0] * 0.012, (lay.inner[0][1] + lay.inner[1][1]) / 2 - lay.tEnd[1] * 0.012];
          add('paint_yellow', new THREE.BoxGeometry(KIT.clearHalf * 1.2, 0.18 * M, 0.02 * M).rotateY(yawOf(NE)).translate(mid[0], ground(mid[0], mid[1]) + 2.45 * M, mid[1]));   // the inner gate's warning plate, facing the approach
          if (opts.rig) {
            // while a raid plays the inner leaves are pivots: hinged on the inner posts, open against the side walls, swung across the drive to meet in the middle
            const h0 = lay.innerLeaves[0][lay.innerLeaves[0].length - 1], h1 = lay.innerLeaves[1][lay.innerLeaves[1].length - 1];
            const across = Math.hypot(h1[0] - h0[0], h1[1] - h0[1]), len = across / 2 - 0.004;
            ([[h0, h1, lay.innerLeaves[0]], [h1, h0, lay.innerLeaves[1]]] as const).forEach(([h, o, lf], k) => {
              const far = lf[0], dOpen: Pt = [far[0] - h[0], far[1] - h[1]], dShut: Pt = [o[0] - h[0], o[1] - h[1]], gy = ground(h[0], h[1]);
              const ll = Math.hypot(dOpen[0], dOpen[1]) || len;
              const pieces: Array<[KitMaterialId, THREE.BufferGeometry]> = [
                ['iron', new THREE.BoxGeometry(len, 1.9 * M, 0.012).translate(len / 2, 0.08 * M + 0.95 * M, 0)],
                ['steel', new THREE.BoxGeometry(len, 0.05 * M, 0.02).translate(len / 2, 0.5 * M, 0)],
                ['steel', new THREE.BoxGeometry(len, 0.05 * M, 0.02).translate(len / 2, 1.3 * M, 0)],
                ['iron', new THREE.BoxGeometry(0.06 * M, 0.5 * M, 0.05 * M).translate(len - 0.03 * M, 0.3 * M, 0)],
              ].map(([m, g]) => [m, worldUV(g as THREE.BufferGeometry)] as [KitMaterialId, THREE.BufferGeometry]);
              void ll;
              const leaf: LeafSpec = { gate: gateId, kind: 'swing', yaw: 0, at: [h[0], gy, h[1]], open: yawOf(dOpen), closed: yawOf(dShut), shadow: true, pieces };
              opts.rig!.add(leaf);
              opts.rig!.add({ gate: gateId, kind: 'slide', axis: 'y', yaw: 0, at: [len - 0.03 * M, 0.02 * M, 0], open: 0.32 * M, closed: 0, from: 0.82, to: 1, shadow: false, parent: leaf, pieces: [['steel', new THREE.CylinderGeometry(0.014 * M, 0.014 * M, 0.5 * M, 6).translate(0, 0.14 * M, 0)]] });
              void k;
            });
          }
          else for (const lf of lay.innerLeaves) for (let i = 1; i < lf.length; i++) {   // the inner leaves, open against the side walls: a frame and two rails
            beam(lf[i - 1][0], lf[i - 1][1], lf[i][0], lf[i][1], 0.08 * M, 1.9 * M, 0.012, 'iron');
            beam(lf[i - 1][0], lf[i - 1][1], lf[i][0], lf[i][1], 0.5 * M, 0.05 * M, 0.02, 'steel');
            beam(lf[i - 1][0], lf[i - 1][1], lf[i][0], lf[i][1], 1.3 * M, 0.05 * M, 0.02, 'steel');
          }
        }
        if (K.intercom) {
          // a pole on the driver's side, outside the gate, abreast of the window of a vehicle waiting at it; the camera and the speaker plate face the approach (-t)
          const [ox, oz] = lay.intercom, gy = ground(ox, oz);
          post(ox, oz, 1.25 * M, 0.07 * M, 'steel');
          add('iron', new THREE.BoxGeometry(0.2 * M, 0.14 * M, 0.2 * M).rotateY(yawOf(N)).translate(ox, gy + 1.34 * M, oz));        // the camera head
          add('glass', new THREE.SphereGeometry(0.04 * M, 6, 4).translate(ox - T[0] * 0.11 * M, gy + 1.34 * M, oz - T[1] * 0.11 * M));   // its lens, toward the approach
          add('paint_yellow', new THREE.BoxGeometry(0.1 * M, 0.2 * M, 0.02 * M).rotateY(yawOf(N)).translate(ox - T[0] * 0.08 * M, gy + 0.95 * M, oz - T[1] * 0.08 * M));  // the speaker plate
        }
        if (K.signs) {
          // the armed-response firm's sign (sim/armedResponse.ts): a 1.3 x 0.8 m blue board with a yellow band on two steel legs, outside the gate beside the drive, square to it
          // and facing the approach, so it reads from the road at eye level
          const [sx, sz] = lay.sign, gy = ground(sx, sz), by = gy + 1.55 * M, yaw = yawOf(N);
          for (const side of [-1, 1]) add('steel', new THREE.BoxGeometry(0.06 * M, 1.9 * M, 0.06 * M).translate(sx + N[0] * 0.5 * M * side, gy + 0.95 * M - 0.01, sz + N[1] * 0.5 * M * side));
          add('container_blue', new THREE.BoxGeometry(1.3 * M, 0.8 * M, 0.05 * M).rotateY(yaw).translate(sx, by, sz));
          add('paint_yellow', new THREE.BoxGeometry(1.3 * M, 0.2 * M, 0.056 * M).rotateY(yaw).translate(sx, by - 0.2 * M, sz));
          add('paint_yellow', new THREE.BoxGeometry(0.5 * M, 0.14 * M, 0.056 * M).rotateY(yaw).translate(sx, by + 0.18 * M, sz));
        }
        if (K.motor) {
          // the cage around the motor, on the hinge side just inside the wall, long side along the drive, sunk into the ground where it slopes
          const [cx, cz] = lay.motor, gy = ground(cx, cz);
          add('steel', new THREE.BoxGeometry(0.62 * M, 0.5 * M + 0.03, 0.34 * M).rotateY(yawOf(T)).translate(cx, gy + 0.25 * M - 0.015, cz));
          add('paint_yellow', new THREE.BoxGeometry(0.64 * M, 0.06 * M, 0.36 * M).rotateY(yawOf(T)).translate(cx, gy + 0.5 * M, cz));  // its hazard stripe
        }
      }
      /** Yaw of the drive's outward direction: the leaves of a drive gate stand open along it, on the road side of the piers, clear of the road and the kit. */
      const outYaw = lay ? Math.atan2(-lay.out[1], lay.out[0]) : null;
      // a stone gatehouse (wide gate in a stone wall) and the sally port (a small side door in any ring wall) have their own piers, lintel and plank leaves
      if (g.sally || (run.kind === 'stone_wall' && g.w >= 0.35)) { stoneGate(run, g, p0, p1, outYaw); continue; }
      const tall = Math.max(1.4 * M, Math.abs(def.height) + 0.05 * M);
      // a split-rail yard's gate is timber like its fence: bare metal reads as a dark slab beside the road (no sky to reflect), so its posts and leaf are wood
      const rustic = run.kind === 'split_rail';
      for (const p of [p0, p1]) post(p.x, p.z, tall, rustic ? 0.08 * M : 0.1 * M, rustic ? 'wood_mid' : 'wood_dark', true);
      // a framed doorway: a steel lintel across the posts (the opening where a walkway meets a yard wall reads as a real door, from both sides)
      if (g.w <= 0.45 && def.height >= 0.4) {
        for (const p of [p0, p1]) post(p.x, p.z, def.height + 0.08 * M, 0.1 * M, 'steel');
        beam(p0.x, p0.z, p1.x, p1.z, def.height, 0.14 * M, 0.3 * M, 'steel');
      }
      const wall = run.kind === 'log_palisade' || run.kind === 'container_wall' || run.kind === 'container_stack' || run.kind === 'stone_wall' || run.kind === 'concrete_wall' || run.kind === 'steel_wall' || run.kind === 'electric_steel';
      // a gate stands as tall as the fence it is in: a 1.3 m farm gate in a 2.4 m wire or iron fence would leave a hole over it
      const tallFence = run.kind === 'woven_wire' || run.kind === 'chain_link' || run.kind === 'wrought_iron' || run.kind === 'iron_barbed' || run.kind === 'bar_fence';
      const leafH = wall ? Math.abs(def.height) * 0.95 : tallFence ? Math.abs(def.height) * 0.97 : 1.3 * M;
      const ang = -Math.atan2(p0.dz, p0.dx);
      /** A gate leaf, hinged at (hx, hz), `w` wide, swung open by `open` radians. */
      const leaf = (hx: number, hz: number, w: number, open: number, mirror: number) => {
        const parts: Array<[KitMaterialId, THREE.BufferGeometry]> = [];
        const fm: KitMaterialId = run.kind === 'log_palisade' ? 'wood_dark' : rustic ? 'wood_mid' : 'steel';
        const bar = (x: number, y: number, bw: number, bh: number, m: KitMaterialId = fm) => parts.push([m, new THREE.BoxGeometry(bw, bh, 0.02 * M).translate(x, y, 0)]);
        // frame
        bar(w / 2, 0.08 * M, w, 0.06 * M); bar(w / 2, leafH - 0.04 * M, w, 0.06 * M);
        bar(0.03 * M, leafH / 2, 0.06 * M, leafH); bar(w - 0.03 * M, leafH / 2, 0.06 * M, leafH);
        if (run.kind === 'log_palisade') {
          // planks with a Z brace
          for (let x = 0.12 * M; x < w - 0.06 * M; x += 0.16 * M) bar(x, leafH / 2, 0.14 * M, leafH - 0.06 * M, 'wood_mid');
          parts.push(['wood_dark', new THREE.BoxGeometry(Math.hypot(w, leafH) * 0.9, 0.08 * M, 0.03 * M).rotateZ(Math.atan2(leafH, w)).translate(w / 2, leafH / 2, 0.02 * M)]);
        } else if (wall) {
          // steel bars
          for (let x = 0.1 * M; x < w - 0.05 * M; x += 0.12 * M) bar(x, leafH / 2, 0.025 * M, leafH - 0.1 * M);
          bar(w / 2, leafH * 0.5, w, 0.05 * M);
        } else {
          // tube farm gate: five rails and a diagonal (a split-rail yard's is timber: planks, not tube)
          const rm: KitMaterialId = rustic ? 'wood_mid' : 'scaffold', rt = rustic ? 0.07 * M : 0.035 * M;
          for (const f of leafH > 1.6 * M ? [0.2, 0.4, 0.6, 0.8] : [0.3, 0.5, 0.7]) bar(w / 2, leafH * f, w, rt, rm);
          parts.push([rm, new THREE.BoxGeometry(Math.hypot(w, leafH) * 0.92, (rustic ? 0.06 : 0.03) * M, 0.02 * M).rotateZ(Math.atan2(leafH, w)).translate(w / 2, leafH / 2, 0)]);
        }
        putLeaf(parts, hx, hz, mirror, ang, open, w);
      };
      // a narrow gate is a pedestrian man-door: one leaf, even in a wall; wide ones are a double vehicle gate
      if (wall && g.w >= 0.35) { leaf(p0.x, p0.z, g.w / 2 - 0.01, openFor(outYaw, ang, 1.3, 1), 1); leaf(p1.x, p1.z, g.w / 2 - 0.01, openFor(outYaw, ang, -1.3, -1), -1); }
      else if (wall) leaf(p0.x, p0.z, g.w - 0.01, openFor(outYaw, ang, 1.4, 1), 1);
      else leaf(p0.x, p0.z, g.w * 0.96, openFor(outYaw, ang, 1.35, 1), 1);
    }
  }
  if (FIRING_STEP.has(run.kind as never)) drawStep();

  const group = new THREE.Group();
  const poolMesh = deckPools ? lampPoolMesh(deckPools) : null;
  if (poolMesh) group.add(poolMesh);
  for (const [m, list] of bits) {
    const geo = mergeGeometries(list);
    list.forEach(x => x.dispose());
    if (!geo) continue;
    const kmat = kitMaterial(m);
    const mesh = new THREE.Mesh(compactGeometry(geo, kmat), kmat);
    mesh.castShadow = m !== 'wire_mesh' && m !== 'link_haze' && m !== 'link_frame' && !(run.kind === 'moat' && m === 'fieldstone');   // (a moat's stone lip is a ribbon on the ground: no shadow triangles)
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const g of tubes) group.add(new THREE.Mesh(g, boreDark()));
  for (const dg of doors) group.add(dg);
  if (opts.rig) { const lg = buildLeaves(opts.rig); if (lg) group.add(lg); }
  // a run being built has its stack and a crew at the working end (look only: buildkit/siteDress.ts)
  if (run.finishedAt === null && run.supplied && !run0.replaces) {
    const dk = runDressKind(run.kind);
    if (dk) {
      const endS = spans.length ? spans[spans.length - 1][1] : 0, at = along(run.pts, Math.max(0, endS - 1e-4));
      const y0 = ground(at.x, at.z), yaw = -Math.atan2(at.dz, at.dx), cs = Math.cos(yaw), sn = Math.sin(yaw);
      const heightAt = (lx: number, lz: number): number => ground(at.x + lx * cs + lz * sn, at.z - lx * sn + lz * cs) - y0;   // (the site frame turned to the world, as rotateY does)
      const dress = buildSiteDress(runSitePlan({ kind: dk, left: Math.max(0, 1 - runProgress(run)), hands: 2, seed: hashStr(run.id), heightAt }), run.id, hashStr(run.id));
      if (dress) { dress.position.set(at.x, y0, at.z); dress.rotation.y = yaw; group.add(dress); }
    }
  }
  group.userData = { type: 'perimeter', runId: run.id };
  return group;
}

/** What a run under construction is dressed with: a stack of cut stone, a stack of timber and hardware, or diggers only; none for the rest (hedges, pipes, tunnels, bridges). */
function runDressKind(kind: PerimeterRun['kind']): 'stone' | 'timber' | 'dig' | null {
  if (kind === 'stone_wall') return 'stone';
  if (kind === 'earth_berm' || kind === 'ditch') return 'dig';
  return (['split_rail', 'barbed_wire', 'woven_wire', 'log_palisade', 'chain_link', 'wrought_iron', 'iron_barbed', 'steel_wall', 'electric_steel'] as string[]).includes(kind) ? 'timber' : null;
}
