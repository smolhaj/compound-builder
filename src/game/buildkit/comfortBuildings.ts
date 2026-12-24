/**
 * The buildable comfort pieces (sim/comfortPieces.ts; GDS §2.4): a fire pit, a play area and a porch. Procedural, layered
 * for construction (shell.ts Parts), built only when the player stakes one (nothing stands in memory before that). SCALE v2:
 * 1 unit ≈ 6 m (M = 1 m), a person ≈ 0.28 tall. The fire's flame and glow are not part of this geometry: the atmosphere
 * lights them by the evening (game/props/firePit.ts `makeFireFx`).
 */
import * as THREE from 'three';
import { CELL, type KitPieceDef } from './kit';
import { box, Parts } from './shell';

const cylY = (r: number, h: number, x: number, y: number, z: number, seg = 8) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z);
/** A log lying on the ground along a direction `a` (radians about y), its middle at (x, z). */
const logAt = (r: number, len: number, x: number, y: number, z: number, a: number) => new THREE.CylinderGeometry(r, r, len, 7).rotateZ(Math.PI / 2).rotateY(-a).translate(x, y + r, z);
/** A straight bar between two points (a rail, a chain, a rafter). */
function bar(ax: number, ay: number, az: number, bx: number, by: number, bz: number, t: number, t2 = t): THREE.BufferGeometry {
  const dx = bx - ax, dy = by - ay, dz = bz - az, L = Math.hypot(dx, dy, dz);
  const g = new THREE.BoxGeometry(t, L, t2);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
  g.applyQuaternion(q);
  return g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
}
const hash = (a: number, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

// ────────────────────────────────────────────────────
// Fire pit: a ring of fieldstone, four log benches, a flagstone path, a woodpile and a pot on a tripod
// ────────────────────────────────────────────────────

/** Ring radius (to the stones' centers) and the bench radius. */
export const FIRE_RING_R = 0.1, FIRE_BENCH_R = 0.3;

function firePit(def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const hw = def.cellsX * CELL / 2 - 0.04;
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * hw, -0.02, sz * hw));
  // foundation: a bed of gravel, the stone ring and the ash
  p.layer = 'foundation';
  p.add('gravel', cylY(0.4, 0.008, 0, -0.002, 0, 24));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + hash(i, seed) * 0.15, r = FIRE_RING_R + (hash(i, 2) - 0.5) * 0.01;
    p.add('fieldstone', new THREE.DodecahedronGeometry(0.027 + hash(i, 3) * 0.008, 0).scale(1.2, 0.75, 1).rotateY(hash(i, 4) * 3).translate(Math.cos(a) * r, 0.016, Math.sin(a) * r));
  }
  p.add('oil_stain', cylY(FIRE_RING_R - 0.012, 0.004, 0, 0.006, 0, 14));
  // frame: four split-log benches around it, ends set on stones
  p.layer = 'frame';
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * FIRE_BENCH_R, z = Math.sin(a) * FIRE_BENCH_R;
    p.add('log_wall', logAt(0.03, 0.24, x, 0.012, z, a + Math.PI / 2));
    for (const s of [-1, 1]) p.add('fieldstone', cylY(0.016, 0.014, x + Math.cos(a + Math.PI / 2) * s * 0.09, 0, z + Math.sin(a + Math.PI / 2) * s * 0.09, 6));
  }
  // deck (timed like the roof stage): the flagstone path in from the front and a ring of pavers about the benches
  p.layer = 'deck';
  for (let k = 0; k < 4; k++) p.add('fieldstone', box(0.09, 0.012, 0.065, 0, 0, 0).rotateY((hash(k, 6) - 0.5) * 0.6).translate((hash(k, 5) - 0.5) * 0.04, 0, 0.3 + k * 0.095));
  // the woodpile (split logs stacked two high) and the tripod with a pot, at the end of the finish work
  p.layer = 'interior';
  for (let k = 0; k < 3; k++) p.add('log_wall', logAt(0.012, 0.14, -0.3, 0, -0.34 + k * 0.026, 0));
  for (let k = 0; k < 2; k++) p.add('log_wall', logAt(0.012, 0.14, -0.3, 0.024, -0.327 + k * 0.026, 0));
  for (let k = 0; k < 3; k++) {
    const a = k * 2.094 + 0.5;
    p.add('iron', bar(Math.cos(a) * 0.085, 0.002, Math.sin(a) * 0.085, 0, 0.17, 0, 0.004));
  }
  p.add('iron', new THREE.SphereGeometry(0.022, 8, 6).scale(1, 0.8, 1).translate(0, 0.098, 0));
  p.collide({ x0: -FIRE_RING_R - 0.02, z0: -FIRE_RING_R - 0.02, x1: FIRE_RING_R + 0.02, z1: FIRE_RING_R + 0.02 }, { x0: -0.38, z0: -0.36, x1: -0.22, z1: -0.28 });
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4, x = Math.cos(a) * FIRE_BENCH_R, z = Math.sin(a) * FIRE_BENCH_R; p.collide({ x0: x - 0.05, z0: z - 0.05, x1: x + 0.05, z1: z + 0.05 }); }
  const g = p.finish();
  g.userData.chimneyTop = null;
  g.userData.keep = ['frame', 'roof', 'walls'];
  g.userData.stageAs = { deck: 'roof' };
  g.userData.fireFx = true;
  return g;
}

// ────────────────────────────────────────────────────
// Play area: a fenced yard of wood chips, a swing set, a slide tower, a sandbox
// ────────────────────────────────────────────────────

function playArea(def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const W = def.cellsX * CELL, D = def.cellsZ * CELL, hw = W / 2 - 0.04, hd = D / 2 - 0.04;
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * hw, -0.02, sz * hd));
  // foundation: the wood-chip bed and the sandbox curb
  p.layer = 'foundation';
  p.add('earth', box(W - 0.08, 0.008, D - 0.08, 0, -0.003, 0));
  const sbx = -hw + 0.3, sbz = hd - 0.3, sb = 0.4 * 0.5;
  p.add('wood_mid', box(0.4, 0.04, 0.012, sbx, 0, sbz - sb)); p.add('wood_mid', box(0.4, 0.04, 0.012, sbx, 0, sbz + sb));
  p.add('wood_mid', box(0.012, 0.04, 0.4, sbx - sb, 0, sbz)); p.add('wood_mid', box(0.012, 0.04, 0.4, sbx + sb, 0, sbz));
  p.add('straw', box(0.38, 0.03, 0.38, sbx, 0, sbz));
  // frame: the swing set (an A-frame at each end of a top bar), the slide tower on four posts, and a bench for the grown-ups
  p.layer = 'frame';
  const sx0 = -0.15, sw = 0.55, top = 0.4, sz = -hd + 0.2;
  for (const ex of [sx0 - sw / 2, sx0 + sw / 2]) for (const s of [-1, 1]) p.add('wood_mid', bar(ex, 0, sz + s * 0.12, ex, top, sz, 0.022));
  p.add('wood_mid', bar(sx0 - sw / 2 - 0.02, top, sz, sx0 + sw / 2 + 0.02, top, sz, 0.026));
  for (const sx of [sx0 - 0.1, sx0 + 0.1]) {
    p.add('iron', bar(sx - 0.015, top - 0.01, sz, sx - 0.015, 0.075, sz, 0.003));
    p.add('iron', bar(sx + 0.015, top - 0.01, sz, sx + 0.015, 0.075, sz, 0.003));
    p.add('rubber', box(0.055, 0.008, 0.026, sx, 0.067, sz));
  }
  const tx = hw - 0.18, tz = -hd + 0.18, tw = 0.17, th = 0.22;
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.add('wood_mid', box(0.018, th, 0.018, tx + a * tw / 2, 0, tz + b * tw / 2));
  p.add('wood_mid', box(tw + 0.02, 0.01, tw + 0.02, tx, th, tz));
  for (const a of [-1, 1]) p.add('wood_mid', box(0.01, 0.07, tw, tx + a * tw / 2, th + 0.01, tz));       // the guard rails
  p.add('wood_mid', box(tw, 0.07, 0.01, tx, th + 0.01, tz - tw / 2));
  for (let k = 0; k < 5; k++) p.add('wood_mid', box(0.06, 0.007, 0.012, tx - tw / 2 - 0.0, 0.02 + k * 0.04, tz + tw / 2 + 0.03));    // the ladder rungs on the front
  p.add('wood_mid', box(0.012, 0.2, 0.012, tx - 0.03, 0.01, tz + tw / 2 + 0.03));
  p.add('wood_mid', box(0.012, 0.2, 0.012, tx + 0.03, 0.01, tz + tw / 2 + 0.03));
  for (const x of [-hw + 0.1, -hw + 0.3]) p.add('wood_mid', box(0.012, 0.04, 0.05, x, 0, hd - 0.1));       // the bench by the gate
  p.add('wood_mid', box(0.25, 0.012, 0.06, -hw + 0.2, 0.04, hd - 0.1));
  p.add('wood_mid', box(0.25, 0.04, 0.008, -hw + 0.2, 0.052, hd - 0.13));
  // roof: the tower's hip roof, a red pyramid on four posts
  p.layer = 'roof';
  for (const a of [-1, 1]) for (const b of [-1, 1]) p.add('wood_mid', box(0.014, 0.17, 0.014, tx + a * tw / 2, th + 0.01, tz + b * tw / 2));
  p.add('paint_red', new THREE.ConeGeometry((tw + 0.06) * 0.72, 0.08, 4).rotateY(Math.PI / 4).translate(tx, th + 0.18 + 0.04, tz));
  // the slide chute off the tower's front, a steel run with side rails, down to the chips
  p.layer = 'frame';
  const sl = 0.4;
  p.add('steel', bar(tx, th + 0.012, tz + tw / 2, tx, 0.012, tz + tw / 2 + sl, 0.085, 0.006));
  // walls: the rail fence on three sides and the front, a gate at the front
  p.layer = 'walls';
  const runs: Array<[number, number, number, number]> = [[-hw, -hd, hw, -hd], [-hw, -hd, -hw, hd], [hw, -hd, hw, hd], [-hw, hd, -0.14, hd], [0.14, hd, hw, hd]];
  for (const [ax, az, bx, bz] of runs) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 0.2)), a = -Math.atan2(bz - az, bx - ax);
    for (let k = 0; k <= n; k++) p.add('wood_dark', box(0.016, 0.17, 0.016, ax + (bx - ax) * k / n, 0, az + (bz - az) * k / n));
    for (const y of [0.05, 0.1, 0.15]) p.add('wood_dark', box(L, 0.01, 0.008, 0, y, 0).rotateY(a).translate((ax + bx) / 2, 0, (az + bz) / 2));
  }
  p.layer = 'openings';
  p.add('wood_dark', box(0.26, 0.12, 0.008, 0, 0.03, 0).rotateY(-1.0).translate(0.12, 0, hd));   // the gate swung open
  // interior: a ball, a toy truck and a bucket and spade in the sand, a doll left on the bench
  p.layer = 'interior';
  p.add('paint_red', new THREE.SphereGeometry(0.02, 8, 6).translate(0.12, 0.02, 0.1));
  p.add('paint_yellow', box(0.05, 0.02, 0.03, 0, 0.03, 0).rotateY(0.5).translate(sbx + 0.07, 0, sbz - 0.05));
  p.add('blue_tank', cylY(0.016, 0.03, sbx - 0.08, 0.03, sbz + 0.07, 8));
  p.add('paint_green', box(0.03, 0.01, 0.07, 0, 0.032, 0).rotateY(0.9).translate(sbx, 0, sbz + 0.1));
  p.collide({ x0: -hw, z0: -hd, x1: hw, z1: -hd + 0.01 }, { x0: -hw, z0: -hd, x1: -hw + 0.01, z1: hd }, { x0: hw - 0.01, z0: -hd, x1: hw, z1: hd }, { x0: -hw, z0: hd - 0.01, x1: -0.14, z1: hd }, { x0: 0.14, z0: hd - 0.01, x1: hw, z1: hd }, { x0: tx - tw / 2, z0: tz - tw / 2, x1: tx + tw / 2, z1: tz + tw / 2 });
  const g = p.finish();
  g.userData.chimneyTop = null;
  g.userData.keep = ['frame', 'roof', 'walls'];
  return g;
}

// ────────────────────────────────────────────────────
// Porch: a roofed deck against the front of a house (its back edge, local -z, is the house wall)
// ────────────────────────────────────────────────────

function porch(def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const hw = def.cellsX * CELL / 2, hd = def.cellsZ * CELL / 2, fy = def.floorY;
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * hw, -0.02, sz * hd));
  // foundation: six fieldstone piers
  p.layer = 'foundation';
  for (const x of [-hw + 0.06, 0, hw - 0.06]) for (const z of [-hd + 0.06, hd - 0.06]) p.add('fieldstone', cylY(0.026, fy - 0.01, x, 0, z, 7));
  // deck: the joist frame and the boards
  p.layer = 'deck';
  p.add('wood_mid', box(2 * hw, 0.03, 2 * hd, 0, fy - 0.04, 0));
  p.add('deck', box(2 * hw + 0.01, 0.012, 2 * hd + 0.01, 0, fy - 0.012, 0));
  for (let k = 0; k < 3; k++) p.add('deck', box(0.34, 0.012, 0.1, 0, fy - 0.012 - (k + 1) * 0.0165, hd + 0.05 + k * 0.1));   // the three steps down the front
  // frame: four posts and the beam on the front, a ledger on the house wall
  p.layer = 'frame';
  const ph = 0.4;
  for (const x of [-hw + 0.02, hw - 0.02]) { p.add('trim', box(0.022, ph, 0.022, x, fy, hd - 0.03)); p.add('trim', box(0.022, ph, 0.022, x, fy, -hd + 0.03)); }
  p.add('trim', box(2 * hw, 0.03, 0.026, 0, fy + ph, hd - 0.03));
  p.add('wood_mid', box(2 * hw, 0.03, 0.02, 0, fy + ph, -hd + 0.02));
  // roof: a metal shed roof sloping down to the front, with rafters under it
  p.layer = 'roof';
  const rise = 0.06, roofL = 2 * hd + 0.08, tilt = Math.atan2(rise, 2 * hd);
  for (let k = 0; k < 6; k++) p.add('wood_mid', box(0.014, 0.022, roofL, -hw + 0.03 + k * (2 * hw - 0.06) / 5, 0, 0).rotateX(tilt).translate(0, fy + ph + 0.03 + rise / 2, 0.01));
  p.add('metal_roof', box(2 * hw + 0.1, 0.01, roofL, 0, 0, 0).rotateX(tilt).translate(0, fy + ph + 0.058 + rise / 2, 0.01));
  // walls: the rail along the front (open at the steps) and both ends
  p.layer = 'walls';
  const rh = 0.14, step = 0.2;
  const run = (x0: number, z0: number, x1: number, z1: number) => {
    const L = Math.hypot(x1 - x0, z1 - z0), a = -Math.atan2(z1 - z0, x1 - x0), n = Math.max(2, Math.round(L / 0.06));
    for (const y of [rh, 0.04]) p.add('trim', box(L, 0.012, 0.014, 0, fy + y, 0).rotateY(a).translate((x0 + x1) / 2, 0, (z0 + z1) / 2));
    for (let k = 0; k <= n; k++) p.add('trim', box(0.008, rh - 0.03, 0.008, x0 + (x1 - x0) * k / n, fy + 0.016, z0 + (z1 - z0) * k / n));
  };
  run(-hw + 0.03, hd - 0.03, -step, hd - 0.03);
  run(step, hd - 0.03, hw - 0.03, hd - 0.03);
  run(-hw + 0.03, -hd + 0.04, -hw + 0.03, hd - 0.03);
  run(hw - 0.03, -hd + 0.04, hw - 0.03, hd - 0.03);
  // interior: the bench along the house wall and the rocking chair, the mat at the door
  p.layer = 'interior';
  p.add('wood_mid', box(0.5, 0.012, 0.07, -hw + 0.4, fy + 0.06, -hd + 0.07));
  p.add('wood_mid', box(0.5, 0.075, 0.01, -hw + 0.4, fy + 0.06, -hd + 0.03));
  for (const x of [-hw + 0.17, -hw + 0.63]) p.add('wood_mid', box(0.012, 0.06, 0.06, x, fy, -hd + 0.07));
  p.add('quilt_red', box(0.3, 0.012, 0.07, -hw + 0.4, fy + 0.072, -hd + 0.07));   // a cushion
  const cx = hw - 0.3, cz = -0.02;
  p.add('wood_dark', box(0.07, 0.008, 0.07, cx, fy + 0.04, cz));
  p.add('wood_dark', box(0.07, 0.09, 0.008, 0, 0.04, 0).rotateX(-0.18).translate(cx, fy, cz - 0.034));
  for (const s of [-1, 1]) {
    p.add('wood_dark', box(0.008, 0.045, 0.008, cx + s * 0.03, fy + 0.0, cz + 0.03));
    p.add('wood_dark', box(0.008, 0.045, 0.008, cx + s * 0.03, fy + 0.0, cz - 0.03));
    p.add('wood_dark', box(0.008, 0.008, 0.11, cx + s * 0.034, fy, cz));
  }
  p.layer = 'decor';
  p.add('rug', box(0.18, 0.004, 0.1, 0, fy, -hd + 0.09));
  p.add('wood_dark', cylY(0.02, 0.03, -0.02, fy, hd - 0.06, 8));
  for (let k = 0; k < 4; k++) p.add('flowers', new THREE.SphereGeometry(0.01, 5, 4).translate(-0.02 + (hash(k, 7) - 0.5) * 0.03, fy + 0.04 + hash(k, 8) * 0.015, hd - 0.06 + (hash(k, 9) - 0.5) * 0.02));
  p.collide({ x0: -hw, z0: -hd, x1: hw, z1: -hd + 0.01 }, { x0: -hw + 0.15, z0: -hd, x1: -hw + 0.65, z1: -hd + 0.1 }, { x0: hw - 0.35, z0: -0.06, x1: hw - 0.25, z1: 0.04 }, { x0: -hw, z0: hd - 0.05, x1: -hw + 0.05, z1: hd }, { x0: hw - 0.05, z0: hd - 0.05, x1: hw, z1: hd });
  const g = p.finish();
  g.userData.chimneyTop = null;
  g.userData.keep = ['frame', 'roof', 'walls'];
  return g;
}

export const COMFORT_BUILDERS: Record<string, (def: KitPieceDef, seed?: number) => THREE.Group> = { fire_pit: firePit, play_area: playArea, porch };
