/**
 * Water and power buildings (docs/DECISIONS.md): hand-dug well, drilled
 * well + pump house, rain cistern, water tower (with a lookout deck), solar
 * array, battery shed, generator shed, septic system. Built in the same
 * layers as everything else; the sheds are furnished with working kit
 * (pressure tank, battery racks, inverter, generator, fuel drums). Sizes in
 * meters × M (scale.test.ts).
 */
import * as THREE from 'three';
import { CELL, type KitPieceDef } from './kit';
import { Furniture, M, pipe, tube, type Add } from './interior';
import { box, buildGabled, Parts, type BuildOpts, type FurnishCtx } from './shell';
import { rackSide, sunFrame } from './sunSide';
import { Clutter } from './clutter';

const cyl = (r: number, h: number, x: number, y: number, z: number, seg = 14) => new THREE.CylinderGeometry(r, r, h, seg).translate(x, y + h / 2, z);

/** Equipment pieces (front faces +z, floor y = 0). */
export const Equipment = {
  pressureTank(add: Add): void {
    add('blue_tank', cyl(0.25 * M, 0.9 * M, 0, 0.05 * M, 0));
    add('blue_tank', new THREE.SphereGeometry(0.25 * M, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.95 * M, 0));
    add('steel', box(0.4 * M, 0.06 * M, 0.06 * M, 0.3 * M, 0.4 * M, 0));
    add('steel', cyl(0.06 * M, 0.08 * M, 0.5 * M, 0.37 * M, 0, 8));                              // gauge
    add('iron', box(0.25 * M, 0.3 * M, 0.12 * M, 0.55 * M, 1.1 * M, -0.1 * M));                  // pressure switch box
  },
  wellCap(add: Add): void { add('steel', cyl(0.09 * M, 0.5 * M, 0, 0, 0, 10)); add('steel', cyl(0.12 * M, 0.06 * M, 0, 0.5 * M, 0, 10)); },
  batteryRack(add: Add, n = 4, wm = 1.0): void {
    add('steel', box(wm * M, 0.06 * M, 0.5 * M, 0, 0, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('steel', box(0.05 * M, 1.6 * M, 0.05 * M, sx * (wm / 2 - 0.025) * M, 0, sz * 0.22 * M));
    for (let k = 0; k < n; k++) {
      const y = (0.08 + k * 0.38) * M;
      add('steel', box(wm * M, 0.03 * M, 0.5 * M, 0, y, 0));                                       // shelf
      add('iron', box((wm - 0.12) * M, 0.28 * M, 0.42 * M, 0, y + 0.03 * M, 0.02 * M));           // battery module
      add('paint_green', box(0.1 * M, 0.04 * M, 0.01 * M, (wm / 2 - 0.16) * M, y + 0.22 * M, 0.235 * M));   // charge LED
      add('steel', box(0.5 * M, 0.02 * M, 0.02 * M, -0.1 * M, y + 0.26 * M, 0.235 * M));          // bus bar
    }
  },
  /** Wall extinguisher on a bracket (y = mounting height of its foot). */
  extinguisher(add: Add): void {
    add('paint_red', cyl(0.08 * M, 0.5 * M, 0, 0, 0.09 * M, 10));
    add('iron', cyl(0.03 * M, 0.08 * M, 0, 0.5 * M, 0.09 * M, 6));
    add('iron', box(0.14 * M, 0.03 * M, 0.04 * M, 0.04 * M, 0.58 * M, 0.09 * M));
    add('steel', box(0.12 * M, 0.06 * M, 0.02 * M, 0, 0.3 * M, 0.01 * M));
  },
  /** A yellow warning placard on a wall (art: plain sign). */
  sign(add: Add, w = 0.35, h = 0.25): void {
    add('paint_yellow', box(w * M, h * M, 0.01 * M, 0, 0, 0.005 * M));
    add('iron', box(w * 0.8 * M, h * 0.18 * M, 0.004 * M, 0, h * 0.62 * M, 0.011 * M));
    add('iron', box(w * 0.6 * M, h * 0.1 * M, 0.004 * M, 0, h * 0.3 * M, 0.011 * M));
  },
  /** Louvred wall vent (hydrogen / heat out). */
  vent(add: Add): void {
    add('steel', box(0.4 * M, 0.3 * M, 0.03 * M, 0, 0, 0.015 * M));
    for (let k = 0; k < 5; k++) add('iron', box(0.36 * M, 0.025 * M, 0.02 * M, 0, (0.03 + k * 0.055) * M, 0.035 * M));
  },
  /** Small parts shelf: a toolbox, fuse boxes, a coil of cable, a multimeter. */
  partsShelf(add: Add): void {
    add('wood_mid', box(0.9 * M, 0.03 * M, 0.3 * M, 0, 1.0 * M, 0));
    add('wood_mid', box(0.9 * M, 0.03 * M, 0.3 * M, 0, 1.45 * M, 0));
    for (const sx of [-1, 1]) add('iron', box(0.03 * M, 0.2 * M, 0.25 * M, sx * 0.38 * M, 0.8 * M, -0.02 * M));
    add('paint_red', box(0.4 * M, 0.18 * M, 0.2 * M, -0.2 * M, 1.03 * M, 0));                      // toolbox
    add('iron', box(0.3 * M, 0.02 * M, 0.04 * M, -0.2 * M, 1.21 * M, 0));
    add('paint_yellow', box(0.08 * M, 0.14 * M, 0.04 * M, 0.15 * M, 1.03 * M, 0.06 * M));          // multimeter
    add('iron', new THREE.TorusGeometry(0.09 * M, 0.03 * M, 6, 12).rotateX(Math.PI / 2).translate(0.28 * M, 1.05 * M, 0));   // cable coil
    for (let k = 0; k < 3; k++) add('paint_green', box(0.12 * M, 0.1 * M, 0.08 * M, (-0.3 + k * 0.15) * M, 1.48 * M, 0));       // fuse boxes
    add('iron', box(0.22 * M, 0.12 * M, 0.15 * M, 0.25 * M, 1.48 * M, 0));
  },
  /** Inverter, charge controller and disconnect on a plywood backboard (its back at z = 0, on the wall). */
  inverterWall(wallAdd: Add): void {
    const add: Add = (m, g) => wallAdd(m, g.translate(0, 0, 0.12 * M));
    add('wood_mid', box(1.75 * M, 1.0 * M, 0.02 * M, 0.05 * M, 0.75 * M, -0.11 * M));
    add('iron', box(0.55 * M, 0.75 * M, 0.2 * M, 0, 1.0 * M, 0));
    add('lamp', box(0.15 * M, 0.08 * M, 0.01 * M, 0, 1.55 * M, 0.1 * M));
    add('steel', box(0.4 * M, 0.5 * M, 0.15 * M, 0.7 * M, 1.1 * M, 0));                          // charge controller
    add('paint_red', box(0.3 * M, 0.4 * M, 0.12 * M, -0.6 * M, 1.2 * M, 0));                      // disconnect
    for (const x of [-0.6, 0, 0.7]) add('steel', cyl(0.025 * M, 1.0 * M, x * M, 0, 0, 6));      // conduit down to the floor
  },
  fuelDrums(add: Add): void {
    for (let i = 0; i < 2; i++) add(i ? 'paint_green' : 'paint_red', cyl(0.29 * M, 0.88 * M, (i - 0.5) * 0.62 * M, 0, 0));
    for (let i = 0; i < 3; i++) add('paint_red', box(0.18 * M, 0.45 * M, 0.34 * M, 0.95 * M + i * 0.0, 0, (i - 1) * 0.36 * M));
  },
};

// ─────────────────────────────────────────────────────────────────────────

function wellHand(_def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  p.layer = 'stakes';
  for (const [x, z] of [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]]) p.add('trim', box(0.012, 0.09, 0.012, x, -0.02, z));
  // shaft collar of fieldstone, the dark shaft, the cover
  p.add('cutcap', new THREE.CircleGeometry(0.1, 16).rotateX(-Math.PI / 2).translate(0, 0.004, 0), 'foundation');
  p.add('fieldstone', new THREE.CylinderGeometry(0.15, 0.16, 0.12, 16, 1, true).translate(0, 0.06, 0), 'frame');
  p.add('fieldstone', new THREE.RingGeometry(0.1, 0.155, 16).rotateX(-Math.PI / 2).translate(0, 0.12, 0), 'frame');
  // little roof on two posts
  for (const sx of [-1, 1]) p.add('wood_dark', box(0.025, 0.42, 0.025, sx * 0.17, 0, 0), 'rafters');
  p.add('wood_dark', box(0.37, 0.025, 0.025, 0, 0.42, 0), 'rafters');
  for (const sx of [-1, 1]) p.add('metal_roof', box(0.2, 0.012, 0.36, 0, 0, 0).rotateZ(sx * -0.6).translate(sx * 0.08, 0.5, 0), 'roof');
  // hand pump and a bucket
  p.add('iron', box(0.04, 0.22, 0.04, 0.05, 0.12, 0), 'openings');
  p.add('iron', new THREE.CylinderGeometry(0.008, 0.008, 0.14, 6).rotateZ(1.2).translate(0.1, 0.32, 0), 'openings');
  p.add('iron', box(0.06, 0.012, 0.012, 0.0, 0.26, 0), 'openings');
  const put = (x: number, z: number, fn: (a: Add) => void) => fn((m, g) => p.add(m, g.translate(x, 0.004, z), 'interior'));
  put(0.0, 0.2, a => Clutter.bucket(a));
  p.collide({ x0: -0.17, z0: -0.17, x1: 0.17, z1: 0.17 });
  const g = p.finish();
  g.userData.keep = ['frame', 'rafters'];
  g.userData.chimneyTop = null;
  return g;
}

function shed(spec: { W: number; D: number; outer: Parameters<typeof buildGabled>[0]['outer']; front: Parameters<typeof buildGabled>[0]['front']; over?: Partial<Parameters<typeof buildGabled>[0]> }, furnish: (c: FurnishCtx) => void, seed: number, extras?: (p: Parts) => void): THREE.Group {
  return buildGabled({
    W: spec.W, D: spec.D, floor: 0.03, wallH: 0.4, wallT: 0.02, rise: 0.12, eave: 0.04, gableOver: 0.03, porch: 0,
    foundation: 'concrete', floorMat: 'concrete', outer: spec.outer, inner: null, roof: 'metal_roof', trim: 'trim',
    front: spec.front, left: [{ kind: 'window', at: 0, w: 0.1, h: 0.1, sill: 0.22 }], corners: 'boards', ...spec.over,
  }, furnish, new Parts(seed), extras).group;
}

function wellDrilled(_def: KitPieceDef, seed = 1): THREE.Group {
  return shed({ W: 0.32, D: 0.38, outer: 'board_batten', front: [{ kind: 'door', at: 0.04, w: 0.14, h: 0.33 }] }, c => {
    c.I({ x: -0.06, z: c.back + 0.06 }, a => Equipment.pressureTank(a));
    c.I({ x: 0.08, z: -0.05 }, a => Equipment.wellCap(a));
    c.C({ x: 0.1, z: c.back + 0.004, y: c.y0 + 1.3 * M }, a => Clutter.calendar(a), 0.6);
    c.C({ x: c.right - 0.03, z: 0.1 }, a => Clutter.bucket(a), 0.7);
  }, seed);
}

/**
 * 1.8 × 2.4 m filtration shed: the well line comes up through the slab to the pressure tank's tee, then up
 * the back wall through a shutoff into the filter train — sediment (blue), carbon (white), the UV chamber —
 * and out through the side wall to the house. A small breaker panel feeds the UV controller, the pressure
 * switch and a GFCI outlet in conduit. Floor: the slab with a drain and a mat in front of the filters.
 */
function filtrationShed(_def: KitPieceDef, seed = 1): THREE.Group {
  return shed({ W: 1.8 * M, D: 2.4 * M, outer: 'board_batten', front: [{ kind: 'door', at: 0.03, w: 0.14, h: 0.33 }] }, c => {
    const P = (x: number, y: number, z: number) => [x * M, y * M, z * M] as const;
    const r = 0.025, zp = -0.98, hy = 1.35;
    const run = (a: Add, m: 'copper' | 'steel', ...pts: Array<readonly [number, number, number]>) => {
      for (let i = 0; i + 1 < pts.length; i++) a(m, pipe(P(...pts[i]), P(...pts[i + 1]), (m === 'copper' ? r : 0.012) * M, 8));
      for (const q of pts.slice(1, -1)) a(m, new THREE.SphereGeometry((m === 'copper' ? r * 1.35 : 0.018) * M, 8, 5).translate(...P(...q)));
    };
    const valve = (a: Add, x: number, y: number, z: number, along: 'x' | 'y') => {
      a('steel', along === 'y' ? cyl(0.04 * M, 0.08 * M, x * M, (y - 0.04) * M, z * M, 8) : cyl(0.04 * M, 0.08 * M, 0, -0.04 * M, 0, 8).rotateZ(Math.PI / 2).translate(x * M, y * M, z * M));
      a('paint_red', box(0.14 * M, 0.02 * M, 0.03 * M, (x + 0.06) * M, (y + 0.05) * M, (z + 0.05) * M));
    };
    c.I({ x: -0.45 * M, z: -0.72 * M }, a => Equipment.pressureTank(a));
    c.I({ x: 0, z: 0 }, a => {
      // well line up through the slab (check valve) to the tank tee; from the tee back to the wall and up through the shutoff
      run(a, 'copper', [0.08, 0.0, -0.72], [0.08, 0.43, -0.72], [0.05, 0.43, -0.72]);
      a('steel', cyl(0.045 * M, 0.1 * M, 0.08 * M, 0.18 * M, -0.72 * M, 8));
      a('steel', cyl(0.07 * M, 0.02 * M, 0.08 * M, 0, -0.72 * M, 10));                                         // floor sleeve
      run(a, 'copper', [0.08, 0.43, -0.72], [0.08, 0.43, zp], [0.08, hy, zp], [0.12, hy, zp]);
      valve(a, 0.08, 0.95, zp, 'y');
      // the train on a plywood backboard: two big-blue housings hung from the header, then the UV chamber
      a('wood_mid', box(0.95 * M, 1.25 * M, 0.02 * M, 0.38 * M, 0.5 * M, -1.07 * M));
      for (const [x, m] of [[0.22, 'blue_tank'], [0.44, 'enamel']] as const) {
        a(m, cyl(0.09 * M, 0.55 * M, x * M, 0.76 * M, zp * M, 14));
        a('steel', cyl(0.1 * M, 0.1 * M, x * M, 1.3 * M, zp * M, 14));
        a('steel', box(0.26 * M, 0.04 * M, 0.06 * M, x * M, 1.42 * M, (zp - 0.06) * M));        // mounting bracket
      }
      run(a, 'copper', [0.12, hy, zp], [0.56, hy, zp], [0.56, 0.65, zp], [0.6, 0.65, zp]);
      a('steel', cyl(0.065 * M, 0.95 * M, 0.66 * M, 0.55 * M, zp * M, 14));
      for (const y of [0.55, 1.5]) a('steel', cyl(0.075 * M, 0.05 * M, 0.66 * M, (y - 0.025) * M, zp * M, 14));
      for (const y of [0.75, 1.3]) a('steel', box(0.18 * M, 0.04 * M, 0.08 * M, 0.66 * M, y * M, (zp - 0.06) * M));
      // out the top of the UV, a second shutoff, through the side wall toward the house
      run(a, 'copper', [0.66, 1.5, zp], [0.66, 1.7, zp], [0.95, 1.7, zp], [0.95, 0.0, zp]);
      valve(a, 0.75, 1.7, zp, 'x');
      // UV controller (lit), its cable to the lamp end, the sediment drain bucket under the train
      a('enamel', box(0.22 * M, 0.3 * M, 0.08 * M, 0.42 * M, 1.62 * M, -1.03 * M));
      a('lamp', box(0.06 * M, 0.04 * M, 0.01 * M, 0.42 * M, 1.82 * M, -0.988 * M));
      a('rubber', tube([P(0.5, 1.68, -1.0), P(0.6, 1.62, -0.96), P(0.66, 1.56, zp + 0.02)], 0.012 * M, 5));
      // the breaker panel on the right wall, conduit down to the GFCI outlet
      const wx = 0.75;
      a('steel', box(0.08 * M, 0.45 * M, 0.32 * M, wx * M, 1.2 * M, -0.35 * M));
      a('iron', box(0.005 * M, 0.38 * M, 0.26 * M, (wx - 0.042) * M, 1.235 * M, -0.35 * M));
      a('enamel', box(0.004 * M, 0.06 * M, 0.12 * M, (wx - 0.046) * M, 1.5 * M, -0.35 * M));                // circuit label
      run(a, 'steel', [wx + 0.01, 1.2, -0.35], [wx + 0.01, 0.5, -0.35]);
      a('enamel', box(0.06 * M, 0.12 * M, 0.08 * M, wx * M, 0.38 * M, -0.35 * M));
      for (const dy of [0.03, 0.08]) a('iron', box(0.004 * M, 0.02 * M, 0.03 * M, (wx - 0.032) * M, (0.38 + dy) * M, -0.35 * M));
      // floor: a drain in the slab, a rubber mat to stand on in front of the train
      a('iron', cyl(0.09 * M, 0.004 * M, 0.2 * M, 0, -0.35 * M, 12));
      for (let k = -2; k <= 2; k++) a('rubber', box(0.14 * M, 0.005 * M, 0.012 * M, 0.2 * M, 0.001 * M, (-0.35 + k * 0.03) * M));
      a('rubber', box(0.8 * M, 0.012 * M, 0.5 * M, 0.3 * M, 0, -0.5 * M));
      // spare cartridges and the housing wrench on a shelf by the window
      a('wood_mid', box(0.25 * M, 0.025 * M, 0.6 * M, -0.66 * M, 1.0 * M, 0.5 * M));
      for (const z of [0.32, 0.46]) a('enamel', cyl(0.06 * M, 0.25 * M, -0.66 * M, 1.025 * M, z * M, 10));
      a('blue_tank', new THREE.TorusGeometry(0.1 * M, 0.025 * M, 4, 12).rotateX(Math.PI / 2).translate(-0.66 * M, 1.05 * M, 0.66 * M));
    }, false);
    // high runs in conduit (above the cut: they go with the walls in cutaway)
    const hi = (m: 'steel', ...pts: Array<readonly [number, number, number]>) => {
      for (let i = 0; i + 1 < pts.length; i++) c.parts.add(m, pipe(P(pts[i][0], pts[i][1] + c.y0 / M, pts[i][2]), P(pts[i + 1][0], pts[i + 1][1] + c.y0 / M, pts[i + 1][2]), 0.012 * M, 6), 'decor');
    };
    hi('steel', [0.1, 1.4, -0.82], [0.1, 2.1, -0.82], [0.76, 2.1, -0.82], [0.76, 2.1, -0.35], [0.76, 1.65, -0.35]);
    hi('steel', [0.42, 1.77, -1.03], [0.42, 2.1, -1.03], [0.42, 2.1, -0.82]);
    c.parts.collide({ x0: 0.1 * M, z0: -1.08 * M, x1: 0.76 * M, z1: -0.88 * M });
    c.C({ x: c.right - 0.03, z: 0.1 }, a => Clutter.bucket(a), 0.7);
    c.C({ x: c.left + 0.002, z: 0.12, y: c.y0 + 1.4 * M, rot: Math.PI / 2 }, a => Equipment.sign(a), 0.8);
  }, seed, filtrationOutside);
}

/**
 * What tells the water shed from the battery shed at a glance (outside, real size): two blue pressure
 * tanks on a manifold at the right wall, a media hopper on legs by the left wall, a turbine vent on the
 * ridge and a white vent stack up the back. Drawn in the 'openings' layer so cutaway keeps them.
 */
function filtrationOutside(p: Parts): void {
  const hw = 0.15, hd = 0.2, L = 'openings' as const;
  // two blue tanks on a concrete skid, a steel manifold into the wall with a red valve wheel
  p.add('steel', box(0.12, 0.02, 0.26, hw + 0.075, -0.005, -0.02), L);
  for (const z of [-0.1, 0.06]) {
    p.add('blue_tank', cyl(0.04, 0.25, hw + 0.075, 0.015, z, 14), L);
    p.add('blue_tank', new THREE.SphereGeometry(0.04, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(hw + 0.075, 0.265, z), L);
    p.add('steel', cyl(0.043, 0.012, hw + 0.075, 0.015, z, 14), L);
    p.add('steel', cyl(0.012, 0.03, hw + 0.075, 0.295, z, 8), L);                                       // the head valve
    p.add('steel', pipe([hw + 0.04, 0.07, z], [hw + 0.015, 0.07, z], 0.006, 6), L);
  }
  p.add('steel', pipe([hw + 0.02, 0.07, -0.1], [hw + 0.02, 0.07, 0.06], 0.006, 6), L);
  p.add('steel', new THREE.TorusGeometry(0.018, 0.004, 4, 10).rotateY(Math.PI / 2).translate(hw + 0.03, 0.12, -0.02), L);
  // the media hopper: a steel cone on four legs by the left wall (back corner), a chute down to a bucket
  const hx = -hw - 0.055, hz = -0.13;
  p.add('steel', new THREE.ConeGeometry(0.055, 0.09, 12, 1, true).rotateX(Math.PI).translate(hx, 0.17, hz), L);
  p.add('steel', cyl(0.055, 0.02, hx, 0.215, hz, 12), L);
  for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) p.add('steel', box(0.008, 0.16, 0.008, hx + dx * 0.04, 0, hz + dz * 0.04), L);
  p.add('steel', cyl(0.01, 0.03, hx, 0.095, hz, 6), L);
  p.add('steel', cyl(0.025, 0.05, hx, 0, hz, 10), L);
  // a turbine vent on the ridge and a white vent stack with a cap up the back wall
  const ridge = 0.03 + 0.4 + 0.12;
  p.add('steel', cyl(0.012, 0.03, 0, ridge - 0.005, -0.08, 8), L);
  p.add('steel', new THREE.SphereGeometry(0.026, 10, 7).translate(0, ridge + 0.04, -0.08), L);
  p.add('steel', new THREE.TorusGeometry(0.026, 0.003, 4, 12).rotateX(Math.PI / 2).translate(0, ridge + 0.04, -0.08), L);
  p.add('steel', cyl(0.009, 0.5, 0.09, 0, -hd - 0.015, 8), L);
  p.add('steel', cyl(0.014, 0.012, 0.09, 0.5, -hd - 0.015, 8), L);
}

function batteryShed(_def: KitPieceDef, seed = 1): THREE.Group {
  return shed({ W: 0.46, D: 0.42, outer: 'metal_siding', over: { rise: 0.03, eave: 0.03, gableOver: 0.02, corners: 'none', trim: 'iron' }, front: [{ kind: 'door', at: 0.08, w: 0.14, h: 0.33 }] }, c => {
    c.I({ x: -0.085, z: c.back + 0.05 }, a => Equipment.batteryRack(a, 4, 1.0));
    c.I({ x: 0.085, z: c.back + 0.05 }, a => Equipment.batteryRack(a, 3, 1.0));
    c.I({ x: c.left + 0.002, z: 0.0, rot: Math.PI / 2 }, a => Equipment.inverterWall(a), false);
    c.I({ x: c.right - 0.03, z: 0.02, rot: -Math.PI / 2 }, a => Equipment.partsShelf(a), false);
    c.I({ x: 0.04, z: 0.0 }, a => Furniture.stool(a));
    c.C({ x: c.right - 0.002, z: 0.13, y: c.y0 + 0.5 * M, rot: -Math.PI / 2 }, a => Equipment.extinguisher(a), 1);
    c.C({ x: c.left + 0.002, z: -0.13, y: c.y0 + 1.75 * M, rot: Math.PI / 2 }, a => Equipment.sign(a), 1);
    c.C({ x: 0.0, z: c.back + 0.002, y: c.y0 + 1.9 * M }, a => Equipment.vent(a), 1);
    c.C({ x: c.right - 0.002, z: -0.1, y: c.y0 + 1.2 * M, rot: -Math.PI / 2 }, a => Clutter.calendar(a), 0.6);
    c.C({ x: -0.1, z: 0.12 }, a => Clutter.broom(a), 0.5);
    c.parts.add('lamp', box(0.12, 0.01, 0.025, 0, c.yE - 0.03, 0), 'decor');
  }, seed, batteryOutside);
}

/**
 * Outside, the battery shed is a corrugated steel cabinet with a flat roof, not a board shed: corner
 * posts, a wall-hung air conditioner condenser with its line set, a yellow warning placard and a red
 * "battery room" band by the door, a meter and disconnect with conduit up to the service drop, and a roof
 * vent. Real size: a 3 ft condenser, a 1 ft placard.
 */
function batteryOutside(p: Parts): void {
  const hw = 0.23, hd = 0.21, top = 0.43, L = 'openings' as const;
  // corner posts and a roof curb (a shipping-container style frame)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('iron', box(0.022, top, 0.022, sx * (hw + 0.004), 0.03, sz * (hd + 0.004)), 'walls');
  p.add('iron', box(hw * 2 + 0.05, 0.016, 0.016, 0, top + 0.01, hd + 0.01), 'roof');
  p.add('iron', box(hw * 2 + 0.05, 0.016, 0.016, 0, top + 0.01, -hd - 0.01), 'roof');
  // the condenser on the right wall: a box on a bracket, a fan grille, a line set into the wall
  p.add('steel', box(0.05, 0.13, 0.17, hw + 0.03, 0.12, -0.02), L);
  p.add('iron', new THREE.CylinderGeometry(0.052, 0.052, 0.006, 14).rotateZ(Math.PI / 2).translate(hw + 0.058, 0.18, -0.02), L);
  p.add('glass', new THREE.CylinderGeometry(0.014, 0.014, 0.008, 8).rotateZ(Math.PI / 2).translate(hw + 0.058, 0.18, -0.02), L);
  p.add('iron', box(0.012, 0.012, 0.15, hw + 0.01, 0.07, -0.02), L);                                 // bracket arm
  p.add('copper', pipe([hw + 0.005, 0.2, 0.08], [hw + 0.03, 0.2, 0.08], 0.005, 6), L);
  p.add('rubber', pipe([hw + 0.005, 0.18, 0.1], [hw + 0.03, 0.18, 0.1], 0.007, 6), L);
  // a yellow warning diamond with a red band under it, on the front wall beside the door
  p.add('paint_yellow', box(0.07, 0.07, 0.006, 0, 0, 0).rotateZ(Math.PI / 4).translate(-0.12, 0.26, hd + 0.012), L);
  p.add('iron', box(0.012, 0.04, 0.008, -0.12, 0.24, hd + 0.014), L);
  p.add('paint_red', box(0.1, 0.02, 0.006, -0.12, 0.12, hd + 0.012), L);
  // meter and disconnect on the left wall, conduit up to a service drop over the roof edge
  p.add('steel', box(0.04, 0.07, 0.05, -hw - 0.02, 0.2, 0.1), L);
  p.add('glass', new THREE.CylinderGeometry(0.014, 0.014, 0.006, 10).rotateZ(Math.PI / 2).translate(-hw - 0.043, 0.22, 0.1), L);
  p.add('iron', box(0.04, 0.09, 0.05, -hw - 0.02, 0.3, 0.1), L);
  p.add('iron', pipe([-hw - 0.02, 0.345, 0.1], [-hw - 0.02, top + 0.09, 0.1], 0.007, 6), L);
  p.add('iron', pipe([-hw - 0.02, top + 0.09, 0.1], [-hw - 0.0, top + 0.1, 0.1], 0.007, 6), L);
  // a roof vent
  p.add('steel', box(0.09, 0.03, 0.06, 0.06, top + 0.03, -0.06), 'roof');
}

function generatorShed(_def: KitPieceDef, seed = 1): THREE.Group {
  return shed({ W: 0.42, D: 0.38, outer: 'metal_siding', front: [{ kind: 'bay', at: 0, w: 0.3, h: 0.34 }] }, c => {
    c.I({ x: -0.07, z: 0.01 }, a => Furniture.generator(a));
    c.I({ x: -0.03, z: c.back + 0.06 }, a => Equipment.fuelDrums(a));
    c.I({ x: c.right - 0.002, z: -0.05, rot: -Math.PI / 2 }, a => Equipment.inverterWall(a), false);
    c.C({ x: c.left + 0.002, z: 0.1, y: c.y0 + 0.5 * M, rot: Math.PI / 2 }, a => Equipment.extinguisher(a), 1);
    c.C({ x: c.left + 0.002, z: -0.08, y: c.y0 + 1.6 * M, rot: Math.PI / 2 }, a => Equipment.sign(a), 1);
    c.C({ x: c.left + 0.05, z: c.back + 0.04 }, a => { for (let k = 0; k < 3; k++) a('paint_yellow', box(0.14 * M, 0.3 * M, 0.1 * M, k * 0.16 * M, 0, 0)); }, 0.8);   // oil jugs
    c.C({ x: 0.1, z: 0.12 }, a => Clutter.bucket(a), 0.6);
  }, seed, p => p.add('iron', new THREE.CylinderGeometry(0.012, 0.012, 0.2, 8).translate(-0.12, 0.6, -0.12), 'chimney'));
}

function cistern(_def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  p.layer = 'stakes';
  for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) p.add('trim', box(0.012, 0.09, 0.012, x, -0.02, z));
  p.add('concrete', cyl(0.24, 0.03, 0, -0.01, 0, 20), 'foundation');
  const r = 2.7 * M / 2, h = 2.2 * M;
  p.add('poly_tank', cyl(r, h, 0, 0.02, 0, 24), 'frame');
  for (let k = 1; k < 5; k++) p.add('poly_tank', new THREE.TorusGeometry(r + 0.003, 0.004, 4, 24).rotateX(Math.PI / 2).translate(0, 0.02 + k * h / 5, 0), 'frame');
  p.add('poly_tank', new THREE.ConeGeometry(r, 0.06, 24).translate(0, 0.02 + h + 0.03, 0), 'roof');
  p.add('iron', cyl(0.03, 0.04, 0, 0.02 + h + 0.05, 0, 10), 'roof');
  // inlet: the buried line from the house gutters comes up beside the tank, over the top, through a first-flush filter
  const pr = 0.05 * M, top = 0.02 + h;
  p.add('iron', cyl(pr, top + 0.02, 0.06, 0, r + 0.03, 8), 'openings');
  p.add('iron', box(pr * 2, pr * 2, 0.06, 0.06, top + 0.02 - pr, r + 0.0), 'openings');
  p.add('enamel', cyl(0.07 * M, 0.5 * M, 0.06, top - 0.5 * M, r + 0.03, 8), 'openings');               // first-flush chamber
  // the tap on a short stand-pipe, and the overflow elbowing down to a splash stone
  p.add('steel', cyl(0.012, 0.06, r * 0.7, 0.04, r * 0.7, 6), 'openings');
  p.add('iron', box(0.06, pr * 2, pr * 2, r + 0.03, top - 0.03, 0), 'openings');
  p.add('iron', cyl(pr, top - 0.03, r + 0.06, 0, 0, 8), 'openings');
  p.add('fieldstone', box(0.08, 0.015, 0.08, r + 0.06, -0.005, 0), 'openings');
  // fixed ladder up the side: two rails and rungs
  for (const sz of [-1, 1]) p.add('steel', box(0.008, top + 0.06, 0.008, -r - 0.016, 0, sz * 0.03), 'openings');
  for (let k = 0; k < 8; k++) p.add('steel', box(0.008, 0.008, 0.06, -r - 0.016, 0.05 + k * 0.045, 0), 'openings');
  p.collide({ x0: -r, z0: -r, x1: r, z1: r });
  const g = p.finish();
  g.userData.keep = ['frame', 'rafters'];
  g.userData.chimneyTop = null;
  return g;
}

function waterTower(_def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const deck = 0.8, legX = 0.2;
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * legX, -0.02, sz * legX));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('concrete', box(0.08, 0.06, 0.08, sx * legX, -0.03, sz * legX), 'foundation');
  // timber legs, cross bracing, the deck with a rail (a lookout)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('wood_dark', box(0.04, deck, 0.04, sx * legX, 0, sz * legX), 'frame');
  for (const y of [0.25, 0.55]) for (const [a, b] of [[[-1, -1], [1, -1]], [[-1, 1], [1, 1]], [[-1, -1], [-1, 1]], [[1, -1], [1, 1]]] as const) {
    const ax = a[0] * legX, az = a[1] * legX, bx = b[0] * legX, bz = b[1] * legX;
    p.add('wood_mid', box(Math.hypot(bx - ax, bz - az), 0.02, 0.02, 0, 0, 0).rotateY(-Math.atan2(bz - az, bx - ax)).translate((ax + bx) / 2, y, (az + bz) / 2), 'frame');
  }
  // X-braces on each face between the two girts
  for (const [a, b] of [[[-1, -1], [1, -1]], [[-1, 1], [1, 1]], [[-1, -1], [-1, 1]], [[1, -1], [1, 1]]] as const) {
    const ax = a[0] * legX, az = a[1] * legX, bx = b[0] * legX, bz = b[1] * legX;
    const run = Math.hypot(bx - ax, bz - az), rise = 0.3, len = Math.hypot(run, rise), yaw = -Math.atan2(bz - az, bx - ax);
    // nudge each brace a little outboard of the legs so it reads on the face
    const ox = (a[0] === b[0] ? a[0] : 0) * 0.025, oz = (a[1] === b[1] ? a[1] : 0) * 0.025;
    for (const sgn of [-1, 1]) p.add('wood_mid', box(len, 0.016, 0.016, 0, 0, 0).rotateZ(sgn * Math.atan2(rise, run)).rotateY(yaw).translate((ax + bx) / 2 + ox, 0.4, (az + bz) / 2 + oz), 'frame');
  }
  const half = legX + 0.07;
  p.add('deck', box(half * 2, 0.025, half * 2, 0, deck, 0), 'rafters');
  // lookout rail: posts at the corners and mid-sides, a top rail and a mid rail
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
    if (sx === 0 && sz === 0) continue;
    if (sz === 1 && sx === 0) continue;                    // the ladder comes up here
    p.add('wood_dark', box(0.02, 0.18, 0.02, sx * (half - 0.01), deck + 0.025, sz * (half - 0.01)), 'rafters');
  }
  for (const y of [0.09, 0.18]) for (const sx of [-1, 1]) {
    p.add('wood_mid', box(0.016, 0.016, half * 2, sx * (half - 0.01), deck + y, 0), 'rafters');
    if (sx < 0) p.add('wood_mid', box(half * 2, 0.016, 0.016, 0, deck + y, -(half - 0.01)), 'rafters');
    else for (const ex of [-1, 1]) p.add('wood_mid', box(half - 0.07, 0.016, 0.016, ex * (half + 0.07) / 2, deck + y, half - 0.01), 'rafters');
  }
  // the tank on the deck
  const r = 1.8 * M / 2, h = 1.6 * M;
  p.add('wood_mid', cyl(r, h, 0, deck + 0.025, 0, 20), 'roof');
  for (let k = 0; k < 3; k++) p.add('iron', new THREE.TorusGeometry(r + 0.004, 0.005, 4, 20).rotateX(Math.PI / 2).translate(0, deck + 0.06 + k * h / 3, 0), 'roof');
  p.add('metal_roof', new THREE.ConeGeometry(r + 0.03, 0.09, 20).translate(0, deck + 0.025 + h + 0.045, 0), 'roof');
  // ladder and the downpipe
  for (const sx of [-1, 1]) p.add('wood_dark', box(0.012, deck + 0.2, 0.012, sx * 0.05, 0, legX + 0.09), 'openings');
  for (let k = 1; k < 12; k++) p.add('wood_dark', box(0.1, 0.01, 0.01, 0, k * 0.075, legX + 0.09), 'openings');
  p.add('steel', cyl(0.015, deck + 0.03, -0.08, 0, -0.08, 8), 'openings');
  p.collide({ x0: -legX - 0.03, z0: -legX - 0.03, x1: legX + 0.03, z1: legX + 0.03 });
  const g = p.finish();
  g.userData.keep = ['frame', 'rafters'];
  g.userData.chimneyTop = null;
  return g;
}

function solarArray(def: KitPieceDef, seed = 1, opts: BuildOpts = {}): THREE.Group {
  const p = new Parts(seed, opts);
  // the rows are laid out in a frame whose +z is true south, whichever way the piece and the place are turned (sunSide.ts): when that is across the plot, three short rows instead of two long ones
  const q = rackSide(opts.south), across = q % 2 === 1, sun = sunFrame(p, q);
  const W = (across ? def.cellsZ : def.cellsX) * CELL, D = (across ? def.cellsX : def.cellsZ) * CELL;
  // 400 W panels (1.13 × 1.72 m, portrait), tilted ≈ 34° toward +z; low edge ≈ 0.8 m off the ground
  const pw = 1.13 * M, ph = 1.72 * M, tilt = 0.6, low = 0.8 * M;
  const sinT = Math.sin(tilt), cosT = Math.cos(tilt);
  const hy = (s: number) => low + (ph / 2 - s) * sinT;          // height of a point s along the slope (s = +ph/2 low edge … −ph/2 high edge)
  const hz = (s: number) => s * cosT;                           // its z offset from the row center
  const slab = (w: number, t: number, len: number, s: number, up: number, x: number, rz: number) =>
    box(w, t, len, 0, -t / 2, 0).rotateX(tilt).translate(x, hy(s) + up, rz + hz(s));
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) sun.add('trim', box(0.012, 0.09, 0.012, sx * (W / 2 - 0.05), -0.02, sz * (D / 2 - 0.05)));
  const rows = across ? [-0.5, 0, 0.5] : [-0.24, 0.25], perRow = across ? 4 : 6, posts = across ? 2 : 3, bz = across ? 0.25 : 0.05;
  for (const rz of rows) {
    const half = (perRow * pw) / 2;
    const fs = ph / 2 - 0.12 * M, bs = -ph / 2 + 0.12 * M;     // front / rear post positions along the slope
    // trestles: front and rear posts on concrete footings, a sloped rafter, a diagonal brace
    for (let i = 0; i <= posts; i++) {
      const x = -half + 0.1 * M + i * (2 * half - 0.2 * M) / posts;
      for (const s of [fs, bs]) {
        sun.add('concrete', box(0.3 * M, 0.25 * M, 0.3 * M, x, -0.1 * M, rz + hz(s)), 'foundation');
        sun.add('steel', box(0.09 * M, hy(s) - 0.32 * M, 0.09 * M, x, 0.1 * M, rz + hz(s)), 'frame');
      }
      sun.add('steel', slab(0.08 * M, 0.12 * M, ph, 0, -0.16 * M, x, rz), 'frame');
      const dy = hy(bs) - 0.3 * M, dz = hz(bs) - hz(fs);
      const br = new THREE.BoxGeometry(0.05 * M, 0.05 * M, Math.hypot(dy, dz)).rotateX(Math.atan2(dy, -dz)).translate(x, 0.3 * M + dy / 2, rz + hz(fs) + dz / 2);
      sun.add('steel', br, 'frame');
    }
    // two purlins (rails) the length of the row, under the panels
    for (const s of [ph * 0.28, -ph * 0.28]) sun.add('steel', slab(2 * half + 0.1 * M, 0.06 * M, 0.06 * M, s, -0.07 * M, 0, rz), 'frame');
    // panels: cells on top, an aluminum frame around each, a pale backsheet underneath
    for (let i = 0; i < perRow; i++) {
      const x = -half + (i + 0.5) * pw;
      const g = new THREE.PlaneGeometry(pw - 0.03 * M, ph - 0.03 * M).rotateX(-Math.PI / 2 + tilt).translate(x, hy(0) + 0.002, rz);
      g.userData.keepUV = true;
      sun.add('solar_cell', g, 'roof');
      sun.add('trim', slab(pw - 0.02 * M, 0.035 * M, ph - 0.02 * M, 0, -0.02 * M, x, rz), 'roof');                           // backsheet
      for (const s of [ph / 2 - 0.01 * M, -ph / 2 + 0.01 * M]) sun.add('steel', slab(pw - 0.01 * M, 0.04 * M, 0.025 * M, s, 0.012 * M, x, rz), 'roof');
      for (const dx of [-1, 1]) sun.add('steel', slab(0.025 * M, 0.04 * M, ph, 0, 0.012 * M, x + dx * (pw / 2 - 0.0125 * M), rz), 'roof');
    }
    sun.collide({ x0: -half, z0: rz - 0.15, x1: half, z1: rz + 0.15 });
  }
  // combiner box on a post and a conduit to the ground (the cable trench leaves from here)
  sun.add('steel', box(0.06 * M, 1.1 * M, 0.06 * M, W / 2 - 0.1, 0, bz), 'openings');
  sun.add('iron', box(0.4 * M, 0.5 * M, 0.18 * M, W / 2 - 0.1, 0.7 * M, bz + 0.06 * M), 'openings');
  sun.add('paint_red', box(0.06 * M, 0.06 * M, 0.02 * M, W / 2 - 0.1 + 0.1 * M, 0.95 * M, bz + 0.16 * M), 'openings');
  const g = p.finish();
  g.userData.keep = ['frame', 'rafters'];
  g.userData.chimneyTop = null;
  return g;
}

function septic(def: KitPieceDef, seed = 1): THREE.Group {
  const p = new Parts(seed);
  const W = def.cellsX * CELL, D = def.cellsZ * CELL;
  p.layer = 'stakes';
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.add('trim', box(0.012, 0.09, 0.012, sx * (W / 2 - 0.05), -0.02, sz * (D / 2 - 0.05)));
  // dug ground (foundation), then the field lines show as faint green stripes over the gravel trenches
  p.add('soil', box(W - 0.1, 0.004, D - 0.1, 0, 0, 0), 'foundation');
  for (let k = -2; k <= 2; k++) p.add('earth', box(W - 0.2, 0.006, 0.05, 0, 0.002, k * 0.15 + 0.08), 'roof');
  p.add('concrete', cyl(0.06, 0.02, -0.3, 0.004, -0.38, 14), 'openings');
  p.add('concrete', cyl(0.06, 0.02, -0.12, 0.004, -0.38, 14), 'openings');
  p.add('steel', cyl(0.012, 0.15, 0.0, 0, -0.38, 8), 'openings');
  p.add('steel', box(0.6, 0.004, 0.01, 0.1, 0.004, -0.33), 'interior');
  const g = p.finish();
  g.userData.chimneyTop = null;
  return g;
}

export const UTILITY_BUILDERS: Record<string, (def: KitPieceDef, seed?: number, opts?: BuildOpts) => THREE.Group> = {
  well_hand: wellHand, well_drilled: wellDrilled, filtration_shed: filtrationShed, cistern, water_tower: waterTower,
  solar_array: solarArray, battery_shed: batteryShed, generator_shed: generatorShed, septic,
};
