/**
 * Room to lie down (pure, tested). A figure on the ground is 0.34 long and a cutscene ladder nearly a wall high: neither may end up inside a wall, across another body
 * or, for the ladder, on top of the one it lies beside. `lieYaw` turns a falling figure to the nearest heading that is clear; `ladderFall` finds where a ladder that
 * is done with can be laid (along the wall either way, or out into the yard, slid a step from its foot when the foot itself is taken). Scale: 1 unit = 6 m.
 */
export interface P2 { x: number; z: number }
export interface Seg { a: P2; b: P2 }
export type Solid = (x: number, z: number) => boolean;

/** From the feet to the crown of a figure lying down (it goes over backward from where it stood), and half the width of its shoulders with an arm out. */
export const BODY_LEN = 0.34, BODY_R = 0.06;
/** Half a ladder's width. */
export const LADDER_R = 0.035;

/** The line a figure at (x, z) heading `rot` lies along: over backward, the feet where it stood (BattleRenderer `_moveUnits`). */
export const bodySeg = (x: number, z: number, rot: number, scale = 1): Seg => ({ a: { x, z }, b: { x: x - Math.sin(rot) * BODY_LEN * scale, z: z - Math.cos(rot) * BODY_LEN * scale } });

const ptSeg = (p: P2, s: Seg): number => {
  const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z, l2 = dx * dx + dz * dz, t = l2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p.x - s.a.x) * dx + (p.z - s.a.z) * dz) / l2));
  return Math.hypot(p.x - s.a.x - dx * t, p.z - s.a.z - dz * t);
};
/** The least distance between two segments on the ground (0 when they cross). */
export function segGap(p: Seg, q: Seg): number {
  const o = (a: P2, b: P2, c: P2) => Math.sign((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x));
  if (o(p.a, p.b, q.a) !== o(p.a, p.b, q.b) && o(q.a, q.b, p.a) !== o(q.a, q.b, p.b)) return 0;
  return Math.min(ptSeg(p.a, q), ptSeg(p.b, q), ptSeg(q.a, p), ptSeg(q.b, p));
}

/** How many of a segment's samples stand in something solid. */
function hits(solid: Solid, s: Seg, n = 6): number {
  let k = 0;
  for (let i = 1; i <= n; i++) if (solid(s.a.x + (s.b.x - s.a.x) * i / n, s.a.z + (s.b.z - s.a.z) * i / n)) k++;
  return k;
}

const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.3, -2.3, Math.PI];
/** The heading nearest `rot` at which a figure lying at (x, z) is clear of the solids and of `others` (bodies, ladders' feet); the least bad when none is. */
export function lieYaw(solid: Solid, x: number, z: number, rot: number, others: readonly Seg[], scale = 1): number {
  let best = rot, bn = Infinity;
  for (const t of TURNS) {
    const s = bodySeg(x, z, rot + t, scale);
    const n = hits(solid, s) + others.reduce((k, o) => k + (segGap(s, o) < BODY_R * 2 ? 2 : 0), 0);
    if (n === 0) return rot + t;
    if (n < bn) { bn = n; best = rot + t; }
  }
  return best;
}

/** Where a ladder of length `len` whose foot is at `foot` can lie: the ground point its foot slides to and the way it points. `out` is the unit vector from the wall. Null: no room. */
export function ladderFall(foot: P2, out: P2, len: number, bodies: readonly Seg[], solid: Solid): { foot: P2; dir: P2 } | null {
  for (const slide of [0, 0.15, 0.3, 0.5]) for (const a of [Math.PI / 2, -Math.PI / 2, 0.9, -0.9, 0]) {
    const c = Math.cos(a), s = Math.sin(a), dir = { x: out.x * c - out.z * s, z: out.x * s + out.z * c };
    const f = { x: foot.x + dir.x * slide, z: foot.z + dir.z * slide }, seg = { a: f, b: { x: f.x + dir.x * len, z: f.z + dir.z * len } };
    if (bodies.some(b => segGap(seg, b) < BODY_R + LADDER_R) || hits(solid, seg, 8)) continue;
    return { foot: f, dir };
  }
  return null;
}
