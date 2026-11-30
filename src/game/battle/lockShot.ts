/**
 * The camera for the lock-it-down beat (sim/lockdown.ts): the gate that stands open, the one who runs to its control, the leaves swinging or sliding shut and the lamp
 * turning red. A low shot a few steps off the gate, to one side, looking at it; the eye is the first of a few places clear of every obstacle. Pure.
 */
import { bestEye, type Box, type Shot, type V3 } from './director';

export interface GateSpot { x: number; z: number; /** Unit vector from the compound out toward the road. */ ox: number; oz: number; control: { x: number; z: number }; kind: 'port' | 'wall' }

export function lockShot(g: GateSpot, since: number, ground: (x: number, z: number) => number, boxes: readonly Box[]): Shot {
  const nx = -g.oz, nz = g.ox;
  // the middle of the picture: between the gate and the control, a little above the ground
  const mx = g.kind === 'port' ? g.x + g.ox * 0.3 : (g.x * 2 + g.control.x) / 3, mz = g.kind === 'port' ? g.z + g.oz * 0.3 : (g.z * 2 + g.control.z) / 3;
  const look: V3 = { x: mx, y: ground(mx, mz) + 0.2, z: mz };
  const at = (out: number, side: number, up: number): V3 => { const x = g.x + g.ox * out + nx * side, z = g.z + g.oz * out + nz * side; return { x, y: ground(x, z) + up, z }; };
  // a port is read from the apron (outside: the inside is the lock chamber); a wall gate from the yard, looking out at the leaves and the road
  const list = g.kind === 'port'
    ? [at(2.6, 1.3, 0.35), at(2.6, -1.3, 0.35), at(3.1, 1.8, 0.45), at(3.1, -1.8, 0.45), at(3.6, 0.3, 0.9)]
    : [at(-1.8, 1.0, 0.3), at(-1.8, -1.0, 0.3), at(-2.6, 1.4, 0.4), at(-2.6, -1.4, 0.4), at(-3.4, 0, 0.9)];
  const FOV = 56;
  const eye = bestEye(list, look, FOV, boxes, ground, 0.25);
  return { kind: 'gate', eye, look, fov: FOV, since, hold: 60, drift: { x: nx * 0.01, y: 0, z: nz * 0.01 } };
}
