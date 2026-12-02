/**
 * Work buildings added by the GDS coverage pass: the Sawmill (GDS section 2.5, "the sawmill"; sim/tradeChains.ts saw recipe uses it).
 * An open-sided pole shed on a slab like the forge: a log carriage on rails with a band-saw head, a log on the carriage, a sticker stack of
 * boards, a log deck, a sawdust pile and a small engine. Merged per layer and material; a handful of draw calls like its peers.
 * SCALE v2: 1 unit = 20 ft (6 m), a person is 0.28 tall, a log is 0.04 across.
 */
import * as THREE from 'three';
import type { KitPieceDef } from './kit';
import { box, Parts } from './shell';

const cylX = (r: number, len: number, x: number, y: number, z: number, seg = 8) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2).translate(x, y, z);

function sawmill(_def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const W = 0.96, D = 0.5, H = 0.46;
  p.layer = 'stakes';
  for (const [x, z] of [[-W / 2, -D / 2], [W / 2, -D / 2], [-W / 2, D / 2], [W / 2, D / 2]]) p.add('trim', box(0.012, 0.09, 0.012, x, -0.02, z));
  // foundation: a gravel-and-concrete slab under the rails and the head
  p.add('concrete', box(W, 0.02, D, 0, 0, 0), 'foundation');
  p.add('fieldstone', box(0.3, 0.04, 0.2, 0.08, 0.02, -0.02), 'foundation');
  // frame: six pole posts and the roof beams
  p.layer = 'frame';
  const posts: Array<[number, number]> = [[-W / 2 + 0.02, -D / 2 + 0.02], [0, -D / 2 + 0.02], [W / 2 - 0.02, -D / 2 + 0.02], [-W / 2 + 0.02, D / 2 - 0.02], [0, D / 2 - 0.02], [W / 2 - 0.02, D / 2 - 0.02]];
  for (const [x, z] of posts) p.add('wood_mid', box(0.02, H, 0.02, x, 0.02, z), 'frame');
  for (const z of [-D / 2 + 0.02, D / 2 - 0.02]) p.add('wood_dark', box(W, 0.02, 0.016, 0, H + 0.01, z), 'frame');
  for (const x of [-W / 2 + 0.02, 0, W / 2 - 0.02]) p.add('wood_dark', box(0.016, 0.018, D, x, H + 0.03, 0), 'frame');
  // roof: one long shed roof of corrugated metal, higher at the back
  p.add('metal_roof', box(W + 0.1, 0.012, D + 0.12, 0, H + 0.05, 0).rotateX(-0.09), 'roof');
  // the back wall is open-slatted so the sawdust blows out: a few boards at the back
  for (let i = 0; i < 4; i++) p.add('board_batten', box(W - 0.04, 0.05, 0.01, 0, 0.1 + i * 0.09, -D / 2 + 0.005), 'walls');
  // the carriage: two steel rails along x on sleepers, a carriage bed with log dogs
  const rz = 0.04;
  for (const sx of [-0.4, -0.2, 0, 0.2, 0.4]) p.add('wood_dark', box(0.02, 0.012, 0.14, sx, 0.02, rz), 'interior');
  for (const dz of [-0.05, 0.05]) p.add('steel', box(W - 0.06, 0.008, 0.008, 0, 0.032, rz + dz), 'interior');
  p.add('wood_mid', box(0.5, 0.016, 0.13, -0.12, 0.04, rz), 'interior');
  for (const dx of [-0.32, -0.12, 0.08]) p.add('iron', box(0.01, 0.045, 0.014, dx, 0.056, rz - 0.055), 'interior');
  // the log on the carriage: a 0.05-thick log, 0.46 long, with bark and a pale cut end
  p.add('log_wall', cylX(0.026, 0.46, -0.12, 0.093, rz + 0.006, 10), 'interior');
  p.add('log_end', new THREE.CylinderGeometry(0.0255, 0.0255, 0.004, 10).rotateZ(Math.PI / 2).translate(0.112, 0.093, rz + 0.006), 'interior');
  // the saw head: a column on the far side of the rails, a housing with two band wheels and the blade between, a guide arm
  const hx = 0.2;
  p.add('iron', box(0.03, 0.34, 0.03, hx, 0.02, rz - 0.11), 'interior');
  p.add('paint_green', box(0.2, 0.1, 0.03, hx, 0.3, rz - 0.11), 'interior');
  p.add('steel', new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14).rotateX(Math.PI / 2).translate(hx - 0.065, 0.3, rz - 0.087), 'interior');
  p.add('steel', new THREE.CylinderGeometry(0.04, 0.04, 0.012, 14).rotateX(Math.PI / 2).translate(hx + 0.065, 0.3, rz - 0.087), 'interior');
  p.add('steel', box(0.01, 0.008, 0.2, hx, 0.13, rz - 0.01).rotateY(0), 'interior');
  p.add('steel', box(0.002, 0.17, 0.008, hx - 0.065, 0.215, rz - 0.087), 'interior');
  p.add('iron', box(0.002, 0.17, 0.008, hx + 0.065, 0.215, rz - 0.087), 'interior');
  // the engine on a skid behind the head: a small diesel with a belt guard
  p.add('wood_dark', box(0.14, 0.012, 0.09, -0.34, 0.02, -D / 2 + 0.09), 'interior');
  p.add('paint_red', box(0.1, 0.07, 0.07, -0.34, 0.032, -D / 2 + 0.09), 'interior');
  p.add('steel', cylX(0.012, 0.05, -0.34, 0.1, -D / 2 + 0.09), 'interior');
  // on the open side: a log deck of stacked logs at the left, a sticker stack of boards at the right, a sawdust pile under the head
  const stack = (x0: number, z0: number, rows: number, per: number) => {
    for (let r = 0; r < rows; r++) for (let i = 0; i < per - (r % 2); i++) p.add('log_wall', cylX(0.017, 0.2, x0, 0.018 + r * 0.03, z0 + (i - per / 2) * 0.036 + (r % 2) * 0.018, 8), 'decor');
  };
  stack(-W / 2 - 0.14, 0.02, 3, 4);
  for (let r = 0; r < 6; r++) {
    p.add('timber_lap', box(0.22, 0.012, 0.14, W / 2 + 0.15, 0.012 + r * 0.022, 0.0), 'decor');
    if (r < 5) for (const dx of [-0.08, 0.0, 0.08]) p.add('wood_dark', box(0.012, 0.01, 0.15, W / 2 + 0.15 + dx, 0.024 + r * 0.022, 0.0), 'decor');
  }
  p.add('straw', new THREE.ConeGeometry(0.07, 0.04, 9).translate(hx + 0.02, 0.02, rz + 0.1), 'decor');
  // colliders: the head column, the engine, the log deck and the board stack
  p.collide({ x0: hx - 0.05, z0: rz - 0.135, x1: hx + 0.05, z1: rz - 0.085 });
  p.collide({ x0: -0.4, z0: -D / 2 + 0.05, x1: -0.28, z1: -D / 2 + 0.13 });
  p.collide({ x0: -W / 2 - 0.25, z0: -0.1, x1: -W / 2 - 0.03, z1: 0.14 });
  p.collide({ x0: W / 2 + 0.04, z0: -0.07, x1: W / 2 + 0.26, z1: 0.07 });
  for (const [x, z] of posts) p.collide({ x0: x - 0.01, z0: z - 0.01, x1: x + 0.01, z1: z + 0.01 });
  const g = p.finish();
  g.userData.chimneyTop = new THREE.Vector3(-0.34, 0.2, -D / 2 + 0.09);
  g.userData.keep = ['frame', 'rafters'];
  return g;
}

export const WORK_BUILDERS: Record<string, (def: KitPieceDef, seed?: number) => THREE.Group> = { sawmill };
