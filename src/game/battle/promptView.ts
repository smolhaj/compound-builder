/**
 * Where the camera settles while the gate card is up (docs/DECISIONS.md, "Every raid shot shows what its caption names"): on the crew at the road, with the trucks the line
 * under the picture speaks of, the group left of the middle because the card covers the right. Given back as an orbit (game/DioramaCamera.ts), so the player can still turn it. Pure (tested).
 */
import type { Battle } from '../../sim/battleTypes';
import { markShot, type Actor, type Box, type V3 } from './director';

export interface Orbit { x: number; z: number; radius: number; pitch: number; yaw: number }

/** The orbit whose eye and look are a shot's (`DioramaCamera.apply` looks at the ground under its target). */
export function orbitOf(eye: V3, look: V3, ground: (x: number, z: number) => number): Orbit {
  const dx = eye.x - look.x, dz = eye.z - look.z, dy = eye.y - ground(look.x, look.z), d = Math.max(0.5, Math.hypot(dx, dz));
  return { x: look.x, z: look.z, radius: Math.hypot(d, dy), pitch: Math.atan2(dy, d), yaw: Math.atan2(dx, dz) };
}

/** The view of a waiting crew (`Battle.waiting`), or null where no angle shows them. */
export function promptOrbit(b: Battle, boxes: readonly Box[], ground: (x: number, z: number) => number, fov: number): Orbit | null {
  if (!b.waiting) return null;
  const who: Actor[] = b.units.map(u => ({ id: u.id, side: u.side, x: u.x, y: 0, z: u.z, dead: false, gone: false }));
  const ctx = { boxes, ground, actors: new Map(who.map(a => [a.id, a])) }, bare = { ...ctx, solid: boxes, boxes: boxes.filter(q => q.kind !== 'tree' && q.kind !== 'brush') };
  for (const c of [ctx, bare]) for (const o of [{ pan: 0.42, minPx: 26 }, { pan: 0.42 }, { pan: 0.2 }]) {
    const s = markShot(0, 1, who, b.waiting.trucks, b.waiting.toward, c, { fov, reach: 9, ...o });
    if (s) return orbitOf(s.eye, s.look, ground);
  }
  return null;
}
