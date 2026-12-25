/**
 * The sun in a building's own frame (solar150). A piece is turned with R and a place can front any side of the compass, so "south" is some direction of the piece's own axes. The
 * world works it out once (`sunSide`) and hands it to the builder as `BuildOpts.south`; the pieces that care (solar racks, roof panels, age decals) read it. Drawing only: the sim's
 * solar numbers do not look at it.
 *
 * The unit is quarter turns from local +z toward local +x: 0 = the front (+z) is south, 1 = +x, 2 = the back, 3 = -x. A yard along a diagonal drive gives a fraction.
 */
import * as THREE from 'three';
import { quarterTurns } from '../../sim/compass';
import type { Parts } from './shell';

type Collider = { x0: number; z0: number; x1: number; z1: number };
const mod4 = (n: number): number => ((n % 4) + 4) % 4;

/** True south in the frame of a piece placed at `rot` quarter turns on this site. */
export const sunSide = (site: Parameters<typeof quarterTurns>[0], rot: number): number => mod4(quarterTurns(site) - rot);

/** The side a rack stands square to: the nearest whole quarter. */
export const rackSide = (south: number | undefined): number => mod4(Math.round(south ?? 0));

/** Pieces whose drawing depends on where south is: a placing ghost is drawn again when it is turned. */
export const FACES_SUN: ReadonlySet<string> = new Set(['solar_array', 'solar_farm', 'garage_solar', 'lodge_solar']);

/** Add geometry and colliders laid out in a frame whose +z is south, turned to where south is (`q` whole quarters). */
export function sunFrame(p: Parts, q: number): { add: Parts['add']; collide: (c: Collider) => void } {
  const turn = q * Math.PI / 2, cs = [1, 0, -1, 0][q], sn = [0, 1, 0, -1][q];
  return {
    add: (m, g, layer) => p.add(m, q ? g.rotateY(turn) : g, layer),
    collide: c => {
      const ax = c.x0 * cs + c.z0 * sn, az = -c.x0 * sn + c.z0 * cs, bx = c.x1 * cs + c.z1 * sn, bz = -c.x1 * sn + c.z1 * cs;
      p.collide({ x0: Math.min(ax, bx), z0: Math.min(az, bz), x1: Math.max(ax, bx), z1: Math.max(az, bz) });
    },
  };
}

/**
 * Where the panels go on a roof whose ridge runs along z (slopes face +x and -x). `slope`: flush on the slope that faces south (or nearest it). When a gable end faces south neither
 * slope does: `racks`, tilt-up frames leaning toward that end (`dir` = +1 for the +z gable, -1 for -z).
 */
export function roofPlan(south: number | undefined): { kind: 'slope'; side: 1 | -1 } | { kind: 'racks'; dir: 1 | -1 } {
  const q = rackSide(south ?? 1);   // (no compass given, a ghost in a test or a preview: the +x slope)
  return q === 1 || q === 3 ? { kind: 'slope', side: q === 1 ? 1 : -1 } : { kind: 'racks', dir: q === 0 ? 1 : -1 };
}

/** How shaded a wall or slope facing local (nx, nz) is, -1 (due south) to 1 (due north). Without a compass, the old reading: -x is the shaded side. */
export function northness(south: number | undefined, nx: number, nz: number): number {
  const a = (south ?? 1) * Math.PI / 2;
  return -(nx * Math.sin(a) + nz * Math.cos(a));
}

/** One roof slope, as the panel layers need it: `y(x)` the height the panels' rails stand at over |x|, the pitch, and which side. */
interface Slope { y: (ax: number) => number; pitch: number; side: 1 | -1 }

/**
 * A tilt-up frame on a pitched roof: `n` panels side by side down the slope (`a` long each, `b` deep), first one starting `s0` below the ridge, leaning `tilt` toward z `dir`. The low edge
 * sits on the slope, the high edge on legs, a rail under each.
 */
export function roofRack(p: Parts, r: Slope, o: { zc: number; dir: 1 | -1; tilt: number; a: number; b: number; gap: number; s0: number; n: number; tall?: boolean }, m: number): void {
  const { a, b, gap, dir, tilt } = o, cosP = Math.cos(r.pitch), sinT = Math.sin(tilt), cosT = Math.cos(tilt);
  // built flat (x down the slope, y off the roof), then laid on it
  const lay = (g: THREE.BufferGeometry, s: number): THREE.BufferGeometry => g.rotateZ(-r.pitch * r.side).translate(r.side * s * cosP, r.y(s * cosP), o.zc);
  const lean = (g: THREE.BufferGeometry, up: number): THREE.BufferGeometry => g.rotateX(dir * tilt).translate(0, b / 2 * sinT + up, 0);
  const bar = (w: number, h: number, d: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(0, y, z);
  const run = o.n * (a + gap), mid = o.s0 + run / 2, t = 0.035 * m, sill = 0.012, top = b * sinT + 0.006, back = dir * (0.01 - b / 2 * cosT);
  for (let i = 0; i < o.n; i++) {
    const s = o.s0 + (i + 0.5) * (a + gap);
    // (the picture's long side is the panel's long side: a portrait panel's cells are turned)
    const cell = o.tall ? new THREE.PlaneGeometry(a - 0.03 * m, b - 0.03 * m).rotateX(-Math.PI / 2) : new THREE.PlaneGeometry(b - 0.03 * m, a - 0.03 * m).rotateX(-Math.PI / 2).rotateY(Math.PI / 2);
    cell.userData.keepUV = true;
    p.add('solar_cell', lay(lean(cell, sill + t + 0.003), s), 'openings');
    p.add('steel', lay(lean(new THREE.BoxGeometry(a, t, b), sill + t / 2), s), 'openings');
  }
  // the low rail lies on the roof, the high one is carried on legs that reach through to the roof sheets
  const foot = 0.01;
  p.add('steel', lay(bar(run, sill, 0.012, sill / 2, dir * (b / 2 * cosT - 0.008)), mid), 'openings');
  p.add('steel', lay(bar(run, 0.01, 0.01, top - 0.005, back), mid), 'openings');
  for (let k = 0; k <= o.n; k++) p.add('steel', lay(bar(0.01, top + foot, 0.01, (top - foot) / 2, back), o.s0 + 0.01 + k * (run - 0.02) / o.n), 'openings');
}
