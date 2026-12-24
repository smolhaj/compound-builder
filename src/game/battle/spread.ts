/**
 * Two people sent to the same spot (the diggers at one grave, mourners round one body) must not end up standing inside each other: a target within
 * `r` of another's target is moved to the nearest free point on a ring around it. Pure.
 */
export function spreadApart(c: { x: number; z: number }, others: ReadonlyArray<{ x: number; z: number }>, r = 0.1): { x: number; z: number } {
  const clash = (p: { x: number; z: number }) => others.some(o => Math.hypot(o.x - p.x, o.z - p.z) < r - 1e-9);
  if (!clash(c)) return c;
  const near = others.find(o => Math.hypot(o.x - c.x, o.z - c.z) < r) ?? others[0];
  const a0 = Math.atan2(c.z - near.z, c.x - near.x) || 0;
  for (let ring = 1; ring <= 3; ring++) for (let i = 0; i < 8; i++) {
    const a = a0 + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * (Math.PI / 4);
    const p = { x: near.x + Math.cos(a) * r * ring * 1.05, z: near.z + Math.sin(a) * r * ring * 1.05 };
    if (!clash(p)) return p;
  }
  return c;
}

/** How far from a figure's centre a wall counts as touching its back and its rifle (units, 1 = 6 m): the torso half-width plus the pack, and the rifle's reach. */
export const WALL_BACK = 0.075, WALL_RIFLE = 0.13;

/**
 * A step away from a wall the figure stands against: a stock still figure (frozen with fear, crouched behind cover, a kneeling digger) may stand with its back and
 * its rifle through the house wall, since its cell is a free tile next to the solid one. Probes around it (eight points at the back radius, and the rifle tip ahead
 * of `rot`); each probe in a solid pushes the figure the opposite way. A doorway (solid on both sides) cancels itself and stays put. `max` caps the step.
 * Returns `{ x: 0, z: 0 }` when nothing touches. Pure (tested).
 */
export function offWall(solid: (x: number, z: number) => boolean, p: { x: number; z: number }, rot: number, max = 0.06): { x: number; z: number } {
  let px = 0, pz = 0, hit = 0;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a);
    if (solid(p.x + dx * WALL_BACK, p.z + dz * WALL_BACK)) { px -= dx; pz -= dz; hit++; }
  }
  const fx = Math.sin(rot), fz = Math.cos(rot);
  if (solid(p.x + fx * WALL_RIFLE, p.z + fz * WALL_RIFLE)) { px -= fx; pz -= fz; hit++; }
  const m = Math.hypot(px, pz);
  if (!hit || m < 1e-6) return { x: 0, z: 0 };
  const s = Math.min(max, 0.02 * hit + 0.02) / m;
  const q = { x: px * s, z: pz * s };
  // (a step that lands in another solid is refused)
  return solid(p.x + q.x, p.z + q.z) ? { x: 0, z: 0 } : q;
}

/**
 * The nearest free spot to a figure that stands inside something solid (a hiding place or a post that falls in a wall's thickness): rings of 16 points out to `maxR`,
 * the first that is clear and has a hand's breadth of clear ground a little further out the same way. Null when the figure is not inside anything, or nothing is free in reach. Pure (tested).
 */
export function escapeSolid(solid: (x: number, z: number) => boolean, p: { x: number; z: number }, maxR = 0.45): { x: number; z: number } | null {
  if (!solid(p.x, p.z)) return null;
  for (let r = 0.04; r <= maxR + 1e-9; r += 0.04) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, dx = Math.sin(a), dz = Math.cos(a), x = p.x + dx * r, z = p.z + dz * r;
      if (!solid(x, z) && !solid(x + dx * 0.05, z + dz * 0.05) && !solid(x - dz * 0.03, z + dx * 0.03) && !solid(x + dz * 0.03, z - dx * 0.03)) return { x, z };
    }
  }
  return null;
}

/** Two figures standing this close are one figure to the eye (stacked at the palisade foot): units, 1 = 6 m (a shoulder width is about 0.07). */
export const STAND_APART = 0.085;
/**
 * The step (x, z) that `a` takes away from `b` when they stand closer than `min`, at most `max` long. Symmetric when `b` takes the opposite step; two at
 * exactly the same spot split along a heading taken from their ids (so both agree). Zero when they are apart. Pure (tested).
 */
export function standApart(a: { x: number; z: number }, b: { x: number; z: number }, idA: string, idB: string, min = STAND_APART, max = 0.04): { x: number; z: number } {
  const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz);
  if (d >= min) return { x: 0, z: 0 };
  let ux: number, uz: number;
  if (d < 1e-4) {
    let h = 7; for (const c of idA < idB ? idA + idB : idB + idA) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const ang = (h % 628) / 100, sgn = idA < idB ? 1 : -1;
    ux = Math.cos(ang) * sgn; uz = Math.sin(ang) * sgn;
  } else { ux = dx / d; uz = dz / d; }
  const s = Math.min(max, (min - d) * 0.5 + 0.005);
  return { x: ux * s, z: uz * s };
}

/** A figure's clear radius: its back, its pack and a little air, so it does not stand flush against a wall (units; the wall-back probe is 0.075). */
export const STAND_CLEAR = 0.17;
/** Is the spot free of solids all round, at `STAND_CLEAR`? */
export function standsClear(solid: (x: number, z: number) => boolean, p: { x: number; z: number }, rad = STAND_CLEAR): boolean {
  if (solid(p.x, p.z)) return false;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; if (solid(p.x + Math.sin(a) * rad, p.z + Math.cos(a) * rad)) return false; }
  return true;
}
/**
 * The spot at radius `r` and angle `a` round `c`, or the nearest to it (other angles, then a little further out) that stands clear of every solid; the
 * asked-for spot when nothing does. A guard sent to stand beside a man lying by the barn does not end up with his back against its wall. Pure (tested).
 */
export function clearSpotAround(solid: (x: number, z: number) => boolean, c: { x: number; z: number }, r: number, a: number): { x: number; z: number } {
  const at = (rr: number, aa: number) => ({ x: c.x + Math.cos(aa) * rr, z: c.z + Math.sin(aa) * rr });
  for (const k of [1, 1.35, 1.8]) for (const da of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI]) {
    const p = at(r * k, a + da);
    if (standsClear(solid, p)) return p;
  }
  return at(r, a);
}
