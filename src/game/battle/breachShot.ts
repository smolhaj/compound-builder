/**
 * The camera for the break itself (sim/breach.ts): from the run-in (or the planted charge) to the crew pouring through. First from inside the
 * yard, low, looking out at the wall as the truck comes at it (or from the side at the charge), then, at the break, from outside looking in
 * through the new gap. The eye is nudged to the first of a few places clear of every obstacle. Pure.
 */
import { alongPath } from '../../sim/laneWalk';
import type { InvasionMeta } from '../../sim/battleTypes';
import { bestEye, type Box, type Shot, type V3 } from './director';

/** The last stretch of a ram's run-in (seconds before the wall gives) that has its own shot, from outside at the wall. */
const RAM_CLOSE = 4.6;

export function breachShot(meta: InvasionMeta | undefined, t: number, ground: (x: number, z: number) => number, boxes: readonly Box[]): Shot | null {
  const b = meta?.breach;
  if (!b || t < b.from || t > b.to) return null;
  const sx = -b.oz, sz = b.ox;   // along the wall
  const at = (a: number, o: number, up: number): V3 => { const x = b.x + b.ox * o + sx * a, z = b.z + b.oz * o + sz * a; return { x, y: ground(x, z) + up, z }; };
  const after = t >= b.at + 0.9;
  const FOV = 42;
  const clear = (list: V3[], lookAt: V3) => bestEye(list, lookAt, FOV, boxes, ground, 0.25);
  let eye: V3, look: V3, since: number, hold: number;
  // the run-in before the last few seconds: from beside the lane, low, panning with the truck (the truck is in frame the whole way, never the yard seen from inside)
  const run = b.run;
  if (!after && meta!.method === 'ram' && run && t < b.at - RAM_CLOSE) {
    const len = Math.hypot(run.fromX - b.x, run.fromZ - b.z) || 1;
    const lane = (d: number, o: number, up: number): V3 => {
      // (a truck that comes by the drive: beside the drive, wherever it bends)
      if (run.way) { const q = alongPath(run.way, 1 - d / len), x = q.x - q.dz * o, z = q.z + q.dx * o; return { x, y: ground(x, z) + up, z }; }
      const x = b.x + (run.fromX - b.x) / len * d + sx * o, z = b.z + (run.fromZ - b.z) / len * d + sz * o; return { x, y: ground(x, z) + up, z };
    };
    const u = Math.max(0, Math.min(1, (t - run.t0) / run.secs));
    // (the truck accelerates: slow to start, fast at the wall, its place is u squared of the way: InvasionFx)
    const truck = lane(len * (1 - u * u), 0, 0.14);
    // three stands along the lane, each a few lengths ahead of where the truck is in its band, so it comes up to the camera and passes it
    const f0 = u < 0.45 ? 0.78 : u < 0.62 ? 0.58 : 0.4;
    const mid = lane(len * f0, 0, 0.14);
    const eyes: V3[] = [];
    for (const f of [f0, f0 - 0.08, f0 + 0.08, f0 - 0.16]) for (const o of [2.6, -2.6, 3.8, -3.8]) eyes.push(lane(len * f, o, 0.36));
    const e0 = bestEye(eyes, mid, 50, boxes, ground, 0.25);
    return { kind: 'wide', eye: e0, look: truck, fov: 50, since: b.from, hold: b.at - RAM_CLOSE - b.from, drift: { x: 0, y: 0, z: 0 } };
  }
  if (!after) {
    since = run && meta!.method === 'ram' ? Math.max(b.from, b.at - RAM_CLOSE) : b.from; hold = b.at + 0.9 - since;
    if (meta!.method === 'ram') {
      // (from outside, off to one side and low, so the truck is seen coming in at the wall and hitting it: from inside the yard the palisade hid the truck until it was through, and the picture was a wall lit by two lamps)
      look = at(0, 1.2, 0.2);
      eye = clear([at(2.6, 3.4, 0.34), at(-2.6, 3.4, 0.34), at(3.4, 1.6, 0.4), at(-3.4, 1.6, 0.4), at(0.7, -1.7, 0.3), at(-0.9, -1.4, 0.3), at(1.1, -2.4, 0.4), at(0, -3, 0.9), at(0, -4.2, 1.3)], look);
    } else {
      look = at(0, 0, 0.14);
      eye = clear([at(1.1, 1.0, 0.26), at(-1.1, 1.1, 0.26), at(1.4, 1.8, 0.4), at(0, 3, 0.8), at(0, 4.2, 1.3)], look);
    }
  } else {
    since = b.at + 0.9; hold = b.to - since;
    look = at(0, -1.2, 0.2);
    eye = clear([at(1.2, 2.8, 0.5), at(-1.2, 2.8, 0.5), at(0, 3.6, 0.7), at(0, 4.6, 1.1), at(0, 5.6, 1.6)], look);
  }
  return { kind: 'wide', eye, look, fov: FOV, since, hold, drift: { x: sx * 0.012, y: 0, z: sz * 0.012 } };
}
