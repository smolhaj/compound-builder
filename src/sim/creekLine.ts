/**
 * The creek as a line that can lie any way across the place (docs/layout/variety.md).
 * A creek has always been a function of x (`zAt(x)`, water falling toward +x, the
 * county road's side), so every place had the same creek: parallel to the lot's side,
 * running at the road. Now it may carry a `frame`: the same functions read in a frame
 * turned about a pivot, so the course can run diagonally, or along the road, or behind
 * the house. Everything that asks "how far is the water", "how high is the water",
 * "where is the creek" goes through these helpers; with no frame they are exactly the
 * old arithmetic, so every old place is what it was. Pure.
 */

/** A frame turned about (px, pz): its first axis (downstream) points along (c, s). */
export interface CreekFrame { px: number; pz: number; c: number; s: number }

/** What a course is: center line, water level, and the frame they are read in (absent: world x, z). */
export interface CreekCourse { zAt(u: number): number; frame?: CreekFrame | null }
export interface CreekWater extends CreekCourse { waterY(u: number): number }

export const frameAt = (px: number, pz: number, ang: number): CreekFrame => ({ px, pz, c: Math.cos(ang), s: Math.sin(ang) });

/** Along-stream coordinate of a point. */
export const creekU = (c: { frame?: CreekFrame | null }, x: number, z: number): number => {
  const f = c.frame;
  return f ? f.px + (x - f.px) * f.c + (z - f.pz) * f.s : x;
};
/** Cross-stream coordinate of a point. */
export const creekV = (c: { frame?: CreekFrame | null }, x: number, z: number): number => {
  const f = c.frame;
  return f ? f.pz - (x - f.px) * f.s + (z - f.pz) * f.c : z;
};
/** A point of the world from stream coordinates. */
export const creekXZ = (c: { frame?: CreekFrame | null }, u: number, v: number): [number, number] => {
  const f = c.frame;
  return f ? [f.px + (u - f.px) * f.c - (v - f.pz) * f.s, f.pz + (u - f.px) * f.s + (v - f.pz) * f.c] : [u, v];
};
/** Signed distance off the center line (the side is the sign: + is the right bank looking downstream). */
export const creekOff = (c: CreekCourse, x: number, z: number): number => c.frame ? creekV(c, x, z) - c.zAt(creekU(c, x, z)) : z - c.zAt(x);
/** Distance to the center line. */
export const creekDist = (c: CreekCourse, x: number, z: number): number => Math.abs(creekOff(c, x, z));
/** Water level beside a point. */
export const creekY = (c: CreekWater, x: number, z: number): number => c.waterY(creekU(c, x, z));
/** How far from the course its water level says anything about the ground (units). */
export const CREEK_REACH = 6;
/** What `creekYNear` gives out of the creek's reach (and `creekY` where there is none): under any ground. */
export const CREEK_FAR_Y = -50;
/**
 * The water level that matters to the ground at (x, z). The old course falls with the land to the road, so land below its level is water; a turned one may run along a bench
 * with lower, dry land beyond it, so past `CREEK_REACH` it has no say (-50: nothing there is under water).
 */
export const creekYNear = (c: CreekWater, x: number, z: number): number => (c.frame && creekDist(c, x, z) > CREEK_REACH ? CREEK_FAR_Y : creekY(c, x, z));
/** The point of the center line abreast of (x, z). */
export const creekNear = (c: CreekCourse, x: number, z: number): [number, number] => { const u = creekU(c, x, z); return creekXZ(c, u, c.zAt(u)); };
/** The center line at stream coordinate `u`. */
export const creekAt = (c: CreekCourse, u: number): [number, number] => creekXZ(c, u, c.zAt(u));
/** The direction pointing from the center line to the bank `side` (+1 or -1) is on. */
export const creekSide = (c: { frame?: CreekFrame | null }, side: number): [number, number] => { const f = c.frame; return f ? [-f.s * side, f.c * side] : [0, side]; };
/** The direction the water runs. */
export const creekDir = (c: { frame?: CreekFrame | null }): [number, number] => { const f = c.frame; return f ? [f.c, f.s] : [1, 0]; };
