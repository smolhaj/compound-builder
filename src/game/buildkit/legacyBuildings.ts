/**
 * The legacy works (sim/legacyWorks.ts, docs/depth/legacy_projects.md): a stone chapel with a corner bell tower, a county library with a seed vault, and an
 * observatory: a round stone tower under a copper dome that turns, with a small study. Laid stone, so they do not rise like a framed building: the footing, then
 * the walls in two lifts inside the scaffold, the trusses, the roof, the glass and the fittings (`stoneLayers`). The stone is the family's own choice: rubble off
 * the place, or cut limestone (`Structure.finish.wall`). The copper starts bright, browns, and goes green with the years (the age tier).
 * SCALE v2: 1 unit = 20 ft (6 m), a person is 0.28 tall. Merged per layer and material like every kit piece.
 */
import * as THREE from 'three';
import type { KitPieceDef } from './kit';
import { M, piece, wallRun, Furniture, type Add } from './interior';
import { Clutter } from './clutter';
import { flueUp, STOVE_FLUE } from './civicBuildings';
import { ACTIVE, box, buildGabled, CUT_H, Parts, windowAt, type BuildLayer, type BuildOpts, type FurnishCtx, type WallOpening } from './shell';
import type { KitMaterialId } from './materials';
import { CLIP } from './clip';
import type { RuinHole, RuinPlan } from './legacyRuin';

const cyl = (r: number, h: number, x: number, y: number, z: number, seg = 10, r2 = r) => new THREE.CylinderGeometry(r2, r, h, seg).translate(x, y + h / 2, z);
/** The stone the walls are laid in (the family's choice), and the dressed stone round the openings. */
const stoneMat = (): KitMaterialId => (ACTIVE.finish?.wall === 'cut_stone' ? 'ashlar' : 'fieldstone');
const DRESSED: KitMaterialId = 'trim';
/** Small dark slates: matte (the painted sheet metal it had first mirrored a low sun as a white slab). */
const ROOF: KitMaterialId = 'shingle';
/** The dome's copper by age tier: new penny, brown, verdigris. */
const copperMat = (): KitMaterialId => (['copper_roof', 'copper_brown', 'verdigris'] as const)[ACTIVE.age];

/**
 * How a stone building shows its stages: stage 2 lays a first lift waist high (drawn in the `frame` layer) and then the full walls; the framing a timber shell
 * would show is not drawn at all (`stone` drops it). Everything else keeps the shell's own timing.
 */
export function stoneLayers(stage: number, f: number, supplied: boolean): Partial<Record<BuildLayer, number>> {
  if (stage < 2 || stage >= 5) return { frame: 0 };
  const k = supplied ? f : 0;
  if (stage === 2) return { frame: k < 0.999 ? Math.min(1, k / 0.35) : 0, walls: Math.max(0, (k - 0.35) / 0.65), deck: Math.min(1, k * 4) };
  return { frame: 0, walls: 1, deck: 1 };
}
/** A burned shell nobody has started to mend: the stone and nothing else. The scaffold and the new rafters come with the first hours of the repair. */
export const guttedLayers = (stage: number): Partial<Record<BuildLayer, number>> => (stage >= 5 ? { frame: 0 } : { stakes: 0, foundation: 1, deck: 1, frame: 0, walls: 1, rafters: 0, roof: 0, openings: 0, chimney: 0, scaffold: 0, loft: 0, interior: 0, decor: 0 });
/** A wall foot in the building's own frame: two ends, the outside on the right hand (game/buildkit/legacyRuin.ts `footOf`). */
type Foot = readonly [number, number, number, number];
/** Finish a stone building's group: no stud frame, its own stage timing. */
function stone(group: THREE.Group, chimneyTop: THREE.Vector3 | null, shell: { W: number; D: number; y0: number; wallH: number; rise: number; t: number; ox?: number; oz?: number; feet: readonly Foot[]; holes: Partial<Record<Side, readonly WallOpening[]>>; more?: readonly RuinHole[]; inner?: RuinPlan['inner']; drum?: RuinPlan['drum'] }): THREE.Group {
  const { W, D, ox = 0, oz = 0 } = shell, eave = shell.y0 + shell.wallH;
  group.userData.mainShell = { x0: ox - W / 2, x1: ox + W / 2, z0: oz - D / 2, z1: oz + D / 2, eave, ridge: eave + shell.rise };   // (props/structureDamage.ts)
  for (const o of [...group.children]) {
    const u = o.userData as { layer?: string; mat?: string };
    if (u.layer === 'frame' && u.mat === 'frame') { group.remove(o); (o as THREE.Mesh).geometry.dispose(); }
  }
  group.userData.layerFr = (stage: number, f: number, supplied: boolean) => (group.userData.ruined === 'gutted' ? guttedLayers(stage) : stoneLayers(stage, f, supplied));
  group.userData.wallFeet = shell.feet;
  group.userData.ownLamps = true;   // (its hanging lamps go out with its windows: atmosphere/Atmosphere.ts)
  const holes: RuinHole[] = [...(shell.more ?? [])];
  for (const [sd, list] of Object.entries(shell.holes) as Array<[Side, readonly WallOpening[]]>) for (const o of list) {
    const w = o.w ?? 0.16, h = o.h ?? 0.3, y = shell.y0 + (o.kind === 'window' ? o.sill ?? 0.13 : 0);
    holes.push(sd === 'front' || sd === 'back' ? { x: ox + o.at, z: oz + (sd === 'front' ? D / 2 : -D / 2), nx: 0, nz: sd === 'front' ? 1 : -1, y, w, h } : { x: ox + (sd === 'right' ? W / 2 : -W / 2), z: oz + o.at, nx: sd === 'right' ? 1 : -1, nz: 0, y, w, h });
  }
  group.userData.ruin = { x0: ox - W / 2, x1: ox + W / 2, z0: oz - D / 2, z1: oz + D / 2, floorY: shell.y0, eaveY: eave, ridgeY: eave + shell.rise, t: shell.t, holes, ...(shell.inner ? { inner: shell.inner } : {}), ...(shell.drum ? { drum: shell.drum } : {}) } satisfies RuinPlan;
  group.userData.chimneyTop = chimneyTop;
  return group;
}

/** The first lift of a rectangular shell's walls (waist high), in the `frame` layer. */
function firstLift(p: Parts, W: number, D: number, y0: number, t: number, front: readonly WallOpening[]): void {
  const was = CLIP.on; CLIP.on = false;   // (it stands where the full walls go up: the walls are what the clip audit checks)
  const mat = stoneMat(), hw = W / 2, hd = D / 2, h = 0.17, e = 0.002;
  const doors = front.filter(o => o.kind === 'door' || o.kind === 'arch').map(o => ({ at: o.at + hw, w: o.w ?? 0.16, sill: 0, h: 1 }));
  const runs: Array<[number, number, number, number, typeof doors]> = [[-hw, hd - t / 2, hw, hd - t / 2, doors], [-hw, -hd + t / 2, hw, -hd + t / 2, []], [-hw + t / 2, -hd + t, -hw + t / 2, hd - t, []], [hw - t / 2, -hd + t, hw - t / 2, hd - t, []]];
  for (const [ax, az, bx, bz, openings] of runs) wallRun((l, m, g) => p.add(m, g, l as BuildLayer), 'frame', mat, { ax, az, bx, bz, y0, h, t: t - 2 * e, openings });
  CLIP.on = was;
}

/** Take out the shell's own scaffold where `hit` says (its pieces are straight runs, tested by their middles, in the building's frame): a tower stands there. */
function dropScaffold(p: Parts, hit: (x: number, z: number) => boolean): void {
  for (const k of ['scaffold|scaffold', 'scaffold|deck']) {
    const l = p.map.get(k); if (!l) continue;
    p.map.set(k, l.filter(g => { g.computeBoundingBox(); const b = g.boundingBox!, out = hit((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2); if (out) g.dispose(); return !out; }));
  }
}
/** A scaffold along a line of standards: a pole at each point, rails and a plank walk between them at each level. */
function scaffold(p: Parts, pts: ReadonlyArray<readonly [number, number]>, top: number, levels: readonly number[]): void {
  pts.forEach(([x, z], i) => {
    p.add('scaffold', box(0.009, top + 0.03, 0.009, x, -0.03, z), 'scaffold');
    const q = pts[i + 1]; if (!q) return;
    const l = Math.hypot(q[0] - x, q[1] - z), a = -Math.atan2(q[1] - z, q[0] - x), mx = (x + q[0]) / 2, mz = (z + q[1]) / 2;
    for (const y of levels) {
      p.add('scaffold', box(l, 0.007, 0.007, 0, y + 0.13, 0).rotateY(a).translate(mx, 0, mz), 'scaffold');
      p.add('deck', box(l, 0.008, 0.05, 0, y, 0).rotateY(a).translate(mx, 0, mz), 'scaffold');
    }
  });
}

type Side = 'front' | 'back' | 'left' | 'right';
/** Put a shape drawn in the x/y plane (outward +z) on a wall's outer face: `at` along the wall, `out` clear of it. */
function onFace(g: THREE.BufferGeometry, side: Side, hw: number, hd: number, at: number, out: number, ox = 0, oz = 0): THREE.BufferGeometry {
  g.translate(0, 0, out);
  if (side === 'front') return g.translate(at + ox, 0, hd + oz);
  if (side === 'back') return g.rotateY(Math.PI).translate(at + ox, 0, -hd + oz);
  return side === 'left' ? g.rotateY(-Math.PI / 2).translate(-hw + ox, 0, at + oz) : g.rotateY(Math.PI / 2).translate(hw + ox, 0, at + oz);
}
/** A pointed head over a lancet: a colored pane in a stone arch, its springing at `y`. */
function pointed(p: Parts, side: Side, hw: number, hd: number, at: number, y: number, w: number, h: number, ox = 0, oz = 0): void {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.quadraticCurveTo(w * 0.42, h * 0.62, 0, h); s.quadraticCurveTo(-w * 0.42, h * 0.62, -w / 2, 0);
  const pane = new THREE.ShapeGeometry(s, 4), uv = pane.getAttribute('uv'), pp = pane.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + pp.getX(i) / w * 0.5, 0.5 + pp.getY(i) / h * 0.4);
  pane.userData.keepUV = true;
  p.add('stained', onFace(pane.translate(0, y, 0), side, hw, hd, at, 0.008, ox, oz), 'openings');
  // the arch stones: three short bars a side, following the curve
  const pt = (t: number): [number, number] => { const a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; return [a * w / 2 + b * w * 0.42, b * h * 0.62 + c * h]; };
  for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
    const [x0, y0] = pt(i / 3), [x1, y1] = pt((i + 1) / 3), l = Math.hypot(x1 - x0, y1 - y0) + 0.012;
    p.add(DRESSED, onFace(new THREE.BoxGeometry(l, 0.02, 0.022).rotateZ(Math.atan2(y1 - y0, sx * (x1 - x0))).translate(sx * (x0 + x1) / 2 + sx * 0.008, y + (y0 + y1) / 2 + 0.004, 0), side, hw, hd, at, 0.006, ox, oz), 'openings');
  }
}
/** The sloped cap of a buttress: a wedge, high against the wall and running down to the outer edge (`sx`: which way is out). */
function weathering(sx: number, out: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  if (sx > 0) { s.moveTo(0, 0); s.lineTo(out, 0); s.lineTo(out, 0.01); s.lineTo(0, h); } else { s.moveTo(-out, 0); s.lineTo(0, 0); s.lineTo(0, h); s.lineTo(-out, 0.01); }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}
/** Long and short dressed stones up a corner. */
function quoins(p: Parts, x: number, z: number, sx: number, sz: number, y0: number, h: number, n: number): void {
  const ch = h / n;
  for (let i = 0; i < n; i++) {
    const long = i % 2 === 0, a = long ? 0.085 : 0.05, b = long ? 0.05 : 0.085;
    p.add(DRESSED, box(a, ch - 0.005, b, x - sx * (a / 2 - 0.004), y0 + i * ch, z - sz * (b / 2 - 0.004)), 'walls');
  }
}
/** The stone over the door: a dressed panel with cut lines (no readable letters: the words are on the Works page). */
function dateStone(p: Parts, x: number, y: number, z: number, w = 0.2): void {
  p.add(DRESSED, box(w, 0.075, 0.014, x, y, z), 'openings');
  for (let i = 0; i < 3; i++) p.add('iron', box(w * (0.72 - i * 0.14), 0.006, 0.002, x, y + 0.053 - i * 0.018, z + 0.0075), 'openings');
}
/**
 * The light in an open doorway while the lamps are lit (Atmosphere shows `spill_glow` with the lit windows, never without them): a warm wash on the leaf standing
 * open, one on the floor inside the sill, and the pool on the step (`step`: its height). `at` along the front wall, whose outer face is at `z`.
 */
function doorLight(p: Parts, at: number, z: number, t: number, y0: number, w: number, h: number, step: number): void {
  const wash = (pw: number, ph: number, k = 0.3) => { const g = new THREE.PlaneGeometry(pw, ph), uv = g.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5 + (uv.getX(i) - 0.5) * 2 * k, 0.5 + (uv.getY(i) - 0.5) * 2 * k); g.userData.keepUV = true; return g; };
  // (on the leaf: a soft share of the pool's falloff, brighter toward the edge that stands in the room, not a disc of light)
  const leaf = wash(w - 0.01, h - 0.01), lu = leaf.getAttribute('uv'); for (let i = 0; i < lu.count; i++) lu.setXY(i, lu.getX(i) > 0.5 ? 0.67 : 0.8, lu.getY(i) > 0.5 ? 0.56 : 0.44);
  p.add('spill_glow', leaf.translate(w / 2, h / 2, 0.008).rotateY(1.35).translate(at - w / 2 + 0.006, y0, z - t), 'openings');
  p.add('spill_glow', wash(w * 2.2, 0.5, 0.5).rotateX(-Math.PI / 2).translate(at, y0 + 0.012, z - t - 0.2), 'openings');
  p.add('spill_glow', wash(w * 3.2, 0.72, 0.5).rotateX(-Math.PI / 2).translate(at, step, z + 0.04), 'openings');
}
/** A lamp on a chain. */
function hangLamp(p: Parts, x: number, y: number, z: number, drop: number): void {
  p.add('iron', box(0.003, drop, 0.003, x, y - drop, z), 'decor');
  p.add('iron', new THREE.TorusGeometry(0.045, 0.004, 4, 12).rotateX(Math.PI / 2).translate(x, y - drop, z), 'decor');
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; p.add('lamp', cyl(0.007, 0.022, x + Math.cos(a) * 0.045, y - drop + 0.002, z + Math.sin(a) * 0.045, 6), 'decor'); }
}

// ─────────────────────────────────────────────────────────────────────────
// Stone chapel: a 20 × 43 ft buttressed nave, a 38 ft corner tower with an open belfry, lancets, a rose window, oak pews
// ─────────────────────────────────────────────────────────────────────────

/** An oak pew facing the altar (-z): seat, back, two shaped ends, a book rail. */
const pew = (lm: number) => (a: Add): void => {
  const w = lm * M;
  a('wood_mid', box(w - 0.02, 0.01, 0.062, 0, 0.07, 0));
  a('wood_mid', box(w - 0.02, 0.075, 0.009, 0, 0.082, 0.034));
  a('wood_mid', box(w - 0.02, 0.006, 0.02, 0, 0.145, 0.045));
  for (const sx of [-1, 1]) a('wood_dark', box(0.012, 0.165, 0.085, sx * (w / 2 - 0.006), 0, 0.004));
};

/** The tower, in the nave's own frame (its center is `x`, `z`). */
export const TOWER = { x: -0.69, z: 0.785, half: 0.22, shaft: 1.0, belfry: 1.32, head: 1.4, tip: 1.86 } as const;

function stoneChapel(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = 0.98, D = 2.16, T = 0.07, y0 = def.floorY, wallH = 0.62, rise = 0.54, ox = 0.16, hw = W / 2, hd = D / 2;
  const parts = new Parts(seed, opts);
  parts.ox = ox;
  const outer = stoneMat();
  const LW = 0.115, LH = 0.31, SILL = 0.13, HEAD = 0.085;
  const lancet = (at: number): WallOpening => ({ kind: 'window', at, w: LW, h: LH, sill: SILL });
  const right = [-0.8, -0.4, 0, 0.4, 0.8], left = [-0.8, -0.4, 0, 0.4], back = [-0.21, 0, 0.21];
  const front: WallOpening[] = [{ kind: 'door', at: 0, w: 0.2, h: 0.36 }];
  const { group, chimneyTop } = buildGabled({
    W, D, floor: y0, wallH, wallT: T, rise, eave: 0.055, gableOver: 0.035, porch: 0,
    foundation: 'fieldstone', floorMat: 'pavers', outer: 'fieldstone', inner: 'plaster', roof: ROOF, trim: DRESSED, noSteps: true,
    front, back: back.map(lancet), left: left.map(lancet), right: right.map(lancet),
    chimney: { kind: 'pipe', x: 0.33, z: 0.92 }, tieBeams: [-0.6, -0.2, 0.2, 0.6], ceiling: 'pine_panel', corners: 'none',
  }, (c: FurnishCtx) => {
    const { I, back: bk, right: rt } = c, fy = y0 + 0.004;
    // the chancel: a low stone step across the end, the altar with its cloth and two candles, a lectern with the book, two high chairs
    c.parts.add('pavers', box(2 * hw - 2 * T - 0.02, 0.035, 0.4, 0, y0 + 0.006, bk + 0.21), 'interior');
    const up = fy + 0.04;
    I({ x: 0, z: bk + 0.16, y: up }, a => { a('wood_dark', box(0.28, 0.15, 0.1, 0, 0, 0)); a('linen', box(0.3, 0.008, 0.116, 0, 0.15, 0)); a('linen', box(0.09, 0.09, 0.003, 0, 0.066, 0.0585)); });
    for (const sx of [-1, 1]) c.C({ x: sx * 0.1, z: bk + 0.16, y: up + 0.158 }, a => Clutter.candle(a), 1);
    c.C({ x: 0, z: bk + 0.16, y: up + 0.158 }, a => Clutter.vaseFlowers(a), 1);
    I({ x: -0.27, z: bk + 0.32, y: up, rot: 0.25 }, a => { a('wood_dark', box(0.05, 0.16, 0.04, 0, 0, 0)); a('wood_mid', box(0.095, 0.01, 0.075, 0, 0.16, 0).rotateX(0.18)); });
    c.C({ x: -0.27, z: bk + 0.33, y: up + 0.16, rot: 0.25 }, a => Clutter.openBook(a), 1);
    for (const sx of [-1, 1]) I({ x: sx * 0.32, z: bk + 0.11, y: up }, a => Furniture.chair(a), false);
    // eight rows of pews in two blocks, an aisle down the middle, a runner on it
    for (let i = 0; i < 8; i++) for (const sx of [-1, 1]) I({ x: sx * 0.25, z: -0.43 + i * 0.15 }, pew(1.86));
    c.parts.add('rug', box(0.13, 0.004, 1.2, 0, y0 + 0.008, 0.12), 'interior');
    // the stove in the front corner, its wood, the font by the door
    I({ x: 0.33, z: 0.92 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, 0.33), 0.01));
    I({ x: -0.33, z: 0.9 }, a => { a(DRESSED, cyl(0.035, 0.11, 0, 0, 0, 8)); a(DRESSED, cyl(0.045, 0.03, 0, 0.11, 0, 8, 0.065)); a('pond_water', cyl(0.05, 0.003, 0, 0.139, 0, 8)); });
    void rt;
    for (const z of [-0.45, 0.05, 0.55]) hangLamp(c.parts, 0, c.yE - 0.02, z, 0.13);
  }, parts, p => {
    p.layer = 'openings'; p.ox = ox;   // (the nave stands to the right of its lot; everything below is in the nave's own frame, like its furniture)
    const cx = 0, y1 = y0 + SILL + LH;
    firstLift(p, W, D, y0, T, front);
    for (const at of right) pointed(p, 'right', hw, hd, at, y1 + 0.006, LW, HEAD);
    for (const at of left) pointed(p, 'left', hw, hd, at, y1 + 0.006, LW, HEAD);
    for (const at of back) pointed(p, 'back', hw, hd, at, y1 + 0.006, LW, HEAD);
    // buttresses between the windows: two steps, each with a sloped cap
    const but = (sx: number, z: number): void => {
      const x = cx + sx * hw;
      p.add(outer, box(0.1, 0.36 + y0, 0.07, x + sx * 0.048, 0, z), 'walls');
      p.add(outer, box(0.055, 0.16, 0.066, x + sx * 0.026, y0 + 0.36, z), 'walls');
      p.add(outer, weathering(sx, 0.058, 0.06, 0.078).translate(x + sx * 0.05, y0 + 0.36, z), 'walls');
      p.add(outer, weathering(sx, 0.062, 0.055, 0.074).translate(x - sx * 0.002, y0 + 0.52, z), 'walls');
      p.collide({ x0: Math.min(x, x + sx * 0.1), z0: z - 0.036, x1: Math.max(x, x + sx * 0.1), z1: z + 0.036 });
      p.add(outer, box(0.098, 0.17 + y0, 0.066, x + sx * 0.048, 0, z), 'frame');
    };
    for (const z of [-1.0, -0.6, -0.2, 0.2, 0.6, 1.0]) { but(1, z); if (z < 0.5) but(-1, z); }
    // the door: a pointed stone surround, the date stone over it, the rose window in the gable
    for (const sx of [-1, 1]) p.add(DRESSED, box(0.034, 0.37, 0.03, cx + sx * 0.125, y0, hd + 0.012), 'openings');
    pointed(p, 'front', hw, hd, 0, y0 + 0.385, 0.2, 0.1, 0, 0.012);
    dateStone(p, cx, y0 + 0.505, hd + 0.007, 0.17);
    const ry = y0 + wallH + 0.14;
    for (const [z, turn] of [[hd + 0.007, 0], [hd - T - 0.007, Math.PI]] as const) {
      const rose = new THREE.CircleGeometry(0.105, 24); rose.userData.keepUV = true;
      p.add('stained', rose.rotateY(turn).translate(cx, ry, z), 'openings');
      p.add(DRESSED, new THREE.TorusGeometry(0.113, 0.012, 5, 24).translate(cx, ry, z), 'openings');
      for (let i = 0; i < 4; i++) p.add(DRESSED, new THREE.BoxGeometry(0.21, 0.006, 0.008).rotateZ(i * Math.PI / 4).translate(cx, ry, z), 'openings');
      p.add(DRESSED, new THREE.TorusGeometry(0.035, 0.006, 4, 12).translate(cx, ry, z), 'openings');
    }
    doorLight(p, 0, hd, T, y0, 0.2, 0.36, 0.034);
    p.add('fieldstone', box(0.42, 0.03, 0.12, cx, 0, hd + 0.07), 'foundation');
    p.add('fieldstone', box(0.54, 0.014, 0.12, cx, 0, hd + 0.19), 'foundation');
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, -1]] as const) quoins(p, cx + sx * (hw + 0.002), sz * (hd + 0.002), sx, sz, y0, wallH, 9);

    // ── the bell tower at the front corner ──
    const { x: tx, z: tz, half: h2, shaft, belfry, head, tip } = TOWER, s2 = 2 * h2;
    p.add('fieldstone', box(s2 + 0.05, 0.06, s2 + 0.05, tx, -0.03, tz), 'foundation');
    const lifts = 6;
    for (let i = 0; i < lifts; i++) { const g = 0.012 * (1 - i / lifts); p.add(outer, box(s2 + g, (shaft - 0.0) / lifts, s2 + g, tx, i * shaft / lifts, tz), 'walls'); }
    p.add(outer, box(s2 + 0.01, 0.17 + y0, s2 + 0.01, tx, 0, tz), 'frame');
    // (cut open, the tower's foot is the ringing room: the rope, a ladder, a coat on a peg)
    { const e = h2, q = 0.035, c = (ax: number, az: number, bx: number, bz: number) => wallRun((l, m, g) => p.add(m, g, l as BuildLayer), 'cutwalls', outer, { ax: tx + ax, az: tz + az, bx: tx + bx, bz: tz + bz, y0, h: CUT_H + 0.01, t: 2 * q, cut: CUT_H });
      c(-e, e - q, e, e - q); c(-e, -e + q, e, -e + q); c(-e + q, -e + 2 * q, -e + q, e - 2 * q);
      p.add('pavers', box(s2 - 0.14, 0.006, s2 - 0.14, tx, y0 - 0.004, tz), 'cutwalls');
      p.add('linen', cyl(0.005, CUT_H, tx + 0.02, y0 + 0.03, tz, 6), 'cutwalls'); p.add('quilt_red', cyl(0.009, 0.05, tx + 0.02, y0 + 0.1, tz, 6), 'cutwalls');
      for (const o of [-0.03, 0.03]) p.add('wood_mid', box(0.008, CUT_H, 0.008, tx - 0.1, y0, tz - 0.04 + o), 'cutwalls'); }
    dropScaffold(p, x => x < ox - hw - 0.03);
    { const sx = -hw - 0.07; scaffold(p, [[sx, -hd - 0.07], [sx, -0.75], [sx, -0.4], [sx, -0.05], [sx, 0.3], [sx, tz - h2 - 0.09]], y0 + wallH + 0.05, [y0 + 0.2, y0 + wallH - 0.02]);
      const o = h2 + 0.09; scaffold(p, [[tx + h2 - 0.02, tz - o], [tx - o, tz - o], [tx - o, tz], [tx - o, tz + o], [tx, tz + o], [tx + h2, tz + o]], head + 0.05, [0.3, 0.66, 1.02]); }
    for (const y of [y0 + 0.5, shaft]) p.add(DRESSED, box(s2 + 0.05, 0.024, s2 + 0.05, tx, y - 0.012, tz), 'roof');   // (the dressed bands and the cornice go on with the roof: with the walls they hung in the air over piers not yet laid)
    // the belfry: four corner piers, a stone head with pointed openings, a louver behind each, the bell in the middle
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add(outer, box(0.1, belfry - shaft, 0.1, tx + sx * (h2 - 0.05), shaft, tz + sz * (h2 - 0.05)), 'walls');
    p.add(outer, box(s2, head - belfry, s2, tx, belfry, tz), 'walls');
    p.add(DRESSED, box(s2 + 0.06, 0.026, s2 + 0.06, tx, head, tz), 'roof');
    for (const side of ['front', 'back', 'left', 'right'] as const) {
      const w = s2 - 0.2, ah = 0.075;
      for (const m of [1, -1]) {   // the two haunches of the pointed head
        const arch = new THREE.Shape(); arch.moveTo(-m * w / 2, 0.001); arch.lineTo(-m * w / 2, -ah); arch.quadraticCurveTo(-m * w * 0.36, -ah * 0.3, 0, 0.001); arch.closePath();
        p.add(outer, onFace(new THREE.ExtrudeGeometry(arch, { depth: 0.05, bevelEnabled: false }).translate(0, belfry, -0.055), side, h2, h2, 0, 0, tx, tz), 'walls');
      }
      p.add('iron', onFace(box(w, 0.006, 0.006, 0, shaft + 0.1, 0), side, h2, h2, 0, -0.05, tx, tz), 'openings');
      // a slit light in the shaft
      if (side !== 'right') {
        const slit = new THREE.PlaneGeometry(0.045, 0.16); slit.userData.keepUV = true;
        p.add('stained', onFace(slit.translate(0, 0.74, 0), side, h2, h2, 0, 0.008, tx, tz), 'openings');
        for (const e of [-1, 1]) p.add(DRESSED, onFace(box(0.014, 0.18, 0.014, e * 0.03, 0.65, 0), side, h2, h2, 0, 0.004, tx, tz), 'openings');
        p.add(DRESSED, onFace(box(0.09, 0.018, 0.016, 0, 0.828, 0), side, h2, h2, 0, 0.004, tx, tz), 'openings');
      }
    }
    // the bell: a yoke across the piers, a flared bronze bell with its clapper
    const by = shaft + 0.235;
    p.add('wood_dark', box(s2 - 0.08, 0.026, 0.03, tx, by, tz), 'openings');
    const prof = [[0.0, 0.135], [0.028, 0.134], [0.044, 0.12], [0.05, 0.08], [0.058, 0.04], [0.078, 0.008], [0.082, 0]].map(([r, y]) => new THREE.Vector2(r, y));
    p.add('bronze', new THREE.LatheGeometry([...prof].reverse(), 14).translate(tx, by - 0.14, tz), 'openings');
    p.add('iron', cyl(0.012, 0.03, tx, by - 0.165, tz, 6), 'openings');
    // the spire: a steep slate pyramid, a ball and a weathervane
    p.add(ROOF, new THREE.ConeGeometry((h2 + 0.05) * Math.SQRT2, tip - head - 0.02, 4).rotateY(Math.PI / 4).translate(tx, (tip + head + 0.02) / 2 + 0.002, tz), 'roof');
    p.add('iron', cyl(0.005, 0.13, tx, tip - 0.02, tz, 5), 'openings');
    p.add('copper', new THREE.SphereGeometry(0.014, 8, 6).translate(tx, tip + 0.025, tz), 'openings');
    p.add('copper', box(0.09, 0.012, 0.003, tx, tip + 0.075, tz), 'openings');
    p.add('copper', new THREE.ConeGeometry(0.014, 0.03, 4).rotateZ(-Math.PI / 2).translate(tx + 0.058, tip + 0.081, tz), 'openings');
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) if (!(sx > 0 && sz < 0)) quoins(p, tx + sx * (h2 + 0.006), tz + sz * (h2 + 0.006), sx, sz, 0.02, shaft - 0.05, 12);
    p.collide({ x0: tx - h2, z0: tz - h2, x1: tx + h2, z1: tz + h2 });
  });
  const xl = ox - hw, xr = ox + hw, tl = ox + TOWER.x - TOWER.half, tb = TOWER.z - TOWER.half, tf = TOWER.z + TOWER.half;
  return stone(group, chimneyTop, { W, D, y0, wallH, rise, t: T, ox, holes: { front, back: back.map(lancet), left: left.map(lancet), right: right.map(lancet) },
    feet: [[xl, hd, xr, hd], [xr, hd, xr, -hd], [xr, -hd, xl, -hd], [xl, -hd, xl, tb], [xl, tb, tl, tb], [tl, tb, tl, tf], [tl, tf, xl, tf]] });
}

// ─────────────────────────────────────────────────────────────────────────
// County library: 36 × 40 ft under a slate roof with a lantern, a columned porch, a reading room, and a stone vault of seed drawers
// ─────────────────────────────────────────────────────────────────────────

/** A wall of small numbered drawers (heirloom seed): `cols` × 7 fronts, a brass pull on each. */
const seedCabinet = (cols: number) => (a: Add): void => {
  const dw = 0.05, dh = 0.042, w = cols * dw + 0.02, h = 7 * dh + 0.03;
  a('wood_dark', box(w, h, 0.07, 0, 0, 0));
  for (let r = 0; r < 7; r++) for (let c = 0; c < cols; c++) {
    const x = -w / 2 + 0.01 + (c + 0.5) * dw, y = 0.02 + r * dh;
    a((r + c) % 5 === 0 ? 'wood_dark' : 'wood_mid', box(dw - 0.006, dh - 0.006, 0.008, x, y, 0.036));
    a('linen', box(0.018, 0.009, 0.002, x, y + 0.02, 0.041));
    a('copper', box(0.008, 0.005, 0.006, x, y + 0.008, 0.043));
  }
};
/** A long oak reading table with two shaded lamps down the middle. */
const readingTable = (a: Add): void => {
  a('wood_mid', box(0.56, 0.012, 0.18, 0, 0.115, 0));
  for (const sx of [-1, 1]) { a('wood_dark', box(0.03, 0.115, 0.13, sx * 0.24, 0, 0)); a('iron', cyl(0.004, 0.04, sx * 0.14, 0.127, 0, 6)); a('paint_green', cyl(0.026, 0.018, sx * 0.14, 0.167, 0, 10, 0.014)); a('lamp', cyl(0.016, 0.004, sx * 0.14, 0.163, 0, 8)); }
  a('wood_dark', box(0.45, 0.012, 0.03, 0, 0.03, 0));
};

function countyLibrary(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = 1.8, D = 2.04, T = 0.075, y0 = def.floorY, wallH = 0.68, rise = 0.52, oz = -0.2, hw = W / 2, hd = D / 2;
  const parts = new Parts(seed, opts);
  parts.oz = oz;
  const outer = stoneMat(), VZ = -0.46;
  const tall = (at: number): WallOpening => ({ kind: 'window', at, w: 0.2, h: 0.44, sill: 0.12 });
  const side = [-0.24, 0.1, 0.44, 0.78].map(at => ({ ...tall(at), w: 0.19 }));
  const front: WallOpening[] = [{ kind: 'door', at: 0, w: 0.24, h: 0.42 }, tall(-0.56), tall(0.56)];
  const { group, chimneyTop } = buildGabled({
    W, D, floor: y0, wallH, wallT: T, rise, eave: 0.06, gableOver: 0.04, porch: 0,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'fieldstone', inner: 'plaster', roof: ROOF, trim: DRESSED, noSteps: true,
    front, back: [], left: side, right: side,
    chimney: { kind: 'pipe', x: -0.7, z: -0.36 }, tieBeams: [-0.1, 0.3, 0.7], ceiling: 'pine_panel', corners: 'none',
  }, (c: FurnishCtx) => {
    const { I, back: bk, left, right } = c;
    // the vault: a stone cross wall with one doorway and an iron door standing open, drawers of seed down both sides, jars along the end, a table to sort on
    c.partition(-hw + T, VZ, hw - T, VZ, [{ at: hw - T, w: 0.2, sill: 0, h: 0.38 }], outer);
    c.parts.add('iron', box(0.2, 0.37, 0.016, 0.1, 0, 0).rotateY(-1.25).translate(-0.1, y0 + 0.004, VZ + 0.012), 'openings');
    for (const x of [-0.6, -0.22, 0.22, 0.6]) I({ x, z: bk + 0.045 }, seedCabinet(6));
    I({ x: left + 0.045, z: -0.67, rot: Math.PI / 2 }, seedCabinet(4));
    I({ x: right - 0.045, z: -0.67, rot: -Math.PI / 2 }, seedCabinet(4));
    I({ x: 0.42, z: -0.68 }, a => Furniture.table(a, 1.5, 0.7));
    c.C({ x: 0.36, z: -0.68, y: y0 + 0.131 }, a => Clutter.jars(a, 4), 1);
    I({ x: -0.42, z: -0.68 }, a => Furniture.table(a, 1.5, 0.7));
    c.C({ x: -0.42, z: -0.68, y: y0 + 0.131 }, a => Clutter.openBook(a), 1);
    c.parts.add('lamp', box(0.05, 0.012, 0.05, 0, c.yE - 0.06, -0.7), 'decor');
    /** A bookcase to the eaves: the lower case, and one like it on top (with the upper floor's pieces, so a cutaway shows the low one). */
    const tallCase = (x: number, z: number, rot: number, lm: number): void => {
      I({ x, z, rot }, a => Furniture.shelfUnit(a, lm, 1.7, 'books'));
      c.L({ x, z, rot, y: y0 + 0.006 + 1.7 * M }, a => Furniture.shelfUnit(a, lm, 1.7, 'books'));
    };
    // the reading room: bookcases between the windows and along the vault's wall, two long tables, chairs, a globe, the chronicle on its stand
    for (const [x, rot] of [[left + 0.04, Math.PI / 2], [right - 0.04, -Math.PI / 2]] as const) for (const z of [-0.07, 0.27, 0.61]) { tallCase(x, z, rot, 0.78); }
    for (const x of [-0.42, 0.28, 0.6]) tallCase(x, VZ + 0.055, 0, 1.5);
    for (const x of [-0.36, 0.36]) {
      I({ x, z: 0.28 }, readingTable);
      for (const dx of [-0.16, 0.12]) { I({ x: x + dx, z: 0.28 + 0.15, rot: Math.PI }, a => Furniture.chair(a), false); I({ x: x + dx, z: 0.28 - 0.15 }, a => Furniture.chair(a), false); }
      c.C({ x: x - 0.04, z: 0.26, y: y0 + 0.131 }, a => Clutter.openBook(a), 1);
      c.C({ x: x + 0.22, z: 0.3, y: y0 + 0.131 }, a => Clutter.bookStack(a), 1);
    }
    I({ x: 0, z: -0.12 }, a => { a('wood_dark', box(0.07, 0.15, 0.06, 0, 0, 0)); a('wood_mid', box(0.15, 0.01, 0.11, 0, 0.15, 0).rotateX(0.2)); });
    c.C({ x: 0, z: -0.11, y: y0 + 0.17 }, a => Clutter.openBook(a), 1);
    I({ x: -0.58, z: 0.72 }, a => { a('wood_dark', cyl(0.028, 0.09, 0, 0, 0, 8, 0.012)); a('copper', new THREE.TorusGeometry(0.062, 0.004, 5, 18).translate(0, 0.155, 0)); a('quilt_blue', new THREE.SphereGeometry(0.055, 14, 10).translate(0, 0.155, 0)); a('straw', new THREE.SphereGeometry(0.0555, 6, 5, 0.4, 1.3, 0.8, 1.1).translate(0, 0.155, 0)); });
    I({ x: 0.52, z: 0.74, rot: -2.4 }, a => Furniture.armchair(a, 'quilt_blue'));
    I({ x: -0.7, z: -0.36 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, -0.7), 0.01));
    I({ x: 0, z: 0.72, rot: Math.PI / 2 }, a => Furniture.rug(a, 2.4, 1.6), false);
    for (const [x, z] of [[-0.36, 0.28], [0.36, 0.28], [0, 0.72]] as const) hangLamp(c.parts, x, c.yE - 0.01, z, 0.11);
  }, parts, p => {
    p.layer = 'openings'; p.oz = oz;   // (everything below is in the shell's own frame, like its furniture)
    const fz = hd;
    firstLift(p, W, D, y0, T, front);
    // dressed work: a plinth and an eaves course round the walls, a flat arch with a keystone over every window
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) quoins(p, sx * (hw + 0.002), sz * (hd + 0.002), sx, sz, y0, wallH, 10);
    const head = (sd: Side, at: number, w: number, y: number) => { p.add(DRESSED, onFace(box(w + 0.09, 0.04, 0.026, 0, y, 0), sd, hw, hd, at, 0.004), 'openings'); p.add(DRESSED, onFace(box(0.034, 0.056, 0.034, 0, y - 0.006, 0), sd, hw, hd, at, 0.006), 'openings'); };
    for (const o of side) { head('left', o.at, 0.19, y0 + 0.575); head('right', o.at, 0.19, y0 + 0.575); }
    for (const at of [-0.56, 0.56]) head('front', at, 0.2, y0 + 0.575);
    // blind arches on the vault's walls, where there is no glass
    for (const [sd, ats] of [['back', [-0.56, 0, 0.56]], ['left', [-0.72]], ['right', [-0.72]]] as Array<[Side, number[]]>) for (const at of ats) {
      p.add(DRESSED, onFace(box(0.2, 0.44, 0.006, 0, y0 + 0.12, 0), sd, hw, hd, at, 0.001), 'walls');   // (a dressed panel in it: the bare frame read as a window nobody had cut)
      for (const e of [-1, 1]) p.add(DRESSED, onFace(box(0.022, 0.44, 0.016, e * 0.11, y0 + 0.12, 0), sd, hw, hd, at, 0.004), 'walls');
      p.add(DRESSED, onFace(box(0.29, 0.04, 0.026, 0, y0 + 0.56, 0), sd, hw, hd, at, 0.004), 'walls');
    }
    // (it goes up as it could stand: columns, then the beams on them, then the pediment, with the walls; its roof goes on with the roof)
    // the porch: four round columns, an entablature with the name stone, a pediment, three broad steps
    const pd = 0.3, pw = 1.02, pz = fz + pd, cy = y0 + 0.56;
    p.add('fieldstone', box(pw + 0.06, y0 + 0.03, pd - 0.018, 0, -0.03, fz + pd / 2 + 0.017), 'foundation');
    p.add('pavers', box(pw + 0.05, 0.008, pd - 0.02, 0, y0 - 0.0, fz + pd / 2 + 0.017), 'foundation');
    for (let i = 0; i < 2; i++) p.add('fieldstone', box(pw - 0.1 + i * 0.12, y0 * (0.66 - i * 0.33), 0.075, 0, 0, pz + 0.05 + i * 0.075), 'foundation');
    for (const x of [-0.44, -0.2, 0.2, 0.44]) {
      p.add(DRESSED, box(0.085, 0.018, 0.085, x, y0 + 0.008, pz - 0.05), 'walls');
      p.add(DRESSED, cyl(0.034, cy - y0 - 0.05, x, y0 + 0.026, pz - 0.05, 14, 0.028), 'walls');
      p.add(DRESSED, box(0.08, 0.024, 0.08, x, cy - 0.024, pz - 0.05), 'walls');
      p.collide({ x0: x - 0.042, z0: pz - 0.092, x1: x + 0.042, z1: pz - 0.008 });
    }
    p.add(DRESSED, box(pw + 0.02, 0.075, 0.1, 0, cy, pz - 0.05), 'walls');
    for (const sx of [-1, 1]) p.add(DRESSED, box(0.08, 0.075, pd - 0.1, sx * 0.47, cy, fz + (pd - 0.1) / 2), 'walls');
    dateStone(p, 0, cy + 0.001, pz + 0.004, 0.5);
    const ph = 0.2, tri = new THREE.Shape(); tri.moveTo(-pw / 2, 0); tri.lineTo(pw / 2, 0); tri.lineTo(0, ph); tri.closePath();
    p.add(outer, new THREE.ExtrudeGeometry(tri, { depth: 0.05, bevelEnabled: false }).translate(0, cy + 0.075, pz - 0.085), 'walls');
    const sl = Math.hypot(pw / 2 + 0.05, ph * (pw / 2 + 0.05) / (pw / 2)), pa = Math.atan2(ph, pw / 2);
    for (const e of [-1, 1]) p.add(ROOF, new THREE.BoxGeometry(sl, 0.02, pd + 0.05).translate(e * sl / 2, 0.01, 0).rotateZ(-e * pa).translate(0, cy + 0.075 + ph + 0.006, fz + pd / 2 + 0.018), 'roof');
    doorLight(p, 0, hd, T, y0, 0.24, 0.42, y0 + 0.013);
    // an open book cut in the pediment
    for (const e of [-1, 1]) p.add(DRESSED, box(0.075, 0.055, 0.008, 0, 0, 0).rotateZ(e * 0.12).translate(e * 0.038, cy + 0.12, pz - 0.032), 'openings');
    // the lantern on the ridge: a glazed box with a hipped cap, light for the middle of the room
    const yR = y0 + wallH + rise, lz = 0.22, lw = 0.24, ld = 0.6;
    p.add('lead', box(lw + 0.02, 0.1, ld + 0.02, 0, yR - 0.07, lz), 'openings');
    for (const sx of [-1, 1]) for (const z of [-ld / 2 + 0.02, 0, ld / 2 - 0.02]) p.add('lead', box(0.012, 0.135, 0.012, sx * (lw / 2 - 0.036), yR + 0.028, lz + z), 'openings');   // (posts in the cap's own metal, laid before it: the cap never hangs over an empty curb)
    for (const sx of [-1, 1]) for (const z of [-0.2, 0, 0.2]) windowAt(p, sx * lw / 2, lz + z, yR + 0.045, sx, 0, 0.02, 0.12, 0.09, DRESSED);
    for (const sx of [-1, 1]) p.add(DRESSED, box(0.012, 0.13, ld, sx * (lw / 2 - 0.024), yR + 0.03, lz), 'openings');
    for (const sz of [-1, 1]) p.add(DRESSED, box(lw, 0.13, 0.012, 0, yR + 0.03, lz + sz * (ld / 2 - 0.006)), 'openings');
    { const g = new THREE.ConeGeometry(0.5, 1, 4).rotateY(Math.PI / 4).scale((lw + 0.08) * Math.SQRT2, 0.13, (ld + 0.08) * Math.SQRT2); p.add('lead', g.translate(0, yR + 0.225, lz), 'openings'); }
    p.add('lead', new THREE.SphereGeometry(0.018, 8, 6).translate(0, yR + 0.3, lz), 'openings');   // (in the cap's own metal: it goes on after the cap, not before)
    // two stone benches by the steps
    for (const sx of [-1, 1]) {
      for (const e of [-1, 1]) p.add(DRESSED, box(0.022, 0.062, 0.05, sx * 0.72 + e * 0.075, 0, fz + 0.12), 'decor');
      p.add(DRESSED, box(0.2, 0.014, 0.06, sx * 0.72, 0.062, fz + 0.12), 'decor');
      p.collide({ x0: sx * 0.72 - 0.1, z0: fz + 0.09, x1: sx * 0.72 + 0.1, z1: fz + 0.15 });
    }
  });
  const zf = oz + hd, zb = oz - hd, px = 0.54, zp = zf + 0.31;
  return stone(group, chimneyTop, { W, D, y0, wallH, rise, t: T, oz, holes: { front, left: side, right: side },
    inner: [1, -1].flatMap(nz => { const z = oz + VZ + nz * 0.01, half = hw - T, side2 = half - 0.1, m = 0.1 + side2 / 2; return [{ x: -m, z, nz, y: y0, w: side2, h: wallH }, { x: m, z, nz, y: y0, w: side2, h: wallH }, { x: 0, z, nz, y: y0 + 0.38, w: 0.2, h: wallH - 0.38 }]; }),   // (the vault's cross wall, round its doorway)
    feet: [[-hw, zf, -px, zf], [-px, zf, -px, zp], [px, zp, px, zf], [px, zf, hw, zf], [hw, zf, hw, zb], [hw, zb, -hw, zb], [-hw, zb, -hw, zf]] });
}

// ─────────────────────────────────────────────────────────────────────────
// Observatory: a 20 ft round tower under an 18 ft copper dome with an open slit, a gallery with a rail, and a gabled study
// ─────────────────────────────────────────────────────────────────────────

/** The round tower: `z` is its center in the study's own frame. */
export const DRUM = { z: -1.12, r: 0.5, t: 0.07, h: 1.0, seg: 16, floor2: 0.6, dome: 0.47 } as const;
/** The dome's slit: which way it faces (radians from +z toward +x) and half its opening. */
export const SLIT = { az: 0.42, half: 0.25 } as const;

/** The round wall as sixteen flat faces: `open` maps a face to its opening. Face i looks along angle i × 22.5° from +z toward +x. */
function drumWall(p: Parts, layer: BuildLayer, mat: KitMaterialId, y0: number, h: number, open: ReadonlyMap<number, { w: number; sill: number; h: number }>, cap = false, shrink = 0): void {
  const { seg, r, t, z } = DRUM, half = Math.PI / seg, w = 2 * r * Math.tan(half), tt = t - 2 * shrink;
  for (let i = 0; i < seg; i++) {
    const a = i * 2 * half, put = (bw: number, bh: number, x: number, y: number, m: KitMaterialId = mat, d = tt) => p.add(m, box(bw, bh, d, x, y, r - t / 2).rotateY(a).translate(0, 0, z), layer);
    const o = open.get(i), top = Math.min(h, 10);
    if (!o || o.sill >= top) { put(w, top, 0, y0); }
    else {
      const sw = (w - o.w) / 2, oh = Math.min(top, o.sill + o.h);
      for (const e of [-1, 1]) put(sw, top, e * (w - sw) / 2, y0);
      if (o.sill > 0) put(o.w, o.sill, 0, y0);
      if (oh < top) put(o.w, top - oh, 0, y0 + oh);
    }
    if (cap && !(o && o.sill <= 0)) put(w, 0.004, 0, y0 + top, 'cutcap', tt + 0.002);
  }
}

function observatory(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const W = 1.0, D = 1.2, T = 0.065, y0 = def.floorY, wallH = 0.5, rise = 0.34, hw = W / 2, hd = D / 2, oz = 0.5;
  const parts = new Parts(seed, opts);
  parts.oz = oz;
  const outer = stoneMat(), cu = copperMat();
  const win = (at: number): WallOpening => ({ kind: 'window', at, w: 0.18, h: 0.24, sill: 0.13 });
  const front: WallOpening[] = [{ kind: 'door', at: 0.2, w: 0.17, h: 0.36 }, { kind: 'window', at: -0.2, w: 0.24, h: 0.24, sill: 0.13 }];
  const { group, chimneyTop } = buildGabled({
    W, D, floor: y0, wallH, wallT: T, rise, eave: 0.05, gableOver: 0.03, porch: 0,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'fieldstone', inner: 'plaster', roof: ROOF, trim: DRESSED, noSteps: true,
    front, back: [{ kind: 'arch', at: 0, w: 0.18, h: 0.38 }], left: [win(0.28), win(-0.12)], right: [win(0.28), win(-0.12)],
    chimney: { kind: 'pipe', x: 0.34, z: -0.42 }, tieBeams: [-0.15, 0.25], ceiling: 'pine_panel', corners: 'none',
  }, (c: FurnishCtx) => {
    const { I, left, right } = c;
    // the study: a chart table under the window, a desk with the log, a wall of books, a cot for the long nights, the stove
    I({ x: -0.2, z: 0.4 }, a => Furniture.table(a, 1.5, 0.75));
    c.C({ x: -0.24, z: 0.4, y: y0 + 0.131 }, a => { a('linen', box(0.15, 0.002, 0.1, 0, 0, 0)); a('panel_dark', box(0.13, 0.002, 0.085, 0, 0.002, 0)); a('copper', cyl(0.006, 0.006, 0.05, 0.004, 0.03, 8)); }, 1);
    c.C({ x: -0.1, z: 0.42, y: y0 + 0.131 }, a => Clutter.mug(a), 1);
    I({ x: -0.2, z: 0.27, rot: 0 }, a => Furniture.chair(a), false);
    I({ x: left + 0.04, z: 0.08, rot: Math.PI / 2 }, a => Furniture.shelfUnit(a, 1.0, 2.4, 'books'));
    I({ x: right - 0.09, z: 0.1, rot: -Math.PI / 2 }, a => Furniture.table(a, 1.1, 0.6));
    c.C({ x: right - 0.09, z: 0.1, y: y0 + 0.131, rot: -Math.PI / 2 }, a => Clutter.openBook(a), 1);
    I({ x: 0.34, z: -0.42 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, 0.34), 0.01));
    I({ x: left + 0.1, z: -0.37 }, a => Furniture.single(a, 'quilt_blue'));
    c.C({ x: 0, z: 0.05, y: y0 + 0.006 }, a => Furniture.rug(a, 1.5, 1.1), 1);
    hangLamp(c.parts, 0, c.yE - 0.02, 0.1, 0.09);
  }, parts, p => {
    const { z: dz, r, h: dh, floor2, dome: dr, t } = DRUM, yT = y0 + dh;
    p.layer = 'openings'; p.oz = oz;   // (everything below is in the study's own frame, like its furniture)
    firstLift(p, W, D, y0, T, front);
    for (const [sx, sz] of [[1, 1], [-1, 1]] as const) quoins(p, sx * (hw + 0.002), sz * (hd + 0.002), sx, sz, y0, wallH, 7);
    for (const o of front) if (o.kind === 'window') p.add(DRESSED, box(0.32, 0.032, 0.026, o.at, y0 + 0.385, hd + 0.004), 'openings');
    dateStone(p, 0.2, y0 + 0.41, hd + 0.007, 0.2);
    doorLight(p, 0.2, hd, T, y0, 0.17, 0.36, 0.034);
    p.add('fieldstone', box(0.34, 0.03, 0.12, 0.2, 0, hd + 0.07), 'foundation');
    // ── the round tower ──
    p.add('fieldstone', cyl(r + 0.03, y0 + 0.03, 0, -0.03, dz, 32), 'foundation');
    p.add('pavers', cyl(r - t, 0.006, 0, y0, dz, 24), 'deck');
    // (the doorway from the study is face 0; lights on the two sides, the back, and four high ones round the observing floor)
    const open = new Map<number, { w: number; sill: number; h: number }>([[0, { w: 0.17, sill: 0, h: 0.38 }], [4, { w: 0.1, sill: 0.14, h: 0.22 }], [12, { w: 0.1, sill: 0.14, h: 0.22 }], [8, { w: 0.1, sill: 0.14, h: 0.22 }]]);
    const lift = 0.17;
    { const was = CLIP.on; CLIP.on = false; drumWall(p, 'frame', outer, y0, lift, open, false, 0.002); CLIP.on = was; }
    drumWall(p, 'cutwalls', outer, y0, CUT_H, open, true);
    drumWall(p, 'walls', outer, y0, dh, open);
    for (const i of [4, 8, 12]) {
      const a = i * Math.PI / 8, nx = Math.round(Math.sin(a)), nz = Math.round(Math.cos(a));
      windowAt(p, nx * r, dz + nz * r, y0 + 0.14, nx, nz, t, 0.1, 0.22, DRESSED);
      p.add(DRESSED, box(0.17, 0.03, 0.024, 0, y0 + 0.385, r + 0.004).rotateY(a).translate(0, 0, dz), 'openings');
    }
    // bands of dressed stone: one at the observing floor, a cornice under the dome
    const band = (y: number, h: number, out: number, layer: BuildLayer) => { for (let i = 0; i < 16; i++) p.add(DRESSED, box(2 * (r + out) * Math.tan(Math.PI / 16) + 0.002, h, t * 0.7, 0, y, r + out - t * 0.35).rotateY(i * Math.PI / 8).translate(0, 0, dz), layer); };
    band(y0 + floor2 - 0.02, 0.028, 0.012, 'roof');
    band(yT - 0.004, 0.034, 0.03, 'roof');
    // the gallery: a stone walk on brackets under the dome, an iron rail (the ground falls away and the trees are below)
    const gy = y0 + floor2 + 0.03, gr = 0.63;
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      if (Math.cos(a) > 0.75) continue;   // (the study's roof is there: the walk stops at it)
      p.add('deck', box(2 * gr * Math.tan(Math.PI / 16), 0.014, gr - r + 0.002, 0, gy, (gr + r) / 2).rotateY(a).translate(0, 0, dz), 'roof');
      p.add('iron', box(0.012, 0.012, gr - r, 0, gy - 0.012, (gr + r) / 2).rotateY(a).translate(0, 0, dz), 'roof');
      p.add('iron', box(0.012, 0.15, 0.012, 0, 0, 0).rotateX(0.82).translate(0, gy - 0.105, r - 0.002).rotateY(a).translate(0, 0, dz), 'roof');
      for (const y of [0.075, 0.15]) p.add('iron', box(2 * gr * Math.tan(Math.PI / 16) + 0.004, 0.007, 0.007, 0, gy + y, gr - 0.008).rotateY(a).translate(0, 0, dz), 'openings');
      for (const e of [-0.5, 0]) p.add('iron', box(0.007, 0.15, 0.007, e * 2 * gr * Math.tan(Math.PI / 16), gy + 0.014, gr - 0.008).rotateY(a).translate(0, 0, dz), 'openings');
    }
    // the way out onto it: a low iron-bound door in the back of the drum
    p.add('door', box(0.12, 0.27, 0.012, 0, gy + 0.014, r + 0.005).rotateY(Math.PI).translate(0, 0, dz), 'openings');
    p.add(DRESSED, box(0.17, 0.026, 0.02, 0, gy + 0.288, r + 0.006).rotateY(Math.PI).translate(0, 0, dz), 'openings');
    // ── the dome: a rail ring, then copper gores one by one, an open slit with its two shutters rolled back ──
    const yD = yT + 0.03, n = 14, gap = SLIT.half, span = 2 * Math.PI - 2 * gap;
    p.add('iron', new THREE.TorusGeometry(dr + 0.012, 0.011, 5, 32).rotateX(Math.PI / 2).translate(0, yD, dz), 'rafters');
    // (three's sphere starts its phi at -x and runs toward +z: an angle from +z toward +x is phi = az + pi / 2)
    const phi0 = SLIT.az + Math.PI / 2 + gap;
    for (let i = 0; i < n; i++) {
      const a0 = phi0 + span * i / n, da = span / n;
      p.add(cu, new THREE.SphereGeometry(dr, 2, 7, a0, da, 0, Math.PI / 2).translate(0, yD, dz), 'roof');
      // the inside of the gore (boarded), so the open slit does not look through to the sky
      const inn = new THREE.SphereGeometry(dr - 0.012, 1, 5, a0, da, 0, Math.PI / 2), ix = inn.getIndex()!;
      for (let k = 0; k < ix.count; k += 3) { const s = ix.getX(k); ix.setX(k, ix.getX(k + 1)); ix.setX(k + 1, s); }
      p.add('wood_mid', inn.translate(0, yD, dz), 'roof');
      // a standing seam at each joint; the same arcs stand as bare ribs while the roof goes on
      const rib = () => new THREE.TorusGeometry(dr + 0.004, 0.006, 4, 9, Math.PI / 2).rotateY(a0 + Math.PI).translate(0, yD, dz);
      p.add(cu, rib(), 'roof');
      p.add('iron', rib().scale(1, 1, 1), 'rafters');
    }
    // the slit's cheeks and the two shutters parked beside it: curved strips standing a little proud of the shell
    for (const e of [-1, 1]) {
      const a = SLIT.az + Math.PI / 2 + e * gap;
      p.add('iron', new THREE.TorusGeometry(dr + 0.006, 0.011, 5, 12, Math.PI / 2).rotateY(a + Math.PI).translate(0, yD, dz), 'roof');
      const s0 = e > 0 ? a + 0.02 : a - 0.3;
      p.add(cu, new THREE.SphereGeometry(dr + 0.022, 3, 7, s0, 0.28, 0.12, Math.PI / 2 - 0.14).translate(0, yD, dz), 'roof');
    }
    p.add(cu, cyl(0.05, 0.03, 0, yD + dr - 0.012, dz, 12, 0.03), 'openings');
    p.add(cu, new THREE.SphereGeometry(0.016, 8, 6).translate(0, yD + dr + 0.034, dz), 'openings');
    dropScaffold(p, (_x, z) => z < oz - hd - 0.03);
    scaffold(p, Array.from({ length: 13 }, (_, i): [number, number] => { const a = 0.55 + i * (2 * Math.PI - 1.1) / 12; return [Math.sin(a) * (r + 0.1), dz + Math.cos(a) * (r + 0.1)]; }), yT + 0.1, [0.3, 0.66, yT - 0.06]);
    // ── the instrument: its own pier up through both floors, a fork, a brass tube looking out of the slit ──
    p.add('concrete', cyl(0.075, 0.2, 0, y0, dz, 12, 0.07), 'interior');
    p.add('concrete', cyl(0.07, floor2 - 0.22, 0, y0 + 0.2, dz, 12, 0.06), 'loft');
    p.collide({ x0: -0.075, z0: dz - 0.075, x1: 0.075, z1: dz + 0.075 });
    p.add('deck', cyl(r - t - 0.004, 0.02, 0, y0 + floor2 - 0.02, dz, 24), 'loft');
    p.add('concrete', cyl(0.055, 0.17, 0, y0 + floor2, dz, 12, 0.045), 'loft');
    const ty = y0 + floor2 + 0.3, turn = (g: THREE.BufferGeometry) => g.rotateX(-0.72).rotateY(SLIT.az).translate(0, ty, dz);   // (the tube lies along +z, then tips up 41 degrees)
    p.add('iron', box(0.1, 0.03, 0.05, 0, 0, 0).rotateY(SLIT.az).translate(0, ty - 0.13, dz), 'loft');
    for (const e of [-1, 1]) p.add('iron', box(0.014, 0.13, 0.05, e * 0.05, 0, 0).rotateY(SLIT.az).translate(0, ty - 0.11, dz), 'loft');
    p.add('brass', turn(new THREE.CylinderGeometry(0.036, 0.03, 0.62, 14).rotateX(Math.PI / 2).translate(0, 0, 0.1)), 'loft');
    p.add('brass', turn(new THREE.CylinderGeometry(0.043, 0.043, 0.06, 14).rotateX(Math.PI / 2).translate(0, 0, 0.42)), 'loft');
    p.add('panel_dark', turn(new THREE.CircleGeometry(0.036, 14).translate(0, 0, 0.4515)), 'loft');
    p.add('iron', turn(cyl(0.013, 0.09, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 0, -0.29)), 'loft');
    p.add('brass', turn(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 8).rotateX(Math.PI / 2).translate(0, 0.052, 0.02)), 'loft');
    // the round room below: a stair winding up the wall (its upper half with the upper floor's pieces), a bench with a mirror half ground, crates of glass plates
    piece(p.sink, 'interior', { x: 0.3, z: dz - 0.02, rot: -Math.PI / 2, y: y0 + 0.006 }, a => { Furniture.workbench(a, 1.9); a('steel', cyl(0.032, 0.012, 0.08, 0.1535, -0.015, 14)); a('glass', cyl(0.026, 0.004, 0.08, 0.1655, -0.015, 14)); });   // (the mirror half ground lies on it)
    for (const [x, z, y] of [[0.17, -0.31, 0], [0.17, -0.31, 0.055], [0.08, -0.34, 0]] as const) p.add('wood_mid', box(0.07, 0.05, 0.055, x, y0 + 0.006 + y, dz + z), 'interior');
    const steps = 13;
    for (let i = 0; i < steps; i++) {
      const a = 3.55 + i * 0.2, sy = y0 + (i + 1) * (floor2 - 0.03) / (steps + 1), lay: BuildLayer = sy > y0 + CUT_H + 0.02 ? 'loft' : 'interior';
      p.add('wood_mid', box(0.14, 0.012, 0.085, r - t - 0.078, sy, 0).rotateY(a - Math.PI / 2).translate(0, 0, dz), lay);
      const post = Math.min(0.13, y0 + floor2 - 0.026 - sy - 0.012);   // (a rail post stops under the observing floor)
      if (post > 0.02) p.add('iron', cyl(0.004, post, Math.sin(a) * (r - t - 0.145), sy + 0.012, dz + Math.cos(a) * (r - t - 0.145), 4), lay);
    }
    p.add('lamp', box(0.03, 0.03, 0.03, 0.3, y0 + 0.4, dz + 0.24), 'decor');
    p.collide({ x0: -r, z0: dz - r, x1: -0.1, z1: dz - 0.32 }, { x0: 0.1, z0: dz - r, x1: r, z1: dz - 0.32 }, { x0: -r, z0: dz - r, x1: -0.38, z1: dz + r - 0.12 }, { x0: 0.38, z0: dz - r, x1: r, z1: dz + r - 0.12 }, { x0: -0.12, z0: dz - r, x1: 0.12, z1: dz - r + t });
  });
  const { z: dz, r, t: dt, h: dh } = DRUM, zf = oz + hd, zb = oz - hd, zc = oz + dz, xj = 0.36, ring: Foot[] = [];
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8; if (Math.cos(a) > 0.72) continue; const e = Math.PI / 16, R = r / Math.cos(e); ring.push([Math.sin(a - e) * R, zc + Math.cos(a - e) * R, Math.sin(a + e) * R, zc + Math.cos(a + e) * R]); }
  return stone(group, chimneyTop, { W, D, y0, wallH, rise, t: T, oz, holes: { front, left: [win(0.28), win(-0.12)], right: [win(0.28), win(-0.12)] },
    more: ([[1, 0], [0, -1], [-1, 0]] as const).map(([nx, nz]) => ({ x: nx * r, z: zc + nz * r, nx, nz, y: y0 + 0.14, w: 0.1, h: 0.22 })), drum: { x: 0, z: zc, r, t: dt, top: y0 + dh },
    feet: [[-hw, zf, hw, zf], [hw, zf, hw, zb], [hw, zb, xj, zb], [-xj, zb, -hw, zb], [-hw, zb, -hw, zf], ...ring] });
}

export const LEGACY_BUILDERS: Record<string, (def: KitPieceDef, seed?: number, opts?: BuildOpts) => THREE.Group> = { stone_chapel: stoneChapel, county_library: countyLibrary, observatory };
