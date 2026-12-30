/**
 * The last word on where a cutscene camera stands: never with the lens inside something solid. The director's checks choose the shot; this catches what they let
 * through (the least bad of a search where nothing passed, a designed frame of the house or the gate, a follow or a drift that ran into something), because the
 * picture from inside a tent is one flat color (play 189). Pure, tested (`eyeGuard.test.ts`).
 */
import type { Box } from './cameraObstacles';

interface P { x: number; y: number; z: number }
type Ground = (x: number, z: number) => number;

/** The near plane is 0.02 ahead of the eye and its corners a little to the side: a ball this big holds all of it, whichever way the camera looks. */
export const LENS = 0.04;

/** The box the lens is in, if any (ground cover is not solid). */
export function lensIn(eye: P, boxes: readonly Box[], ground: Ground, m = LENS): Box | null {
  let up = NaN;
  for (const b of boxes) {
    if (b.kind === 'brush' || eye.x <= b.x0 - m || eye.x >= b.x1 + m || eye.z <= b.z0 - m || eye.z >= b.z1 + m) continue;
    if (Number.isNaN(up)) up = eye.y - ground(eye.x, eye.z);
    if (up < b.h + m && up > (b.y0 ?? 0) - m) return b;
  }
  return null;
}

/** The nearest place the lens is free: the smallest step out, a step up counting a little more than one to the side; toward what it looks at last of all. */
export function freeEye(eye: P, look: P, boxes: readonly Box[], ground: Ground, room = 0.12): P {
  if (!lensIn(eye, boxes, ground)) return eye;
  const R = 4, near = boxes.filter(b => b.kind !== 'brush' && b.x0 < eye.x + R + 1 && b.x1 > eye.x - R - 1 && b.z0 < eye.z + R + 1 && b.z1 > eye.z - R - 1);
  const fx = look.x - eye.x, fz = look.z - eye.z, fl = Math.hypot(fx, fz) || 1;
  let best: P | null = null, bestD = Infinity;
  for (let up = 0; up <= 3; up += 0.15) for (let r = 0; r <= R; r += 0.15) {
    if (r + up * 1.3 >= bestD) break;
    for (let i = 0, n = r === 0 ? 1 : 16; i < n; i++) {
      const a = i * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a), toward = (dx * fx + dz * fz) / fl;
      const cost = r * (1 + 0.6 * Math.max(0, toward)) + up * 1.3;
      if (cost >= bestD || (toward > 0.7 && r > fl * 0.6)) continue;
      const p = { x: eye.x + dx * r, y: eye.y + up, z: eye.z + dz * r };
      p.y = Math.max(p.y, ground(p.x, p.z) + 0.12);
      if (lensIn(p, near, ground, room)) continue;
      best = p; bestD = cost;
    }
  }
  return best ?? { x: eye.x, y: ground(eye.x, eye.z) + Math.max(...near.map(b => b.h)) + room, z: eye.z };
}
