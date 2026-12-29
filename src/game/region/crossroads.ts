/**
 * The crossroads of a corner lot, seen from its side road (docs/DECISIONS.md, "Gate 154"). A side road that ends at the county road is
 * the same junction as a county road that ends at a cross road (countyRoad.ts `tee`), a quarter turn round: so the one description of a
 * T (the way round it, the rounded corners, the right of way for a long rig) serves both. `road` is that T in the turned frame, where the
 * side road runs along `z` and the county road crosses its end. Pure except for the corner mesh (tested).
 */
import * as THREE from 'three';
import { PARCEL_SIZE } from '../parcel/parcelTerrain';
import type { CountyRoad } from './countyRoad';
import { buildCorners } from './roadEnd';

const F = PARCEL_SIZE;
export interface Crossroads {
  /** The side road as a county road ending at a T: `x(v)` its center line, `side` the real county road across its end. */
  road: CountyRoad;
  /** A point of the turned frame in the world, and back. */
  world(u: number, v: number): [number, number];
  turned(x: number, z: number): [number, number];
  /** Add to a heading of the turned frame (radians, 0 = +z) to get the world's. */
  turn: number;
}

/** Null when this county road has no corner lot's side road. */
export function cornerCrossroads(c: CountyRoad): Crossroads | null {
  const sd = c.side;
  if (!sd || c.end || sd.x0 > 0) return null;   // (the road across from the place and the cross road of a T are not the family's side line)
  const left = sd.z(0) < F / 2;
  const world = (u: number, v: number): [number, number] => (left ? [v, F - u] : [F - v, u]), turned = (x: number, z: number): [number, number] => (left ? [F - z, x] : [z, F - x]);
  const jx = sd.x1, jz = sd.z(jx), [, ve] = turned(jx, jz);
  return {
    road: {
      region: c.region, x: v => { const x = world(0, v)[0]; return turned(x, sd.z(Math.min(x, jx)))[0]; },
      end: { z: ve, dir: left ? 1 : -1, kind: 'tee' },
      side: { z: u => { const z = world(u, 0)[1]; return turned(c.x(z), z)[1]; }, x0: -1e4, x1: 1e4 },
    },
    world, turned, turn: left ? Math.PI / 2 : -Math.PI / 2,
  };
}

/** The rounded corners where the side road meets the county road, in the road's own surface. */
export function buildCrossroads(cr: Crossroads, ground: (x: number, z: number) => number, surface: THREE.Material): THREE.Mesh {
  const m = buildCorners(cr.road, (u, v) => ground(...cr.world(u, v)), surface), o = cr.world(0, 0);
  // (the frame's turn is a plain rotation about the upright: headings, winding and normals come along)
  m.geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(cr.turn).setPosition(o[0], 0, o[1]));
  m.name = 'road_crossroads';
  return m;
}
