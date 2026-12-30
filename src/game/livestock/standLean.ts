/**
 * standLean — how a four-legged animal stands on sloping ground: its body pitches along the slope it faces (all four feet on the ground, nothing hanging over the
 * downhill side) and rolls a little across it. Pure maths on the ground normal (nx, 1, nz) = (-dh/dx, 1, -dh/dz); shared by the livestock, the wildlife and the pets.
 */
import * as THREE from 'three';

/** The most a standing body pitches along its length (rise over run, about 27 degrees) and rolls across it (about 10). */
export const STAND_PITCH = 0.5, STAND_ROLL = 0.18;
/** Steeper than this is a step (a door sill, a deck's edge), not a slope: the body stays level over it. */
const STEP = 1.4;
const N = new THREE.Vector3(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const cl = (v: number, m: number): number => Math.max(-m, Math.min(m, v));

/** Lean `q` (a heading) to the ground under it: at most `pitch` along the body and `roll` across it (rise over run). */
export function leanTo(q: THREE.Quaternion, rot: number, nx: number, nz: number, pitch = STAND_PITCH, roll = STAND_ROLL): THREE.Quaternion {
  if (nx === 0 && nz === 0) return q;
  const fx = Math.sin(rot), fz = Math.cos(rot), a = cl(nx * fx + nz * fz, pitch), c = cl(nx * fz - nz * fx, roll);
  N.set(a * fx + c * fz, 1, a * fz - c * fx).normalize();
  return q.premultiply(Q.setFromUnitVectors(UP, N));
}

/** The ground's lean under a body of half-length `r`, eased toward by `k` (0..1) so it does not snap at a triangle's edge: [nx, nz]. */
export function easeLean(old: readonly [number, number] | undefined, ground: (x: number, z: number) => number, x: number, z: number, r: number, k: number): [number, number] {
  let nx = (ground(x - r, z) - ground(x + r, z)) / (2 * r), nz = (ground(x, z - r) - ground(x, z + r)) / (2 * r);
  if (Math.hypot(nx, nz) > STEP) { nx = 0; nz = 0; }
  return old ? [old[0] + (nx - old[0]) * k, old[1] + (nz - old[1]) * k] : [nx, nz];
}
