/**
 * The peace-year buildings (sim/peaceProjects.ts): a one-room Schoolroom, a Grain mill (hand or water driven), a roadside Trade post, and the
 * two community pieces of a growing place (sim/civic.ts): a Meeting hall and a Clinic.
 * Modest procedural pieces on the same shell as the workshop and the coop: merged per layer and material, nothing instanced per frame, so each
 * is a handful of draw calls like its peers. SCALE v2: 1 unit = 20 ft (6 m), a person is 0.28 tall, a door 0.3, a storey 0.4.
 */
import * as THREE from 'three';
import type { KitPieceDef } from './kit';
import { M, sickSlot, type Add } from './interior';
import { Furniture } from './interior';
import { Clutter } from './clutter';
import { box, buildGabled, Parts, type FurnishCtx } from './shell';
import type { KitMaterialId } from './materials';

const cyl = (r: number, h: number, x: number, y: number, z: number, seg = 10) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z);

// ─────────────────────────────────────────────────────────────────────────
// Schoolroom: 20 × 30 ft, white clapboard, tall windows, a stove, a blackboard, rows of desks, a bell cupola
// ─────────────────────────────────────────────────────────────────────────

/** A two-seat desk with its bench behind it (the sitter faces -z, toward the blackboard). Table 1.0 × 0.45 m, bench 1.0 m. */
function schoolDesk(a: Add): void {
  Furniture.table(a, 1.0, 0.45);
  const bench = new THREE.Group();
  void bench;
  // the bench sits behind the desk (+z): a plank seat on two legs, built here so it moves with the desk
  a('wood_mid', box(1.0 * M, 0.04 * M, 0.3 * M, 0, 0.42 * M, 0.42 * M));
  for (const sx of [-1, 1]) a('wood_dark', box(0.05 * M, 0.42 * M, 0.26 * M, sx * 0.44 * M, 0, 0.42 * M));
  // a slate and a primer on the desktop
  a('panel_dark', box(0.26 * M, 0.012 * M, 0.2 * M, -0.22 * M, 0.76 * M, 0.02 * M));
  a('books', box(0.2 * M, 0.04 * M, 0.15 * M, 0.2 * M, 0.76 * M, 0.0 * M).rotateY(0.15));
}

/**
 * A stove under an open roof: the shell's chimney pipe reaches `FLUE_DROP` down through the roof and the stove's flue ends in its foot, so one pipe goes up from the stove and one stands on the roof.
 * (The flue used to run on through the rafters and sheets by itself, in three of the four halls a yard or two from the chimney that smokes.)
 */
const FLUE_DROP = 0.05;
/** The flue stands this far behind the middle of the stove (`Furniture.woodStove`). */
const STOVE_FLUE = 0.05 * M;
/** The flue's length (m) for a stove at `x` under a gable roof. */
const flueUp = (wallH: number, rise: number, W: number, x: number): number => (wallH + rise * (1 - Math.abs(x) / (W / 2)) - 0.057 - 0.004) / M - 0.88;

function schoolroom(def: KitPieceDef, seed = 1): THREE.Group {
  const W = def.cellsX * 0.5, D = def.cellsZ * 0.5;
  const wallH = 0.4, floor = def.floorY, rise = 0.22;
  const { group, chimneyTop } = buildGabled({
    W, D, floor, wallH, wallT: 0.025, rise, eave: 0.05, gableOver: 0.04, porch: def.porch,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'lap_white', inner: 'plaster' as KitMaterialId, roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'door', at: 0, w: 0.15, h: 0.3 }],
    left: [-0.45, -0.05, 0.35].map(at => ({ kind: 'window' as const, at, w: 0.14, h: 0.22, sill: 0.1 })),
    right: [-0.45, -0.05, 0.35].map(at => ({ kind: 'window' as const, at, w: 0.14, h: 0.22, sill: 0.1 })),
    chimney: { kind: 'pipe', x: -0.35, z: 0.59, drop: FLUE_DROP },
    tieBeams: [-0.4, 0.2], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, back, right, left } = c;
    // the blackboard across the back wall with its chalk tray, a clock above it, the teacher's desk and chair
    c.parts.add('wood_mid', box(0.7, 0.13, 0.012, 0, floor + 0.15, back + 0.006), 'decor');
    c.parts.add('panel_dark', box(0.66, 0.12, 0.006, 0, floor + 0.155, back + 0.014), 'decor');
    c.parts.add('wood_dark', box(0.66, 0.008, 0.02, 0, floor + 0.15, back + 0.02), 'decor');
    I({ x: 0.3, z: back + 0.2 }, a => Furniture.table(a, 1.3, 0.7));
    I({ x: 0.3, z: back + 0.3, rot: Math.PI }, a => Furniture.chair(a), false);
    c.C({ x: 0.0, z: back, y: floor + 0.33 }, a => Clutter.clock(a), 1);
    // four rows of desks in two columns with a center aisle to the door, the stove at the left wall, books and coats
    for (const z of [-0.2, 0.0, 0.2, 0.4]) for (const x of [-0.17, 0.17]) I({ x, z }, schoolDesk);
    I({ x: -0.35, z: 0.59 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, -0.35), 0.01));
    I({ x: left + 0.1, z: 0.25, rot: Math.PI / 2 }, a => Furniture.woodbox(a));
    I({ x: left + 0.04, z: -0.5, rot: Math.PI / 2 }, a => Furniture.shelfUnit(a, 1.2, 1.6, 'books'));
    I({ x: right - 0.04, z: 0.62, rot: -Math.PI / 2 }, a => Furniture.coatPegs(a, 1.2), false);
    c.C({ x: right - 0.002, z: -0.1, y: floor + 0.22, rot: -Math.PI / 2 }, a => Clutter.drawings(a), 0.9);
  }, new Parts(seed), p => {
    // the bell cupola on the ridge near the front gable: a louvered box, a little hip roof, the bell inside
    const ry = floor + wallH + rise, cz = D / 2 - 0.28;
    p.add('trim', box(0.1, 0.09, 0.1, 0, ry - 0.025, cz), 'roof');
    for (const s of [-1, 1]) {
      p.add('wood_dark', box(0.05, 0.05, 0.004, 0, ry + 0.005, cz + s * 0.051), 'roof');
      p.add('wood_dark', box(0.004, 0.05, 0.05, s * 0.051, ry + 0.005, cz), 'roof');
    }
    p.add('metal_roof', new THREE.ConeGeometry(0.085, 0.07, 4).rotateY(Math.PI / 4).translate(0, ry + 0.1, cz), 'roof');
    p.add('copper', new THREE.CylinderGeometry(0.014, 0.026, 0.035, 10).translate(0, ry + 0.02, cz), 'roof');
    p.add('iron', cyl(0.004, 0.03, 0, ry + 0.135, cz, 5), 'roof');
    // a flagstone step stone at the foot of the porch and a pair of buckets by the door
    p.add('fieldstone', box(0.2, 0.012, 0.1, 0, 0, D / 2 + def.porch + 0.06), 'foundation');
    p.add('steel', new THREE.CylinderGeometry(0.014, 0.011, 0.03, 8).translate(0.17, floor, D / 2 + def.porch - 0.03), 'decor');
  });
  group.userData.chimneyTop = chimneyTop;
  group.userData.keep = ['frame', 'rafters'];
  return group;
}

// ─────────────────────────────────────────────────────────────────────────
// Grain mill: a plank mill house, a millstone and hopper inside, an overshot wheel in the race, a sack hoist
// ─────────────────────────────────────────────────────────────────────────

function grainMill(def: KitPieceDef, seed = 1): THREE.Group {
  const W = 0.58, D = 0.72, wallH = 0.38, floor = def.floorY, rise = 0.2;
  const parts = new Parts(seed);
  parts.ox = 0.17;                                   // the house stands to the right; the wheel and race take the left of the lot
  const { group, chimneyTop } = buildGabled({
    W, D, floor, wallH, wallT: 0.025, rise, eave: 0.05, gableOver: 0.05, porch: 0.1,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'board_batten', inner: null, roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'door', at: 0.12, w: 0.14, h: 0.3 }],
    left: [{ kind: 'window', at: 0.2, w: 0.1, h: 0.12, sill: 0.14 }],
    right: [{ kind: 'window', at: -0.2, w: 0.12, h: 0.14, sill: 0.12 }, { kind: 'window', at: 0.2, w: 0.12, h: 0.14, sill: 0.12 }],
    back: [{ kind: 'window', at: 0, w: 0.1, h: 0.12, sill: 0.14 }],
    gableWindow: { front: true, w: 0.07, h: 0.09, y: 0.03 },
    tieBeams: [-0.25, 0.1], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, left, right, back } = c;
    const sy = floor + 0.004;
    // the stones in their wooden tun (vat): the bed stone, the runner on top, a hopper over it with its shoe and a spout into a flour box
    const mx = -0.02, mz = -0.1;
    I({ x: mx, z: mz }, a => {
      a('wood_dark', cyl(0.13, 0.09, 0, 0, 0, 16));
      a('concrete', cyl(0.115, 0.03, 0, 0.09, 0, 16));
      a('concrete', cyl(0.105, 0.035, 0, 0.12, 0, 16));
      a('iron', cyl(0.01, 0.1, 0, 0.12, 0, 6));
      // the hand crank on the runner: a long sweep with a handle, for the days the race runs dry
      a('wood_mid', box(0.22, 0.012, 0.014, 0.07, 0.17, 0).rotateY(0.4));
      a('wood_mid', cyl(0.007, 0.05, 0.16, 0.17, -0.07, 6));
      // the hopper: a four-sided funnel on a frame, with the feed shoe down to the eye of the stone
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) a('wood_dark', box(0.014, 0.2, 0.014, sx * 0.1, 0, sz * 0.1 + 0.0));
      a('wood_mid', new THREE.ConeGeometry(0.13, 0.12, 4, 1, true).rotateY(Math.PI / 4).rotateX(Math.PI).translate(0, 0.33, 0));
      a('wood_dark', box(0.03, 0.012, 0.1, 0, 0.19, 0.02).rotateX(-0.2));
      a('wood_mid', box(0.12, 0.05, 0.08, 0.0, 0.0, 0.2));
      a('grain', box(0.1, 0.012, 0.06, 0.0, 0.05, 0.2));
    }, true);
    // the wheel's shaft comes through the left wall to a great gear and the stone spindle (a beam and a gear wheel low on the wall)
    c.parts.add('wood_mid', new THREE.CylinderGeometry(0.014, 0.014, 0.07, 8).rotateZ(Math.PI / 2).translate(left + 0.035, floor + 0.2, mz), 'interior');   // (from the wall's inner face: the axle outside comes through the wall itself)
    c.parts.add('wood_dark', new THREE.CylinderGeometry(0.07, 0.07, 0.02, 14).rotateZ(Math.PI / 2).translate(left + 0.06, floor + 0.2, mz), 'interior');
    // a grain bin, sacks of flour and of grain, a platform scale, a shovel and a broom (the floor of a working mill)
    for (let i = 0; i < 5; i++) I({ x: right - 0.045, z: -0.25 + i * 0.07, rot: 0.3 * i }, a => a(i % 2 ? 'linen' : 'straw', new THREE.CapsuleGeometry(0.03, 0.06, 3, 8).rotateZ(Math.PI / 2).translate(0, 0.04, 0)));
    I({ x: left + 0.1, z: 0.22 }, a => { a('wood_dark', box(0.1, 0.02, 0.1, 0, 0, 0)); a('iron', box(0.012, 0.1, 0.012, 0, 0.02, -0.04)); a('iron', box(0.06, 0.006, 0.006, 0, 0.11, -0.04)); }, false);
    c.C({ x: left + 0.03, z: back + 0.1, rot: Math.PI / 2 }, a => Clutter.broom(a), 0.9);
    c.parts.add('lamp', box(0.04, 0.012, 0.04, 0, c.yE - 0.06, 0.05), 'decor');
    void sy;
  }, parts, p => {
    const hw = W / 2, hd = D / 2;
    // the sack hoist: a beam out of the front gable with a pulley, a rope and a sack hanging
    p.add('wood_dark', box(0.02, 0.02, 0.2, 0, floor + wallH + rise - 0.06, hd + 0.08), 'roof');
    p.add('iron', new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8).rotateZ(Math.PI / 2).translate(0, floor + wallH + rise - 0.06, hd + 0.17), 'roof');
    p.add('linen', cyl(0.002, 0.24, 0, floor + wallH - 0.1, hd + 0.17, 4), 'roof');
    p.add('straw', new THREE.CapsuleGeometry(0.022, 0.05, 3, 8).translate(0, floor + wallH - 0.14, hd + 0.17), 'roof');
    // the overshot wheel on the left wall: a rim with paddles, spokes, the axle through the wall, a hub
    const R = 0.19, wx = -hw - 0.07, wy = floor + 0.2, T = 0.09;
    for (const sx of [-1, 1]) p.add('wood_mid', new THREE.TorusGeometry(R, 0.007, 4, 20).rotateY(Math.PI / 2).translate(wx + sx * T / 2, wy, 0), 'decor');
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      p.add('wood_dark', box(T, 0.04, 0.008, 0, 0, 0).rotateX(a + 0.3).translate(wx, wy + Math.cos(a) * (R - 0.005), Math.sin(a) * (R - 0.005)), 'decor');
      for (const sx of [-0.03, 0.03]) p.add('wood_mid', box(0.008, 0.008, R * 0.96, 0, 0, 0).translate(0, 0, R * 0.48).rotateX(a).translate(wx + sx, wy, 0), 'decor');
    }
    p.add('iron', new THREE.CylinderGeometry(0.014, 0.014, T + 0.16, 8).rotateZ(Math.PI / 2).translate(wx + 0.03, wy, 0), 'decor');
    p.add('wood_dark', new THREE.CylinderGeometry(0.03, 0.03, T + 0.02, 10).rotateZ(Math.PI / 2).translate(wx, wy, 0), 'decor');
    // the flume: a plank trough on trestles from a stone head box at the back, ending over the top of the wheel; water standing in it
    const fz0 = -hd - 0.0, fz1 = 0, fy0 = floor + 0.3 + 0.02, fy1 = wy + R + 0.03;
    const len = Math.hypot(fz1 - fz0, fy1 - fy0), ang = Math.atan2(fy1 - fy0, fz1 - fz0);
    const flume = (w: number, h: number, x: number, y: number, mat: KitMaterialId) => p.add(mat, box(w, h, len, 0, 0, 0).rotateX(-ang).translate(x, (fy0 + fy1) / 2 + y, (fz0 + fz1) / 2), 'decor');
    flume(0.07, 0.008, wx, -0.01, 'wood_dark');
    flume(0.008, 0.035, wx - 0.034, 0.0, 'wood_mid');
    flume(0.008, 0.035, wx + 0.034, 0.0, 'wood_mid');
    flume(0.056, 0.004, wx, 0.012, 'pond_water');
    for (const z of [fz0 + 0.04, (fz0 + fz1) / 2, fz1 - 0.04]) {
      const y = fy0 + (fy1 - fy0) * (z - fz0) / (fz1 - fz0);
      for (const sx of [-1, 1]) p.add('wood_dark', box(0.014, y - 0.015, 0.014, wx + sx * 0.04, 0, z), 'decor');
      p.add('wood_dark', box(0.1, 0.012, 0.014, wx, y - 0.026, z), 'decor');
    }
    p.add('fieldstone', box(0.14, 0.3, 0.14, wx, 0, fz0 - 0.05), 'foundation');
    p.add('pond_water', box(0.1, 0.004, 0.1, wx, 0.302, fz0 - 0.05), 'decor');
    // the tailrace: a stone-edged pool under the wheel
    p.add('fieldstone', box(0.015, 0.02, 0.34, wx - 0.08, 0, 0.1), 'foundation');
    p.add('fieldstone', box(0.015, 0.02, 0.34, wx + 0.08, 0, 0.1), 'foundation');
    p.add('pond_water', box(0.145, 0.006, 0.34, wx, 0.002, 0.1), 'foundation');
    p.collide({ x0: wx - 0.09, z0: -0.2, x1: wx + 0.09, z1: 0.2 });
    p.collide({ x0: wx - 0.07, z0: fz0 - 0.12, x1: wx + 0.07, z1: fz0 + 0.02 });
  });
  group.userData.chimneyTop = chimneyTop;
  group.userData.keep = ['frame', 'rafters'];
  return group;
}

// ─────────────────────────────────────────────────────────────────────────
// Trade post: a plank store with a deep porch and a counter, a hanging sign, barrels and crates
// ─────────────────────────────────────────────────────────────────────────

function tradePost(def: KitPieceDef, seed = 1): THREE.Group {
  const W = 0.9, D = 0.78, wallH = 0.36, floor = def.floorY, rise = 0.14, porch = def.porch;
  const { group, chimneyTop } = buildGabled({
    W, D, floor, wallH, wallT: 0.025, rise, eave: 0.05, gableOver: 0.05, porch,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'board_batten', inner: null, roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'window', at: -0.22, w: 0.3, h: 0.2, sill: 0.1 }, { kind: 'door', at: 0.26, w: 0.14, h: 0.3 }],
    right: [{ kind: 'window', at: 0.05, w: 0.14, h: 0.16, sill: 0.12 }],
    left: [{ kind: 'window', at: -0.15, w: 0.14, h: 0.16, sill: 0.12 }],
    chimney: { kind: 'pipe', x: -0.3, z: -D / 2 + 0.115, drop: FLUE_DROP },
    tieBeams: [-0.2, 0.15], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, left, right, back } = c;
    // shelves of jars and goods along the back and the left wall, a counter across the room, a stove, barrels and sacks
    I({ x: 0.0, z: back + 0.04 }, a => Furniture.shelfUnit(a, 2.0, 1.9, 'jars'));
    I({ x: 0.34, z: back + 0.04 }, a => Furniture.shelfUnit(a, 0.9, 1.9, 'jars'));
    I({ x: left + 0.04, z: 0.1, rot: Math.PI / 2 }, a => Furniture.shelfUnit(a, 2.0, 1.7, 'jars'), false);
    I({ x: 0.08, z: 0.0 }, a => { a('wood_dark', box(0.5, 0.17, 0.08, 0, 0, 0)); a('wood_mid', box(0.53, 0.012, 0.1, 0, 0.17, 0)); });
    I({ x: -0.3, z: -D / 2 + 0.115 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, -0.3), 0.01));
    I({ x: right - 0.07, z: 0.2 }, a => Furniture.barrel(a));
    I({ x: right - 0.07, z: -0.05 }, a => Furniture.barrel(a));
    for (let i = 0; i < 4; i++) I({ x: right - 0.1 - (i % 2) * 0.07, z: -0.25 + (i >> 1) * 0.08, rot: 0.4 * i }, a => a(i % 2 ? 'linen' : 'straw', new THREE.CapsuleGeometry(0.03, 0.07, 3, 8).rotateZ(Math.PI / 2).translate(0, 0.04, 0)));
    // on the counter: a platform scale with its weights, a ledger, a coffee mill, a row of jars
    const cy = floor + 0.004 + 0.17;
    c.C({ x: 0.2, z: 0.0, y: cy }, a => { a('iron', box(0.06, 0.01, 0.05, 0, 0, 0)); a('steel', box(0.01, 0.07, 0.01, 0, 0.01, -0.02)); a('iron', box(0.08, 0.006, 0.006, 0, 0.075, -0.02)); }, 1);
    c.C({ x: -0.05, z: 0.0, y: cy }, a => Clutter.openBook(a), 1);
    c.C({ x: 0.05, z: 0.0, y: cy }, a => Clutter.jars(a, 3), 1);
    c.parts.add('lamp', box(0.04, 0.012, 0.04, 0, c.yE - 0.05, 0.05), 'decor');
  }, new Parts(seed), p => {
    const hw = W / 2, hd = D / 2, pz = hd + porch;
    // porch roof posts (the shell's own are painted; these stand the counter and the awning edge square)
    for (const sx of [-1, 1]) p.add('wood_mid', box(0.022, wallH + 0.005, 0.022, sx * (hw - 0.02), floor, pz - 0.02), 'decor');
    // the porch counter: a plank slab on trestle legs under the left window, with goods set out (a crate of apples, a crock, sacks)
    const cx = -0.22;
    p.add('wood_mid', box(0.34, 0.012, 0.09, cx, floor + 0.15, pz - 0.075), 'decor');
    for (const sx of [-1, 1]) p.add('wood_dark', box(0.012, 0.15, 0.07, cx + sx * 0.15, floor, pz - 0.075), 'decor');
    p.add('wood_dark', box(0.1, 0.045, 0.07, cx - 0.09, floor + 0.162, pz - 0.075), 'decor');
    p.add('fruit', new THREE.SphereGeometry(0.014, 6, 4).translate(cx - 0.11, floor + 0.215, pz - 0.075), 'decor');
    p.add('fruit', new THREE.SphereGeometry(0.014, 6, 4).translate(cx - 0.075, floor + 0.215, pz - 0.07), 'decor');
    p.add('crockery', cyl(0.025, 0.05, cx + 0.07, floor + 0.162, pz - 0.075, 8), 'decor');
    // the hanging sign: an iron arm out of the right wall, a board on two chains (a painted coin, so it reads without any lettering)
    const sx0 = hw, sz = hd - 0.14, sy = floor + wallH - 0.02;
    p.add('iron', box(0.15, 0.01, 0.01, sx0 + 0.075, sy, sz), 'decor');
    p.add('iron', box(0.01, 0.01, 0.08, sx0 + 0.075, sy - 0.005, sz - 0.0).rotateY(0), 'decor');
    for (const dz of [-0.05, 0.05]) p.add('iron', cyl(0.002, 0.04, sx0 + 0.13, sy - 0.035, sz + dz, 4), 'decor');
    p.add('wood_mid', box(0.012, 0.075, 0.14, sx0 + 0.13, sy - 0.11, sz), 'decor');
    p.add('paint_red', box(0.014, 0.022, 0.12, sx0 + 0.13, sy - 0.1, sz), 'decor');
    p.add('paint_yellow', new THREE.CylinderGeometry(0.022, 0.022, 0.016, 12).rotateZ(Math.PI / 2).translate(sx0 + 0.13, sy - 0.07, sz), 'decor');
    // crates and a barrel stacked at the right side, a bench by the door, a wagon-wheel leaning on the wall
    p.add('wood_dark', box(0.07, 0.05, 0.06, hw + 0.05, 0, pz - 0.2), 'decor');
    p.add('wood_mid', box(0.07, 0.05, 0.06, hw + 0.05, 0.05, pz - 0.2).rotateY(0.3), 'decor');
    p.add('wood_dark', new THREE.CylinderGeometry(0.03, 0.028, 0.08, 10).translate(hw + 0.06, 0.04, pz - 0.31), 'decor');
    p.add('iron', new THREE.TorusGeometry(0.03, 0.003, 4, 12).translate(hw + 0.06, 0.082, pz - 0.31).rotateX(0), 'decor');
    p.add('wood_mid', box(0.2, 0.012, 0.045, 0.2, floor + 0.075, pz - 0.05), 'decor');
    for (const sx of [-1, 1]) p.add('wood_dark', box(0.012, 0.075, 0.04, 0.2 + sx * 0.085, floor, pz - 0.05), 'decor');
    p.collide({ x0: cx - 0.17, z0: pz - 0.12, x1: cx + 0.17, z1: pz - 0.03 });
    p.collide({ x0: hw + 0.015, z0: pz - 0.25, x1: hw + 0.085, z1: pz - 0.17 });
  });
  group.userData.chimneyTop = chimneyTop;
  group.userData.keep = ['frame', 'rafters'];
  return group;
}

// ─────────────────────────────────────────────────────────────────────────
// Meeting hall: 30 × 40 ft, a plank hall with a deep porch, rows of benches with a center aisle, a low stage with a lectern and flag, a stove
// ─────────────────────────────────────────────────────────────────────────

function meetingHall(def: KitPieceDef, seed = 1): THREE.Group {
  const W = def.cellsX * 0.5, D = def.cellsZ * 0.5;
  const wallH = 0.44, floor = def.floorY, rise = 0.3, porch = def.porch;
  const win = (at: number) => ({ kind: 'window' as const, at, w: 0.14, h: 0.22, sill: 0.12 });
  const { group, chimneyTop } = buildGabled({
    W, D, floor, wallH, wallT: 0.025, rise, eave: 0.06, gableOver: 0.05, porch,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'timber_lap', inner: 'pine_panel', roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'door', at: 0, w: 0.3, h: 0.3 }, { kind: 'window', at: -0.5, w: 0.14, h: 0.22, sill: 0.12 }, { kind: 'window', at: 0.5, w: 0.14, h: 0.22, sill: 0.12 }],
    left: [-0.65, -0.2, 0.25, 0.7].map(win),
    right: [-0.65, -0.2, 0.25, 0.7].map(win),
    gableWindow: { front: true, w: 0.1, h: 0.1, y: 0.05 },
    chimney: { kind: 'pipe', x: -0.6, z: 0.61, drop: FLUE_DROP },
    tieBeams: [-0.7, -0.2, 0.3, 0.8], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, back, left, right } = c;
    // the low stage across the back: a plank platform with a step, the lectern, the flag, a table with the ledger and the ballot box
    c.parts.add('wood_mid', box(1.0, 0.045, 0.34, 0, floor + 0.005, back + 0.17), 'interior');
    c.parts.add('wood_dark', box(0.98, 0.012, 0.32, 0, floor + 0.05, back + 0.17), 'interior');
    c.parts.add('wood_dark', box(0.2, 0.02, 0.05, 0.2, floor + 0.005, back + 0.36), 'interior');
    I({ x: -0.18, z: back + 0.2, y: floor + 0.062 }, a => { a('wood_dark', box(0.1, 0.17, 0.08, 0, 0, 0)); a('wood_mid', box(0.12, 0.012, 0.1, 0, 0.17, 0).rotateX(0.2)); });
    I({ x: 0.28, z: back + 0.2, y: floor + 0.062 }, a => Furniture.table(a, 1.6, 0.6));
    c.C({ x: 0.22, z: back + 0.2, y: floor + 0.062 + 0.127 }, a => Clutter.openBook(a), 1);
    c.C({ x: 0.36, z: back + 0.2, y: floor + 0.062 + 0.127 }, a => { a('wood_dark', box(0.05, 0.04, 0.05, 0, 0, 0)); a('iron', box(0.03, 0.003, 0.003, 0, 0.04, 0)); }, 1);
    for (const sx of [-1, 1]) I({ x: 0.28 + sx * 0.2, z: back + 0.2, rot: Math.PI, y: floor + 0.062 }, a => Furniture.chair(a), false);
    // the flag on a pole at the left of the stage: seven red and white stripes and a blue canton
    c.parts.add('wood_dark', cyl(0.007, 0.34, -0.43, floor + 0.062, back + 0.08, 6), 'decor');
    c.parts.add('copper', new THREE.SphereGeometry(0.012, 6, 4).translate(-0.43, floor + 0.4, back + 0.08), 'decor');
    for (let i = 0; i < 6; i++) c.parts.add(i % 2 ? 'linen' : 'paint_red', box(0.002, 0.02, 0.17, -0.43, floor + 0.36 - i * 0.02, back + 0.165), 'decor');
    c.parts.add('quilt_blue', box(0.003, 0.06, 0.07, -0.43, floor + 0.3, back + 0.13), 'decor');
    // rows of plank benches in two blocks with a center aisle to the stage
    for (const z of [-0.45, -0.25, -0.05, 0.15, 0.35, 0.55]) for (const x of [-0.27, 0.27]) I({ x, z }, a => Furniture.bench(a, 1.7));
    // the stove at the front left corner with its woodbox, a table of coffee and cups along the right wall, the notice board by the door
    I({ x: -0.6, z: 0.61 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, -0.6), 0.01));
    I({ x: left + 0.08, z: 0.35, rot: Math.PI / 2 }, a => Furniture.woodbox(a));
    I({ x: right - 0.1, z: 0.45, rot: -Math.PI / 2 }, a => Furniture.table(a, 2.2, 0.7));
    c.C({ x: right - 0.1, z: 0.4, y: floor + 0.127, rot: 0.3 }, a => Clutter.mug(a), 1);
    c.C({ x: right - 0.1, z: 0.52, y: floor + 0.127 }, a => Clutter.mug(a, 'crockery'), 1);
    c.C({ x: right - 0.1, z: 0.64, y: floor + 0.127 }, a => Clutter.bread(a), 0.9);
    c.parts.add('wood_mid', box(0.01, 0.17, 0.26, right - 0.006, floor + 0.17, -0.35), 'decor');
    c.C({ x: right - 0.002, z: -0.38, y: floor + 0.3, rot: -Math.PI / 2 }, a => Clutter.poster(a, 0.1 * 6, 0.16 * 6, 'poster_map'), 1);
    c.C({ x: right - 0.002, z: -0.28, y: floor + 0.3, rot: -Math.PI / 2 }, a => Clutter.drawings(a), 1);
    for (const z of [-0.45, 0.05, 0.55]) c.parts.add('lamp', box(0.04, 0.012, 0.04, 0, c.yE - 0.06, z), 'decor');
    c.parts.add('iron', box(0.002, 0.07, 0.002, 0, c.yE - 0.03, 0.05), 'decor');
    I({ x: 0, z: 0.82, rot: Math.PI }, a => Furniture.rug(a, 1.6, 0.9), false);
  }, new Parts(seed), p => {
    const hw = W / 2, hd = D / 2, pz = hd + porch;
    // porch posts at the outer corners hold the run-out roof, a plank bench either side of the double door
    for (const sx of [-1, 1]) {
      p.add('trim', box(0.024, wallH + 0.005, 0.024, sx * (hw - 0.03), floor, pz - 0.03), 'decor');
      p.add('wood_mid', box(0.22, 0.012, 0.045, sx * 0.4, floor + 0.075, hd + 0.05), 'decor');
      for (const dx of [-0.09, 0.09]) p.add('wood_dark', box(0.012, 0.075, 0.04, sx * 0.4 + dx, floor, hd + 0.05), 'decor');
    }
    // the flagpole by the steps: a tall pole, a gold ball, a flag streaming in the wind
    const fx = hw + 0.14, fz = pz - 0.04;
    p.add('wood_dark', cyl(0.008, 0.9, fx, 0, fz, 6), 'decor');
    p.add('copper', new THREE.SphereGeometry(0.014, 6, 4).translate(fx, 0.92, fz), 'decor');
    for (let i = 0; i < 6; i++) p.add(i % 2 ? 'linen' : 'paint_red', box(0.2, 0.026, 0.003, fx + 0.1, 0.84 - i * 0.026, fz), 'decor');
    p.add('quilt_blue', box(0.09, 0.078, 0.004, fx + 0.045, 0.84 - 0.026 + 0.0, fz + 0.001), 'decor');
    p.collide({ x0: fx - 0.02, z0: fz - 0.02, x1: fx + 0.02, z1: fz + 0.02 });
    // the notice board on two posts out front-left: a roofed board with papers pinned to it
    const nx = -hw - 0.14, nz = pz - 0.02;
    for (const dx of [-0.1, 0.1]) p.add('wood_dark', box(0.014, 0.26, 0.014, nx + dx, 0, nz), 'decor');
    p.add('wood_mid', box(0.26, 0.17, 0.012, nx, 0.1, nz), 'decor');
    p.add('wood_dark', box(0.3, 0.015, 0.06, nx, 0.275, nz), 'decor');
    for (let i = 0; i < 4; i++) p.add(i % 2 ? 'linen' : 'straw', box(0.05, 0.06, 0.003, nx - 0.09 + i * 0.06, 0.13 + (i % 2) * 0.03, nz + 0.008).rotateZ(0.05 * (i - 1.5)), 'decor');
    p.collide({ x0: nx - 0.14, z0: nz - 0.03, x1: nx + 0.14, z1: nz + 0.03 });
    // a bell hung from a bracket over the door, and a stone step stone
    p.add('iron', box(0.05, 0.008, 0.008, 0, floor + wallH - 0.02, pz - 0.01), 'decor');
    p.add('copper', new THREE.CylinderGeometry(0.012, 0.024, 0.032, 10).translate(0, floor + wallH - 0.05, pz - 0.01), 'decor');
    p.add('fieldstone', box(0.34, 0.012, 0.1, 0, 0, pz + 0.06), 'foundation');
  });
  group.userData.chimneyTop = chimneyTop;
  group.userData.keep = ['frame', 'rafters'];
  return group;
}

// ─────────────────────────────────────────────────────────────────────────
// Clinic: 30 × 30 ft, a plain clapboard cottage with a porch ramp and a red cross sign; a waiting room, an exam room and a two-cot ward
// ─────────────────────────────────────────────────────────────────────────

function clinic(def: KitPieceDef, seed = 1): THREE.Group {
  const W = def.cellsX * 0.5, D = def.cellsZ * 0.5;
  const wallH = 0.4, floor = def.floorY, rise = 0.2, porch = def.porch;
  const { group, chimneyTop } = buildGabled({
    W, D, floor, wallH, wallT: 0.025, rise, eave: 0.05, gableOver: 0.04, porch,
    foundation: 'fieldstone', floorMat: 'floorboards', outer: 'lap_white', inner: 'plaster' as KitMaterialId, roof: 'metal_roof', trim: 'trim',
    front: [{ kind: 'door', at: 0.35, w: 0.18, h: 0.3 }, { kind: 'window', at: -0.35, w: 0.22, h: 0.2, sill: 0.1 }],
    left: [{ kind: 'window', at: -0.2, w: 0.14, h: 0.18, sill: 0.12 }, { kind: 'window', at: 0.3, w: 0.14, h: 0.18, sill: 0.12 }],
    right: [{ kind: 'window', at: -0.25, w: 0.12, h: 0.16, sill: 0.14 }, { kind: 'window', at: 0.3, w: 0.14, h: 0.18, sill: 0.12 }],
    back: [{ kind: 'window', at: -0.25, w: 0.14, h: 0.18, sill: 0.12 }, { kind: 'window', at: 0.45, w: 0.12, h: 0.16, sill: 0.14 }],
    chimney: { kind: 'pipe', x: 0.6, z: 0.44, drop: FLUE_DROP },
    tieBeams: [-0.3, 0.15], corners: 'boards',
  }, (c: FurnishCtx) => {
    const { I, left, right, back } = c;
    const pz = -0.08, px = 0.2;                              // the partition lines: waiting room in front of pz; exam room left of px, ward right of it
    c.partition(left, pz, right, pz, [{ at: 0.55, w: 0.14, sill: 0, h: 0.3 }], 'plaster' as KitMaterialId);
    c.partition(px, back, px, pz, [{ at: 0.3, w: 0.14, sill: 0, h: 0.3 }], 'plaster' as KitMaterialId);
    // waiting room: a bench along each side wall, a reception desk with the ledger and a mug, a scale, a plant, a notice, the stove by the door
    I({ x: left + 0.06, z: 0.3, rot: Math.PI / 2 }, a => Furniture.bench(a, 1.4), false);
    I({ x: left + 0.06, z: 0.05, rot: Math.PI / 2 }, a => Furniture.bench(a, 0.9), false);
    I({ x: 0.15, z: pz + 0.08 }, a => { a('wood_dark', box(0.5, 0.17, 0.08, 0, 0, 0)); a('wood_mid', box(0.53, 0.012, 0.1, 0, 0.17, 0)); });
    c.C({ x: 0.05, z: pz + 0.08, y: floor + 0.004 + 0.17 }, a => Clutter.openBook(a), 1);
    c.C({ x: 0.25, z: pz + 0.08, y: floor + 0.004 + 0.17 }, a => Clutter.mug(a), 1);
    I({ x: 0.15, z: pz + 0.2, rot: Math.PI }, a => Furniture.chair(a), false);
    I({ x: 0.6, z: 0.44 + STOVE_FLUE }, a => Furniture.woodStove(a, flueUp(wallH, rise, W, 0.6), 0.01));
    c.C({ x: left + 0.03, z: 0.55, rot: Math.PI / 2 }, a => Clutter.plant(a), 1);
    c.C({ x: right - 0.002, z: 0.05, y: floor + 0.28, rot: -Math.PI / 2 }, a => Clutter.poster(a, 0.1 * 6, 0.14 * 6, 'poster_seeds'), 1);
    // exam room: the table with a rolled sheet, a sink counter with a basin, a glass-fronted cabinet, a stool and an instrument tray
    I({ x: -0.28, z: -0.28 }, a => {
      a('steel', box(0.1, 0.01, 0.32, 0, 0.145, 0)); a('linen', box(0.095, 0.014, 0.3, 0, 0.155, 0)); a('linen', box(0.06, 0.02, 0.05, 0, 0.169, -0.12));
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a('steel', box(0.01, 0.145, 0.01, sx * 0.04, 0, sz * 0.13));
    });
    I({ x: -0.42, z: back + 0.07, rot: 0 }, a => Furniture.counter(a, 1.6, 0.4, true));
    I({ x: -0.05, z: back + 0.05 }, a => Furniture.shelfUnit(a, 0.9, 1.9, 'jars'));
    I({ x: -0.13, z: -0.3, rot: Math.PI / 2 }, a => Furniture.stool(a), false);
    c.C({ x: -0.06, z: -0.2, y: floor + 0.004 }, a => { a('steel', box(0.05, 0.006, 0.04, 0, 0.1, 0)); a('iron', box(0.004, 0.1, 0.004, -0.02, 0, -0.015)); a('iron', box(0.004, 0.1, 0.004, 0.02, 0, 0.015)); a('linen', box(0.04, 0.004, 0.03, 0, 0.106, 0)); }, 1);
    c.C({ x: -0.42, z: back + 0.06, y: floor + 0.004 + 0.153 }, a => Clutter.sickTray(a), 1);
    // the ward: two cots head to the back wall with a blanket each; the sick are put to bed in them
    I({ x: px + 0.1, z: back + 0.18 }, a => { Furniture.single(a, 'quilt_blue'); sickSlot(a); });
    I({ x: px + 0.31, z: back + 0.18 }, a => { Furniture.single(a, 'quilt_red'); sickSlot(a); });
    c.C({ x: right - 0.03, z: back + 0.1, rot: -Math.PI / 2 }, a => Furniture.nightstand(a), 1);
    for (const [x, z] of [[-0.25, 0.3], [0.2, -0.3], [0.0, 0.05]] as const) c.parts.add('lamp', box(0.04, 0.012, 0.04, x, c.yE - 0.05, z), 'decor');
    // a red cross on the white wall over the reception desk
    c.parts.add('paint_red', box(0.002, 0.07, 0.022, right - 0.003, floor + 0.3, 0.2), 'decor');
    c.parts.add('paint_red', box(0.002, 0.022, 0.07, right - 0.003, floor + 0.3, 0.2), 'decor');
  }, new Parts(seed), p => {
    const hw = W / 2, hd = D / 2, pz = hd + porch;
    // the porch ramp: a long slope down to the left of the steps, with a rail on its open side (a ramp for a stretcher or a chair)
    const rampLen = 0.5, rise2 = floor, ang = Math.atan2(rise2, rampLen);
    p.add('wood_mid', box(0.14, 0.012, Math.hypot(rampLen, rise2), 0, 0, 0).rotateX(-ang).translate(-hw + 0.08, rise2 / 2, pz - 0.0 + rampLen / 2 - 0.02), 'decor');
    for (const t of [0.0, 0.5, 1.0]) p.add('wood_dark', box(0.012, 0.075 + rise2 * (1 - t), 0.012, -hw + 0.015, 0, pz + rampLen * t), 'decor');
    p.add('wood_dark', box(0.01, 0.01, rampLen, -hw + 0.015, 0.075 + rise2 / 2, pz + rampLen / 2).rotateX(-ang * 0.5), 'decor');
    p.collide({ x0: -hw - 0.01, z0: pz, x1: -hw + 0.17, z1: pz + rampLen });
    // the roadside sign: a post with a white board and a red cross, a lantern under it that the night nurse lights
    const sx = hw + 0.16, sz = pz - 0.04;
    p.add('wood_dark', box(0.016, 0.34, 0.016, sx, 0, sz), 'decor');
    p.add('wood_dark', box(0.1, 0.012, 0.012, sx - 0.05, 0.3, sz), 'decor');
    // (box y is the base) the board faces the road (front, +z), not the side: a plank on its edge was invisible from the drive. A dark frame, a white face,
    // and a red cross centered on it (its arms cross at the middle, through both faces); the lantern hangs from the board's lower edge on a short chain.
    p.add('wood_dark', box(0.146, 0.146, 0.01, sx - 0.1, 0.162, sz), 'decor');
    p.add('linen', box(0.13, 0.13, 0.016, sx - 0.1, 0.17, sz), 'decor');
    p.add('paint_red', box(0.028, 0.092, 0.019, sx - 0.1, 0.189, sz), 'decor');
    p.add('paint_red', box(0.092, 0.028, 0.019, sx - 0.1, 0.221, sz), 'decor');
    p.add('iron', box(0.003, 0.03, 0.003, sx - 0.1, 0.132, sz), 'decor');
    p.add('lamp', box(0.024, 0.036, 0.024, sx - 0.1, 0.098, sz), 'decor');
    p.collide({ x0: sx - 0.02, z0: sz - 0.02, x1: sx + 0.02, z1: sz + 0.02 });
    // a rain barrel at the corner and a bundle of firewood under the eave
    p.add('wood_dark', new THREE.CylinderGeometry(0.03, 0.026, 0.07, 10).translate(hw + 0.04, 0.035, -hd + 0.2), 'decor');
    p.add('iron', new THREE.TorusGeometry(0.029, 0.002, 4, 12).rotateX(Math.PI / 2).translate(hw + 0.04, 0.05, -hd + 0.2), 'decor');
    p.add('fieldstone', box(0.2, 0.012, 0.1, 0.35, 0, pz + 0.06), 'foundation');
  });
  group.userData.chimneyTop = chimneyTop;
  group.userData.keep = ['frame', 'rafters'];
  return group;
}

export const CIVIC_BUILDERS: Record<string, (def: KitPieceDef, seed?: number) => THREE.Group> = { schoolroom, grain_mill: grainMill, trade_post: tradePost, meeting_hall: meetingHall, clinic };
